// Disposable local demonstration. This process never uses MONGODB_URI from .env.
const path = require('path');
const { randomBytes } = require('crypto');
process.env.MONGOMS_DOWNLOAD_DIR = path.resolve(__dirname, '../.cache/mongodb-binaries');
process.env.JWT_SECRET = randomBytes(48).toString('hex');
process.env.PLATFORM_ADMIN_EMAIL = 'admin@ce3.test';
process.env.PLATFORM_ADMIN_PASSWORD = 'CE3-Demo-Admin-2026!';
process.env.NODE_ENV = 'development';
process.env.EMAIL_RELAY_URL = '';
process.env.EMAIL_RELAY_SECRET = '';
process.env.GOOGLE_CLIENT_ID = '';
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
let repl, server;
(async () => {
  repl = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: 'wiredTiger' },
    binary: { version: '8.2.1' },
  });
  process.env.MONGODB_URI = repl.getUri('optivault_ce3_demo');
  await mongoose.connect(process.env.MONGODB_URI);
  const app = require('../Backend/server');
  const Company = require('../Backend/models/Company');
  const Slot = require('../Backend/models/Slot');
  const { provision } = require('../Backend/services/provisioning');
  const { allocate, expand, normalizeItem, totals } = require('../Backend/services/packing');
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  let company;
  await mongoose.connection.transaction(async (session) => {
    [company] = await Company.create(
      [
        {
          name: 'CE3 Demo Logistics',
          contact: 'Demo owner',
          email: 'company@ce3.test',
          password: 'CE3-Demo-Company-2026!',
          status: 'approved',
          requestedWarehouses: 2,
        },
      ],
      { session }
    );
    await provision(company, { city: 'Mohali', slots: 32 }, session);
    await provision(company, { city: 'Chandigarh', slots: 24 }, session);
    await company.save({ session });
  });
  const slots = await Slot.find({ warehouseId: company.warehouses[0].id });
  allocate(
    slots,
    expand(
      normalizeItem({
        sku: 'SKU-DEMO',
        name: 'Pallet wrap',
        l: 60,
        w: 40,
        h: 35,
        weight: 14,
        qty: 12,
        velocity: 'fast',
        fragile: false,
      })
    )
  );
  for (const slot of slots) {
    totals(slot);
    await slot.save();
  }
  server = app.listen(5011, '127.0.0.1', () =>
    console.log(
      JSON.stringify(
        {
          url: 'http://127.0.0.1:5011',
          admin: {
            email: process.env.PLATFORM_ADMIN_EMAIL,
            password: process.env.PLATFORM_ADMIN_PASSWORD,
          },
          company: { email: company.email, password: 'CE3-Demo-Company-2026!' },
          warehouses: company.warehouses.map((w) => ({
            id: w.id,
            name: w.name,
            passcode: w.passcode,
          })),
          note: 'All demo data is temporary and is removed when this process stops.',
        },
        null,
        2
      )
    )
  );
})().catch(async (err) => {
  console.error(err);
  if (repl) await repl.stop();
  process.exitCode = 1;
});
async function stop() {
  if (server) await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  if (repl) await repl.stop();
  process.exit(0);
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
