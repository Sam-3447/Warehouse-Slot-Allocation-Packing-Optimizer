const mongoose = require('mongoose');
const schema = new mongoose.Schema(
  {
    warehouseId: { type: String, required: true, index: true },
    idempotencyKey: { type: String, required: true },
    requestHash: { type: String, required: true },
    type: { type: String, enum: ['inbound', 'outbound', 'transfer', 'reset'], required: true },
    email: String,
    result: mongoose.Schema.Types.Mixed,
  },
  { timestamps: true }
);
schema.index({ warehouseId: 1, idempotencyKey: 1 }, { unique: true });
module.exports = mongoose.model('Movement', schema);
