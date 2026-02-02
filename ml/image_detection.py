from flask import Flask, request, jsonify
from flask_cors import CORS
import base64
import io
from PIL import Image
import numpy as np

app = Flask(__name__)
CORS(app)

# Waste categories with risk assessment
WASTE_CATEGORIES = {
    'plastic': {'risk': 'medium', 'recyclable': True},
    'metal': {'risk': 'low', 'recyclable': True},
    'organic': {'risk': 'high', 'recyclable': False},
    'glass': {'risk': 'medium', 'recyclable': True},
    'paper': {'risk': 'low', 'recyclable': True},
    'concrete': {'risk': 'low', 'recyclable': False},
    'wood': {'risk': 'low', 'recyclable': True},
    'hazardous': {'risk': 'critical', 'recyclable': False}
}

@app.route('/')
def home():
    return jsonify({"status": "Image Detection Service Running", "port": 5002})

@app.route('/detect', methods=['POST'])
def detect_waste():
    try:
        data = request.get_json()
        
        if 'image' not in data:
            return jsonify({"error": "No image provided"}), 400
        
        # Decode base64 image
        image_data = base64.b64decode(data['image'])
        image = Image.open(io.BytesIO(image_data))
        
        # Convert to RGB if necessary
        if image.mode != 'RGB':
            image = image.convert('RGB')
        
        # Convert to numpy array
        img_array = np.array(image)
        
        # Improved detection using texture and color features
        detected_type = detect_waste_advanced(img_array)
        waste_info = WASTE_CATEGORIES.get(detected_type, WASTE_CATEGORIES['plastic'])
        
        print(f"✅ Detection: {detected_type}, Risk: {waste_info['risk']}")
        
        return jsonify({
            "detected_type": detected_type,
            "risk_level": waste_info['risk'],
            "recyclable": waste_info['recyclable'],
            "confidence": 0.78,  # Demo value
            "recommendations": get_recommendations(detected_type, waste_info['risk'])
        })
        
    except Exception as e:
        print(f"❌ Error: {str(e)}")
        return jsonify({"error": str(e)}), 500

def detect_waste_advanced(img_array):
    """
    Improved waste detection using multiple features:
    - Color histogram analysis
    - Texture analysis (variance, edges)
    - Brightness and saturation
    
    For production: Replace with trained CNN model (ResNet, MobileNet, EfficientNet)
    Using datasets like TrashNet, TACO, or custom waste dataset
    """
    # Extract features
    features = extract_features(img_array)
    
    # Simple rule-based classification (replace with ML model)
    avg_r, avg_g, avg_b = features['avg_color']
    brightness = features['brightness']
    saturation = features['saturation']
    variance = features['variance']
    
    # Classification logic based on visual properties
    
    # Plastic: Usually colorful, smooth texture (low variance)
    if saturation > 0.3 and variance < 800 and brightness > 100:
        if avg_b > avg_r * 1.2 or avg_r > avg_g * 1.2:
            return 'plastic'
    
    # Metal: High brightness, low color variance, metallic sheen
    if brightness > 120 and saturation < 0.2 and variance > 500:
        return 'metal'
    
    # Concrete/Cement: Gray tones, medium brightness, rough texture
    if (80 < brightness < 150 and saturation < 0.15 and 
        abs(avg_r - avg_g) < 15 and abs(avg_g - avg_b) < 15 and variance > 600):
        return 'concrete'
    
    # Organic/Food waste: Green/brown tones, irregular texture
    if avg_g > avg_r * 0.9 and avg_g > avg_b * 1.1 and saturation > 0.2:
        return 'organic'
    
    # Paper: White/light colors, low saturation, medium variance
    if brightness > 180 and saturation < 0.15 and variance < 500:
        return 'paper'
    
    # Glass: Transparent/reflective, high brightness variation
    if brightness > 100 and variance > 1000 and saturation < 0.3:
        return 'glass'
    
    # Wood: Brown tones, medium brightness, high texture variance
    if (avg_r > avg_b * 1.2 and avg_r > avg_g * 1.1 and 
        60 < brightness < 120 and variance > 700):
        return 'wood'
    
    # Hazardous: Red/yellow warning colors
    if (avg_r > 150 and avg_g < 100 and avg_b < 100) or (avg_r > 200 and avg_g > 150 and avg_b < 100):
        return 'hazardous'
    
    # Default fallback
    return 'plastic'

def extract_features(img_array):
    """Extract color and texture features from image"""
    # Color features
    avg_color = img_array.mean(axis=(0, 1))
    avg_r, avg_g, avg_b = avg_color[:3]
    
    # Brightness (average of RGB)
    brightness = (avg_r + avg_g + avg_b) / 3
    
    # Saturation (color intensity)
    max_rgb = max(avg_r, avg_g, avg_b)
    min_rgb = min(avg_r, avg_g, avg_b)
    saturation = (max_rgb - min_rgb) / max_rgb if max_rgb > 0 else 0
    
    # Texture variance (roughness indicator)
    gray = np.mean(img_array, axis=2)
    variance = np.var(gray)
    
    return {
        'avg_color': (avg_r, avg_g, avg_b),
        'brightness': brightness,
        'saturation': saturation,
        'variance': variance
    }

def get_recommendations(waste_type, risk):
    """Provide disposal recommendations based on waste type"""
    recommendations = {
        'plastic': "♻️ Separate and recycle. Clean before disposal. Check recycling symbol (1-7) for proper sorting.",
        'metal': "♻️ Highly recyclable. Clean and separate ferrous (magnetic) from non-ferrous metals.",
        'organic': "🌱 Compost if possible. High decomposition rate. Keep separate from recyclables to avoid contamination.",
        'glass': "♻️ Recyclable indefinitely. Separate by color (clear, green, brown) if possible. Handle with care.",
        'paper': "♻️ Recyclable. Keep dry and clean. Remove plastic windows from envelopes. Shred sensitive documents.",
        'concrete': "🏗️ Construction waste. Can be crushed and reused as aggregate. Take to construction waste facility.",
        'wood': "♻️ Recyclable or compostable. Untreated wood can be chipped for mulch. Remove nails/hardware first.",
        'hazardous': "⚠️ CRITICAL: Contains toxic materials. Dispose at designated hazardous waste facility ONLY! Do not mix with regular waste!"
    }
    return recommendations.get(waste_type, "Proper disposal at appropriate facility recommended.")

if __name__ == '__main__':
    print("=" * 60)
    print("🚀 Advanced Image Detection Service Starting...")
    print("=" * 60)
    print("📍 Running on: http://localhost:5002")
    print("📷 Ready to detect waste from images")
    print("🎯 Using improved feature-based classification")
    print("=" * 60)
    app.run(host='0.0.0.0', port=5002, debug=True)
