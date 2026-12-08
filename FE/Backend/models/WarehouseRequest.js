const mongoose = require('mongoose');
const schema = new mongoose.Schema(
  {
    company: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    companyName: String,
    reference: { type: String, required: true, unique: true },
    type: { type: String, enum: ['open', 'delete'], required: true },
    city: String,
    address: String,
    contact: String,
    note: String,
    proposedSlots: Number,
    warehouseId: String,
    status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
    decidedAt: Date,
    decidedBy: String,
    decisionNote: { type: String, maxlength: 1000 },
  },
  { timestamps: true }
);
module.exports = mongoose.model('WarehouseRequest', schema);
