const mongoose = require('mongoose');
const unitSchema = require('./Slot').schema.path('units').schema;
const schema = new mongoose.Schema(
  {
    warehouseId: { type: String, required: true, unique: true },
    revision: { type: Number, default: 0 },
    pending: [unitSchema],
    log: [{ text: String, at: Date, email: String, kind: String }],
  },
  { timestamps: true }
);
module.exports = mongoose.model('WarehouseState', schema);
