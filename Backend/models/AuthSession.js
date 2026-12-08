const mongoose = require('mongoose');

const schema = new mongoose.Schema(
  {
    _id: String,
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', index: true },
    role: String,
    purpose: { type: String, default: 'account' },
    expiresAt: { type: Date, required: true, expires: 0 },
    revokedAt: Date,
  },
  { timestamps: true }
);

module.exports = mongoose.model('AuthSession', schema);
