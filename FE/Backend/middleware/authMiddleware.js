const jwt = require('jsonwebtoken');
const Company = require('../models/Company');
const httpError = require('../utils/httpError');
const sessions = require('../services/accountSessions');
const protect = async (req, res, next) => {
  try {
    const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
    if (!token) throw httpError(401, 'Please sign in to continue.');
    let decoded;
    try {
      decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    } catch {
      throw httpError(401, 'Your session has expired. Please sign in again.');
    }
    if (decoded.purpose) throw httpError(401, 'An account token is required.');
    await sessions.check(decoded, token);
    if (decoded.role === 'platform-admin') {
      if (
        !process.env.PLATFORM_ADMIN_EMAIL ||
        decoded.email !== process.env.PLATFORM_ADMIN_EMAIL.trim().toLowerCase()
      )
        throw httpError(401, 'Admin account is no longer configured.');
      req.user = { role: decoded.role, email: decoded.email, company: 'OptiVault' };
    } else {
      if (!['company-admin', 'supervisor'].includes(decoded.role))
        throw httpError(403, 'Invalid account role.');
      const company = await Company.findById(decoded.id).select('-password +authVersion');
      if (company && Number(company.authVersion || 0) !== Number(decoded.authVersion || 0))
        throw httpError(401, 'Your password or session changed. Please sign in again.');
      if (!company || company.status !== 'approved')
        throw httpError(403, 'This company account is not active.');
      if (company.emailVerificationRequired && !company.emailVerifiedAt)
        throw httpError(403, 'Verify your company email before entering the workspace.');
      req.user = {
        id: company._id.toString(),
        role: decoded.role,
        email: company.email,
        company: company.name,
        status: company.status,
        authVersion: Number(company.authVersion || 0),
      };
    }
    next();
  } catch (err) {
    next(err);
  }
};
const requireRole =
  (...roles) =>
  (req, res, next) =>
    roles.includes(req.user?.role)
      ? next()
      : next(httpError(403, 'Your role does not permit this action.'));
const authorizeWarehouse = async (req, res, next) => {
  try {
    const id = req.params.warehouseId || req.body?.warehouseId;
    if (typeof id !== 'string' || !/^[A-Z0-9_-]{3,80}$/i.test(id))
      throw httpError(400, 'A valid warehouse ID is required.');
    req.warehouseId = id.trim().toUpperCase();
    const owners = await Company.find({ 'warehouses.id': req.warehouseId });
    if (owners.length > 1)
      throw httpError(
        409,
        'Legacy warehouse ID has multiple owners. Resolve ownership before using this warehouse.'
      );
    const owner = owners[0];
    if (!owner || owner.status !== 'approved') throw httpError(404, 'Warehouse not found.');
    if (req.user.role !== 'platform-admin' && owner._id.toString() !== req.user.id)
      throw httpError(403, 'This warehouse belongs to another company.');
    req.warehouseCompany = owner;
    req.warehouse = owner.warehouses.find((w) => w.id === req.warehouseId);
    next();
  } catch (err) {
    next(err);
  }
};
const requireUnlock = (req, res, next) => {
  if (req.user.role !== 'supervisor') return next();
  try {
    const grant = jwt.verify(req.headers['x-warehouse-access'], process.env.JWT_SECRET, {
      algorithms: ['HS256'],
    });
    if (
      grant.purpose !== 'warehouse-access' ||
      grant.warehouseId !== req.warehouseId ||
      grant.userId !== req.user.id ||
      Number(grant.authVersion || 0) !== Number(req.user.authVersion || 0)
    )
      throw new Error('Invalid grant');
    next();
  } catch {
    next(httpError(403, 'Unlock this warehouse with its passcode first.'));
  }
};
module.exports = { protect, requireRole, authorizeWarehouse, requireUnlock };
