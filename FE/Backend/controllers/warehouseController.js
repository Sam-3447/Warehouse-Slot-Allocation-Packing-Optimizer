const jwt = require('jsonwebtoken');
const { timingSafeEqual } = require('crypto');
const { Slot, Company, Allocation } = require('../models');
const WarehouseState = require('../models/WarehouseState');
const Movement = require('../models/Movement');
const { mutate, retryPending } = require('../services/inventory');
const { normalizeItem, expand, allocate, quantity, accepts } = require('../services/packing');
const httpError = require('../utils/httpError');
const endpoint = (fn) => async (req, res, next) => {
  try {
    res.json(await fn(req));
  } catch (err) {
    next(err);
  }
};
exports.getCompanyWarehouses = endpoint(async (req) => {
  const company =
    req.user.role === 'platform-admin'
      ? await Company.findOne({ name: req.params.companyName })
      : await Company.findById(req.user.id);
  if (!company) throw httpError(404, 'Company not found.');
  if (req.user.role !== 'platform-admin' && company.name !== req.params.companyName)
    throw httpError(403, 'Company access denied.');
  return {
    success: true,
    company: company.name,
    warehouses: await require('../services/provisioning').siteSummaries([company], req.user.role),
  };
});
exports.unlockWarehouse = endpoint(async (req) => {
  const entered = Buffer.from(String(req.body.passcode || ''));
  const expected = Buffer.from(req.warehouse.passcode || '');
  if (!expected.length || entered.length !== expected.length || !timingSafeEqual(entered, expected))
    throw httpError(403, 'Incorrect warehouse passcode.');
  return {
    success: true,
    accessToken: jwt.sign(
      {
        purpose: 'warehouse-access',
        userId: req.user.id,
        warehouseId: req.warehouseId,
        authVersion: req.user.authVersion || 0,
      },
      process.env.JWT_SECRET,
      { expiresIn: '4h' }
    ),
  };
});
exports.getWarehouseFull = endpoint(async (req) => {
  const slots = await Slot.find({ warehouseId: req.warehouseId })
    .sort({ rackId: 1, bay: 1, level: 1 })
    .lean();
  const state = await WarehouseState.findOne({ warehouseId: req.warehouseId }).lean();
  const racks = new Map();
  for (const s of slots) {
    if (!racks.has(s.rackId))
      racks.set(s.rackId, {
        id: s.rackId,
        name: s.rackName,
        zone: s.zone,
        distanceFromDock: s.distanceFromDock,
        slots: [],
      });
    racks.get(s.rackId).slots.push({ ...s, id: s.slotId });
  }
  return {
    success: true,
    warehouse: {
      id: req.warehouseId,
      name: req.warehouse.name,
      sector: req.warehouse.city,
      racks: [...racks.values()],
      pending: state?.pending || [],
      log: state?.log || [],
      revision: state?.revision || 0,
    },
  };
});
exports.allocateStock = endpoint(async (req) => {
  const item = normalizeItem(req.body.item);
  return mutate(req, 'inbound', (slots, pending) => {
    const { placed, rejected } = allocate(slots, expand(item));
    pending.push(...rejected.map(({ reason, ...unit }) => unit));
    return {
      placed,
      rejected,
      summary: {
        requestedQty: item.quantity,
        placedQty: placed.length,
        rejectedQty: rejected.length,
      },
      message:
        'Received ' +
        item.quantity +
        ' × ' +
        item.sku +
        ': ' +
        placed.length +
        ' placed, ' +
        rejected.length +
        ' waiting.',
    };
  });
});
exports.removeStock = endpoint(async (req) => {
  const count = quantity(req.body.quantity, 10000),
    sku = String(req.body.sku || '')
      .toUpperCase()
      .trim();
  return mutate(req, 'outbound', (slots, pending) => {
    const slot = slots.find((s) => s.slotId === String(req.body.slotId || '').toUpperCase());
    if (!slot) throw httpError(404, 'Source slot not found.');
    const matches = slot.units.filter((u) => u.sku === sku);
    if (matches.length < count)
      throw httpError(400, 'Only ' + matches.length + ' matching units are available.');
    const refs = new Set(matches.slice(0, count).map((u) => u.ref));
    slot.units = slot.units.filter((u) => !refs.has(u.ref));
    const reallocated = retryPending(slots, pending);
    return {
      removed: count,
      reallocated,
      message:
        'Removed ' +
        count +
        ' × ' +
        sku +
        ' from ' +
        slot.slotId +
        '; ' +
        reallocated.length +
        ' waiting units placed.',
    };
  });
});
exports.transferStock = endpoint(async (req) => {
  const count = quantity(req.body.quantity, 10000),
    sku = String(req.body.sku || '')
      .toUpperCase()
      .trim();
  const fromId = String(req.body.fromSlotId || '').toUpperCase(),
    toId = String(req.body.toSlotId || '').toUpperCase();
  if (fromId === toId) throw httpError(400, 'Choose a different destination slot.');
  return mutate(req, 'transfer', (slots, pending) => {
    const from = slots.find((s) => s.slotId === fromId),
      to = slots.find((s) => s.slotId === toId);
    if (!from || !to) throw httpError(404, 'Source or destination slot not found.');
    const units = from.units.filter((u) => u.sku === sku).slice(0, count);
    if (units.length !== count) throw httpError(400, 'Not enough units are available.');
    for (const unit of units) {
      const error = accepts(to, unit);
      if (error) throw httpError(400, error);
      to.units.push(unit);
    }
    const refs = new Set(units.map((u) => u.ref));
    from.units = from.units.filter((u) => !refs.has(u.ref));
    const reallocated = retryPending(slots, pending);
    return {
      transferredCount: count,
      reallocated,
      message: 'Transferred ' + count + ' × ' + sku + ' from ' + fromId + ' to ' + toId + '.',
    };
  });
});
exports.resetWarehouse = endpoint((req) =>
  mutate(req, 'reset', (slots, pending) => {
    if (req.body.confirm !== req.warehouseId)
      throw httpError(400, 'Confirm reset with the warehouse ID.');
    slots.forEach((s) => {
      s.units = [];
    });
    pending.splice(0);
    return { message: 'Cleared all stock and waiting units in ' + req.warehouseId + '.' };
  })
);
exports.getWarehouseSlots = endpoint(async (req) => ({
  success: true,
  slots: await Slot.find({ warehouseId: req.warehouseId }).lean(),
}));
exports.getWarehouseAllocations = endpoint(async (req) => ({
  success: true,
  movements: await Movement.find({ warehouseId: req.warehouseId })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean(),
  legacyAllocations: await Allocation.find({ warehouseId: req.warehouseId })
    .sort({ createdAt: -1 })
    .limit(20)
    .lean(),
}));
exports.renameWarehouse = endpoint(async (req) => {
  const name = typeof req.body.newName === 'string' ? req.body.newName.trim() : '',
    city = typeof req.body.newCity === 'string' ? req.body.newCity.trim() : '';
  if (!name || name.length > 160 || !city || city.length > 100)
    throw httpError(400, 'A valid facility name and city are required.');
  const company = await Company.findOneAndUpdate(
    { _id: req.warehouseCompany._id, 'warehouses.id': req.warehouseId },
    { $set: { 'warehouses.$.name': name, 'warehouses.$.city': city } },
    { returnDocument: 'after', runValidators: true }
  );
  return { success: true, warehouse: company.warehouses.find((w) => w.id === req.warehouseId) };
});
