const { randomUUID, randomInt } = require('crypto');
const Slot = require('../models/Slot');
const WarehouseState = require('../models/WarehouseState');
const { buildSlots } = require('./packing');
async function provision(company, details, session) {
  const id = 'WH-' + randomUUID().replaceAll('-', '').toUpperCase();
  const site = {
    id,
    name: details.name || company.name + ' — ' + details.city,
    city: details.city,
    address: details.address || '',
    passcode: String(randomInt(100000, 1000000)),
    slots: details.slots || 32,
  };
  await Slot.insertMany(buildSlots(id, site.slots), { session });
  await WarehouseState.create([{ warehouseId: id, pending: [], log: [], revision: 0 }], {
    session,
  });
  company.warehouses.push(site);
  return site;
}
async function siteSummaries(companies, role) {
  const ids = companies.flatMap((c) => c.warehouses.map((w) => w.id));
  const slots = await Slot.aggregate([
    { $match: { warehouseId: { $in: ids } } },
    {
      $group: {
        _id: '$warehouseId',
        totalSlots: { $sum: 1 },
        capacity: { $sum: '$maxVolume' },
        used: { $sum: '$currentVolume' },
        emptySlots: {
          $sum: { $cond: [{ $eq: [{ $size: { $ifNull: ['$units', []] } }, 0] }, 1, 0] },
        },
      },
    },
  ]);
  const states = await WarehouseState.find({ warehouseId: { $in: ids } })
    .select('warehouseId pending')
    .lean();
  return companies.flatMap((company) =>
    company.warehouses.map((w) => {
      const summary = slots.find((s) => s._id === w.id),
        state = states.find((s) => s.warehouseId === w.id);
      const data = w.toObject();
      if (role === 'supervisor') delete data.passcode;
      return {
        ...data,
        company: company.name,
        companyId: company._id.toString(),
        stats: {
          totalSlots: summary?.totalSlots || 0,
          capacityUsed: summary?.capacity ? Math.round((summary.used / summary.capacity) * 100) : 0,
          emptySlots: summary?.emptySlots || 0,
          usedLitres: summary?.used || 0,
          totalLitres: summary?.capacity || 0,
          pending: state?.pending.length || 0,
        },
      };
    })
  );
}
module.exports = { provision, siteSummaries };
