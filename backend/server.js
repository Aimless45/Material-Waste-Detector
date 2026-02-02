
require('dotenv').config();

const express = require('express');
const mongoose = require('mongoose');
const axios = require('axios');
const cors = require('cors');
const PDFDocument = require('pdfkit');
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const multer = require('multer');

const app = express();
app.use(cors());
app.use(express.json({ limit: '10mb' }));

const MONGO_URI = process.env.MONGO_URI || "mongodb://127.0.0.1:27017/wasteDB";
const ML_URL = process.env.ML_SERVICE_URL || "http://127.0.0.1:5001/predict";
const PORT = process.env.PORT || 5000;
const JWT_SECRET = process.env.JWT_SECRET || "your_secret_key_change_in_production";

const upload = multer({ dest: 'uploads/' });


if (!fs.existsSync('uploads')) fs.mkdirSync('uploads');
if (!fs.existsSync('reports')) fs.mkdirSync('reports');


const userSchema = new mongoose.Schema({
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true },
    password: { type: String, required: true },
    role: { 
        type: String, 
        enum: ['admin', 'operator', 'manager'], 
        default: 'operator' 
    },
    createdAt: { type: Date, default: Date.now }
});

const User = mongoose.model('User', userSchema);


const wasteDataSchema = new mongoose.Schema({
    material: { type: String, required: true },
    quantity: { type: Number, required: true },
    days_used: { type: Number, required: true },
    predictedWaste: { type: Number, required: true },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    uploadedByName: { type: String },
    createdAt: { type: Date, default: Date.now }
});

const WasteData = mongoose.model('WasteData', wasteDataSchema);


const authenticateToken = (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1]; // Bearer TOKEN

    if (!token) {
        return res.status(401).json({ error: 'Access token required' });
    }

    jwt.verify(token, JWT_SECRET, (err, user) => {
        if (err) {
            return res.status(403).json({ error: 'Invalid or expired token' });
        }
        req.user = user;
        next();
    });
};


const authorizeRoles = (...roles) => {
    return (req, res, next) => {
        if (!roles.includes(req.user.role)) {
            return res.status(403).json({ error: `Access denied. Required roles: ${roles.join(', ')}` });
        }
        next();
    };
};


mongoose.connect(MONGO_URI)
    .then(() => console.log("✅ MongoDB connected"))
    .catch(err => {
        console.error("❌ MongoDB connection error:", err.message || err);
        process.exit(1);
    });


app.post('/api/auth/register', async (req, res) => {
    try {
        const { name, email, password, role } = req.body;


        if (!name || !email || !password) {
            return res.status(400).json({ error: 'Name, email and password are required' });
        }

        const existingUser = await User.findOne({ email });
        if (existingUser) {
            return res.status(400).json({ error: 'Email already registered' });
        }
        const hashedPassword = await bcrypt.hash(password, 10);

        const user = new User({
            name,
            email,
            password: hashedPassword,
            role: role || 'operator'
        });

        await user.save();

        res.status(201).json({ 
            message: 'User registered successfully',
            userId: user._id,
            role: user.role
        });
    } catch (error) {
        console.error('Registration error:', error);
        res.status(500).json({ error: 'Registration failed' });
    }
});


app.post('/api/auth/login', async (req, res) => {
    try {
        const { email, password } = req.body;


        if (!email || !password) {
            return res.status(400).json({ error: 'Email and password are required' });
        }


        const user = await User.findOne({ email });
        if (!user) {
            return res.status(401).json({ error: 'Invalid email or password' });
        }

        const isValidPassword = await bcrypt.compare(password, user.password);
        if (!isValidPassword) {
            return res.status(401).json({ error: 'Invalid email or password' });
        }

        const token = jwt.sign(
            { userId: user._id, email: user.email, role: user.role, name: user.name },
            JWT_SECRET,
            { expiresIn: '24h' }
        );

        res.json({
            message: 'Login successful',
            token,
            user: {
                id: user._id,
                name: user.name,
                email: user.email,
                role: user.role
            }
        });
    } catch (error) {
        console.error('Login error:', error);
        res.status(500).json({ error: 'Login failed' });
    }
});

