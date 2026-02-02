// models/WasteData.js
const mongoose = require('mongoose');

const WasteSchema = new mongoose.Schema({
  material: { type: String, default: "" },
  quantity: { type: Number, default: 0 },
  days_used: { type: Number, default: 0 },
  predictedWaste: { type: Number, default: 0 },
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('WasteData', WasteSchema);
