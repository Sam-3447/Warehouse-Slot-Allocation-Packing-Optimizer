require('../config/env');
const mongoose = require('mongoose');
const Company = require('../models/Company');
const Slot = require('../models/Slot');
(async () => {
  await require('../config/db')();
  const companies = await Company.find().select('name warehouses').lean();
  const owners = new Map();
  for (const company of companies)
    for (const site of company.warehouses) {
      if (!owners.has(site.id)) owners.set(site.id, []);
      owners.get(site.id).push({ companyId: company._id.toString(), company: company.name });
    }
  const collisions = [...owners]
    .filter(([, list]) => list.length > 1)
    .map(([warehouseId, companies]) => ({ warehouseId, companies }));
  const slotIds = await Slot.distinct('warehouseId');
  const unowned = slotIds.filter((id) => !owners.has(id));
  console.log(
    JSON.stringify({ readOnly: true, collisions, unownedWarehouseIds: unowned }, null, 2)
  );
  if (collisions.length || unowned.length) process.exitCode = 1;
})()
  .catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