app.get('/api/admin/users', authenticateToken, authorizeRoles('admin'), async (req, res) => {
    try {
        const users = await User.find().select('-password');
        res.json({ users });
    } catch (error) {
        console.error('Get users error:', error);
        res.status(500).json({ error: 'Failed to fetch users' });
    }
});

app.put('/api/admin/users/:userId', authenticateToken, authorizeRoles('admin'), async (req, res) => {
    try {
        const { userId } = req.params;
        const { role } = req.body;

        if (!['admin', 'operator', 'manager'].includes(role)) {
            return res.status(400).json({ error: 'Invalid role' });
        }

        const user = await User.findByIdAndUpdate(
            userId,
            { role },
            { new: true }
        ).select('-password');

        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }

        res.json({ message: 'User role updated', user });
    } catch (error) {
        console.error('Update user error:', error);
        res.status(500).json({ error: 'Failed to update user' });
    }
});

app.delete('/api/admin/users/:userId', authenticateToken, authorizeRoles('admin'), async (req, res) => {
    try {
        const { userId } = req.params;
        
        const user = await User.findByIdAndDelete(userId);
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }

        res.json({ message: 'User deleted successfully' });
    } catch (error) {
        console.error('Delete user error:', error);
        res.status(500).json({ error: 'Failed to delete user' });
    }
});


app.post('/upload', authenticateToken, authorizeRoles('operator', 'admin'), async (req, res) => {
    try {
        const { data } = req.body;
        
        if (!Array.isArray(data) || data.length === 0) {
            return res.status(400).json({ error: 'Send data as an array with at least one row.' });
        }

        const mlPayload = data.map(item => ({
            quantity: item.quantity,
            days_used: item.days_used
        }));

        const mlResponse = await axios.post(ML_URL, { features: mlPayload });
        const predictions = mlResponse.data.predictions;

        const savedRecords = [];
        for (let i = 0; i < data.length; i++) {
            const record = new WasteData({
                material: data[i].material,
                quantity: data[i].quantity,
                days_used: data[i].days_used,
                predictedWaste: predictions[i],
                uploadedBy: req.user.userId,
                uploadedByName: req.user.name
            });
            await record.save();
            savedRecords.push(record);
        }

        res.json({
            message: 'Data uploaded and predictions made successfully',
            savedCount: savedRecords.length,
            data: savedRecords
        });
    } catch (error) {
        console.error('Upload error:', error.message || error);
        res.status(500).json({ error: 'Upload failed', details: error.message });
    }
});

app.get('/dashboard', authenticateToken, async (req, res) => {
    try {
        let query = {};
        
        // Operators see only their own data
        if (req.user.role === 'operator') {
            query.uploadedBy = req.user.userId;
        }
        // Managers and Admins see all data

        const data = await WasteData.find(query).sort({ createdAt: -1 }).limit(100);
        res.json(data);
    } catch (error) {
        console.error('Dashboard error:', error);
        res.status(500).json({ error: 'Failed to fetch dashboard data' });
    }
});

/**
 * Generate PDF report (Manager and Admin only)
 * GET /report
 */
