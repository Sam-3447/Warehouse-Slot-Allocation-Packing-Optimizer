const mongoose = require('mongoose');
const { randomUUID } = require('crypto');
const Company = require('../models/Company');
const Slot = require('../models/Slot');
const WarehouseState = require('../models/WarehouseState');
const WarehouseRequest = require('../models/WarehouseRequest');
const { provision } = require('../services/provisioning');
const httpError = require('../utils/httpError');
const endpoint = (fn) => async (req, res, next) => {
  try {
    res.json(await fn(req));
  } catch (err) {
    next(err);
  }
};
const field = (value, name, max = 160) => {
  if (typeof value !== 'string' || !value.trim() || value.length > max)
    throw httpError(400, name + ' is required (maximum ' + max + ' characters).');
  return value.trim();
};
exports.list = endpoint(async (req) => ({
  success: true,
  requests: await WarehouseRequest.find(
    req.user.role === 'platform-admin' ? {} : { company: req.user.id }
  )
    .sort({ createdAt: -1 })
    .limit(500)
    .lean(),
}));
exports.create = endpoint(async (req) => {
  const company = await Company.findById(req.user.id);
  const type = req.body.type;
  if (!['open', 'delete'].includes(type))
    throw httpError(400, 'Choose an addition or decommission request.');
  const details = {
    company: company._id,
    companyName: company.name,
    type,
    reference: 'REQ-' + randomUUID().toUpperCase(),
    note: String(req.body.note || '').slice(0, 2000),
  };
  if (type === 'open') {
    details.city = field(req.body.city, 'City', 100);
    details.address = field(req.body.address, 'Address', 300);
    details.contact = field(req.body.contact, 'Contact');
    const slots = Number(req.body.proposedSlots);
    if (!Number.isInteger(slots) || slots < 8 || slots > 512 || slots % 8)
      throw httpError(400, 'Slot count must be a multiple of 8 between 8 and 512.');
    details.proposedSlots = slots;
  } else {
    const warehouse = company.warehouses.find((w) => w.id === req.body.warehouseId);
    if (!warehouse) throw httpError(403, 'This warehouse is not part of your company.');
    if (
      await WarehouseRequest.exists({
        company: company._id,
        warehouseId: warehouse.id,
        type,
        status: 'pending',
      })
    )
      throw httpError(409, 'A removal request is already pending.');
    details.warehouseId = warehouse.id;
    details.city = warehouse.city;
  }
  return {
    success: true,
    request: await WarehouseRequest.create(details),
    message: 'Request submitted to the platform team.',
  };
});
exports.decide = endpoint(async (req) => {
  if (
    req.body.reason !== undefined &&
    (typeof req.body.reason !== 'string' || req.body.reason.length > 1000)
  )
    throw httpError(400, 'Use a review note of at most 1000 characters.');
  if (
    !mongoose.isObjectIdOrHexString(req.params.id) ||
    !['approved', 'rejected'].includes(req.body.decision)
  )
    throw httpError(400, 'A valid request and decision are required.');
  let request;
  await mongoose.connection.transaction(async (session) => {
    request = await WarehouseRequest.findById(req.params.id).session(session);
    if (!request) throw httpError(404, 'Request not found.');
    if (request.status !== 'pending')
      throw httpError(409, 'This request has already been reviewed.');
    const company = await Company.findById(request.company).session(session);
    if (!company || company.status !== 'approved')
      throw httpError(409, 'Company is no longer active.');
    if (req.body.decision === 'approved') {
      if (request.type === 'open') {
        const site = await provision(
          company,
          { city: request.city, address: request.address, slots: request.proposedSlots },
          session
        );
        request.warehouseId = site.id;
      } else {
        const owners = await Company.countDocuments({
          'warehouses.id': request.warehouseId,
        }).session(session);
        if (owners !== 1)
          throw httpError(409, 'Resolve legacy warehouse ownership before decommissioning.');
        const state = await WarehouseState.findOneAndUpdate(
          { warehouseId: request.warehouseId },
          { $inc: { revision: 1 } },
          { returnDocument: 'after', session }
        );
        if (
          state?.pending.length ||
          (await Slot.exists({
            warehouseId: request.warehouseId,
            'units.0': { $exists: true },
          }).session(session))
        )
          throw httpError(409, 'Clear inventory and waiting stock before decommissioning.');
        company.warehouses = company.warehouses.filter((w) => w.id !== request.warehouseId);
        await Slot.deleteMany({ warehouseId: request.warehouseId }, { session });
        await WarehouseState.deleteOne({ warehouseId: request.warehouseId }, { session });
      }
      await company.save({ session });
    }
    request.status = req.body.decision;
    request.decidedAt = new Date();
    request.decidedBy = req.user.email;
    request.decisionNote = (req.body.reason || '').trim();
    await request.save({ session });
  });
  return { success: true, request, message: 'Warehouse request ' + request.status + '.' };
});
exports.remove = endpoint(async (req) => {
  if (!mongoose.isObjectIdOrHexString(req.params.id)) throw httpError(400, 'Invalid request.');
  const result = await WarehouseRequest.deleteOne({
    _id: req.params.id,
    status: { $in: ['pending', 'rejected'] },
  });
  if (!result.deletedCount)
    throw httpError(409, 'Only pending or rejected requests can be deleted.');
  return { success: true };
});
