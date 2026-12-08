const mongoose = require('mongoose');
const Company = require('../models/Company');
const { provision, siteSummaries } = require('../services/provisioning');
const { sendApprovalEmail, sendRejectionEmail } = require('../utils/emailService');
const httpError = require('../utils/httpError');
const endpoint = (fn) => async (req, res, next) => {
  try {
    res.json(await fn(req));
  } catch (err) {
    next(err);
  }
};
const identifierQuery = (identifier) =>
  mongoose.isObjectIdOrHexString(identifier)
    ? { _id: identifier }
    : {
        email: String(identifier || '')
          .trim()
          .toLowerCase(),
      };
exports.getAllCompanies = endpoint(async () => ({
  success: true,
  companies: await Company.find().select('-password -googleId').sort({ createdAt: -1 }),
}));
exports.getAllWarehouses = endpoint(async () => ({
  success: true,
  warehouses: await siteSummaries(await Company.find({ status: 'approved' }), 'platform-admin'),
}));
exports.decideCompany = endpoint(async (req) => {
  const identifier = req.params.identifier || req.body.email || req.body.id;
  if (!identifier || !['approved', 'rejected'].includes(req.body.decision))
    throw httpError(400, 'A company identifier and valid decision are required.');
  let company;
  await mongoose.connection.transaction(async (session) => {
    company = await Company.findOne(identifierQuery(identifier)).session(session);
    if (!company) throw httpError(404, 'Company not found.');
    if (company.status !== 'pending')
      throw httpError(409, 'This registration has already been reviewed.');
    company.status = req.body.decision;
    company.decidedAt = new Date();
    company.decisionNote = String(req.body.reason || '').slice(0, 1000);
    if (company.status === 'approved') {
      const count = Math.min(10, company.requestedWarehouses);
      for (let i = 0; i < count; i++)
        await provision(
          company,
          { city: i ? 'Regional Hub ' + (i + 1) : 'Central Hub', slots: 32 },
          session
        );
    }
    await company.save({ session });
  });
  const notify = company.status === 'approved' ? sendApprovalEmail : sendRejectionEmail;
  const emailResult = await notify({
    to: company.email,
    companyName: company.name,
    contactName: company.contact,
    reason: company.decisionNote,
  });
  return {
    success: true,
    message: 'Company registration ' + company.status + '.',
    company: { id: company._id, name: company.name, status: company.status },
    emailSent: emailResult.success,
    emailError: emailResult.error || null,
  };
});
exports.deletePendingCompany = endpoint(async (req) => {
  const query = identifierQuery(req.params.identifier || req.body?.identifier || req.body?.email);
  const company = await Company.findOne(query);
  if (!company) throw httpError(404, 'Company not found.');
  if (!['pending', 'rejected'].includes(company.status) || company.warehouses.length)
    throw httpError(409, 'Only inactive registrations with no warehouses can be deleted.');
  const result = await Company.deleteOne({
    _id: company._id,
    status: { $in: ['pending', 'rejected'] },
    'warehouses.0': { $exists: false },
  });
  if (!result.deletedCount) throw httpError(409, 'This company changed. Refresh before deleting.');
  return { success: true, message: 'Registration deleted.' };
});
exports.getPlatformStats = endpoint(async () => ({
  success: true,
  stats: {
    totalCompanies: await Company.countDocuments(),
    pendingCompanies: await Company.countDocuments({ status: 'pending' }),
    approvedCompanies: await Company.countDocuments({ status: 'approved' }),
  },
}));