app.get('/report', authenticateToken, authorizeRoles('manager', 'admin'), async (req, res) => {
    try {
        const data = await WasteData.find().sort({ createdAt: -1 }).limit(100);

        const doc = new PDFDocument();
        const filename = `waste-report-${Date.now()}.pdf`;
        const filepath = path.join(__dirname, 'reports', filename);

        const writeStream = fs.createWriteStream(filepath);
        doc.pipe(writeStream);

        // PDF Content
        doc.fontSize(20).text('Waste Management Report', { align: 'center' });
        doc.moveDown();
        doc.fontSize(12).text(`Generated: ${new Date().toLocaleString()}`);
        doc.text(`Total Records: ${data.length}`);
        doc.moveDown();

        // Stats
        const totalWaste = data.reduce((sum, item) => sum + item.predictedWaste, 0);
        const avgWaste = data.length > 0 ? totalWaste / data.length : 0;

        doc.text(`Total Predicted Waste: ${totalWaste.toFixed(2)} kg`);
        doc.text(`Average Waste per Record: ${avgWaste.toFixed(2)} kg`);
        doc.moveDown(2);

        // Table header
        doc.fontSize(10);
        const headers = ['Material', 'Quantity', 'Days', 'Predicted Waste'];
        const colWidth = 120;
        let x = 50;
        headers.forEach(header => {
            doc.text(header, x, doc.y, { width: colWidth, continued: false });
            x += colWidth;
        });
        doc.moveDown();

        // Table rows
        data.slice(0, 50).forEach(item => {
            x = 50;
            doc.text(item.material, x, doc.y, { width: colWidth, continued: false });
            x += colWidth;
            doc.text(item.quantity.toString(), x, doc.y - 12, { width: colWidth, continued: false });
            x += colWidth;
            doc.text(item.days_used.toString(), x, doc.y - 12, { width: colWidth, continued: false });
            x += colWidth;
            doc.text(item.predictedWaste.toFixed(2), x, doc.y - 12, { width: colWidth, continued: false });
            doc.moveDown();
        });

        doc.end();

        writeStream.on('finish', () => {
            res.download(filepath, filename, (err) => {
                if (err) {
                    console.error('Download error:', err);
                }
                // Clean up file after download
                fs.unlinkSync(filepath);
            });
        });
    } catch (error) {
        console.error('Report generation error:', error);
        res.status(500).json({ error: 'Report generation failed' });
    }
});

/**
 * Get statistics (Manager and Admin only)
 * GET /api/stats
 */
app.get('/api/stats', authenticateToken, authorizeRoles('manager', 'admin'), async (req, res) => {
    try {
        const totalRecords = await WasteData.countDocuments();
        const data = await WasteData.find();
        
        const totalWaste = data.reduce((sum, item) => sum + item.predictedWaste, 0);
        const avgWaste = totalRecords > 0 ? totalWaste / totalRecords : 0;
        
        const highWaste = data.filter(item => item.predictedWaste > 100).length;
        const mediumWaste = data.filter(item => item.predictedWaste > 50 && item.predictedWaste <= 100).length;
        const lowWaste = data.filter(item => item.predictedWaste <= 50).length;

        res.json({
            totalRecords,
            totalWaste: totalWaste.toFixed(2),
            avgWaste: avgWaste.toFixed(2),
            wasteDistribution: {
                high: highWaste,
                medium: mediumWaste,
                low: lowWaste
            }
        });
    } catch (error) {
        console.error('Stats error:', error);
        res.status(500).json({ error: 'Failed to fetch statistics' });
    }
});

/**
 * Image detection endpoint
 * POST /api/detect-image
 */
app.post('/api/detect-image', authenticateToken, authorizeRoles('operator', 'admin'), upload.single('image'), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ error: 'No image uploaded' });
        }

        // Read the uploaded image file
        const imageData = fs.readFileSync(req.file.path);
        const base64Image = imageData.toString('base64');

        // Call ML service for image detection
        const mlResponse = await axios.post('http://127.0.0.1:5002/detect', {
            image: base64Image
        });

        // Clean up uploaded file
        fs.unlinkSync(req.file.path);

        res.json({
            message: 'Image processed successfully',
            detection: mlResponse.data
        });
    } catch (error) {
        console.error('Image detection error:', error);
        res.status(500).json({ error: 'Image detection failed', details: error.message });
    }
});

// ============= HEALTH CHECK =============

app.get('/', (req, res) => {
    res.json({ 
        status: 'Waste Management Backend Running',
        version: '2.0',
        endpoints: {
            auth: '/api/auth/login, /api/auth/register',
            admin: '/api/admin/users',
            data: '/upload, /dashboard, /report, /api/stats, /api/detect-image'
        }
    });
});

// ============= START SERVER =============

app.listen(PORT, () => {
    console.log(`✅ Backend listening on http://localhost:${PORT}`);
});
