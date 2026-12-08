require('../config/env');
const mongoose = require('mongoose');
const Company = require('../models/Company');
const { provision } = require('../services/provisioning');
(async () => {
  if (!process.argv.includes('--demo'))
    throw new Error(
      'Seeding is explicit: npm run db:seed -- --demo. Set DEMO_COMPANY_EMAIL and DEMO_COMPANY_PASSWORD first.'
    );
  const email = process.env.DEMO_COMPANY_EMAIL,
    password = process.env.DEMO_COMPANY_PASSWORD;
  if (!email || !password || password.length < 8)
    throw new Error('Provide a demo company email and a password of at least 8 characters.');
  await require('../config/db')();
  if (await Company.exists({ email: email.toLowerCase() })) {
    console.log('Demo company already exists. No inventory was changed.');
    return;
  }
  await mongoose.connection.transaction(async (session) => {
    const [company] = await Company.create(
      [
        {
          name: 'Demo Logistics',
          contact: 'Demo owner',
          email,
          password,
          status: 'approved',
          requestedWarehouses: 1,
        },
      ],
      { session }
    );
    await provision(company, { city: 'Demo city', slots: 32 }, session);
    await company.save({ session });
    console.log(
      'Created empty demo warehouse ' +
        company.warehouses[0].id +
        '. Its passcode is visible in the company ledger.'
    );
  });
})()
  .catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
