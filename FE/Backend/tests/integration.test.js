const { before, after, test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('crypto');
process.env.JWT_SECRET = 'integration-test-only-' + randomUUID() + randomUUID();
process.env.PLATFORM_ADMIN_EMAIL = 'admin@test.invalid';
process.env.PLATFORM_ADMIN_PASSWORD = 'test-admin-password-123';
process.env.NODE_ENV = 'test';
process.env.EMAIL_RELAY_URL = '';
process.env.EMAIL_RELAY_SECRET = '';
process.env.GOOGLE_CLIENT_ID = '';
process.env.SMTP_USER = '';
process.env.SMTP_PASS = '';
process.env.MONGOMS_DOWNLOAD_DIR = require('path').resolve(
  __dirname,
  '../../.cache/mongodb-binaries'
);
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const app = require('../server');
const Company = require('../models/Company');
const Slot = require('../models/Slot');
const State = require('../models/WarehouseState');
const Movement = require('../models/Movement');
const WarehouseRequest = require('../models/WarehouseRequest');
let repl;
const admin = () =>
  jwt.sign(
    { role: 'platform-admin', email: process.env.PLATFORM_ADMIN_EMAIL },
    process.env.JWT_SECRET
  );
const token = (company, role = 'supervisor') =>
  jwt.sign({ id: company._id.toString(), email: company.email, role }, process.env.JWT_SECRET);
const grant = (company, id) =>
  jwt.sign(
    { purpose: 'warehouse-access', userId: company._id.toString(), warehouseId: id },
    process.env.JWT_SECRET
  );
const headers = (company, id, role = 'supervisor') => ({
  Authorization: 'Bearer ' + token(company, role),
  'X-Warehouse-Access': grant(company, id),
  'Idempotency-Key': randomUUID(),
});
const item = (qty = 1) => ({
  sku: 'SKU-TEST',
  name: 'Test item',
  l: 10,
  w: 10,
  h: 10,
  weight: 1,
  qty,
  velocity: 'medium',
  fragile: false,
});
async function fixture({ capacity = 100, second = false } = {}) {
  const id = 'WH-' + randomUUID().replaceAll('-', '').toUpperCase();
  const company = await Company.create({
    name: 'Fixture ' + randomUUID(),
    contact: 'Test owner',
    email: randomUUID() + '@test.invalid',
    password: 'Password123!',
    status: 'approved',
    warehouses: [
      { id, name: 'Test hub', city: 'Test city', passcode: '654321', slots: second ? 2 : 1 },
    ],
  });
  const slots = [
    {
      warehouseId: id,
      slotId: 'A-01-1',
      rackId: 'A',
      rackName: 'Rack A',
      bay: 1,
      level: 1,
      distanceFromDock: 1,
      maxVolume: capacity,
      maxWeight: 100,
      units: [],
    },
  ];
  if (second)
    slots.push({
      ...slots[0],
      slotId: 'B-01-1',
      rackId: 'B',
      rackName: 'Rack B',
      distanceFromDock: 2,
    });
  await Slot.insertMany(slots);
  await State.create({ warehouseId: id, pending: [], log: [], revision: 0 });
  return { id, company };
}
before(
  async () => {
    repl = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: 'wiredTiger' },
      binary: { version: '8.2.1' },
    });
    await mongoose.connect(repl.getUri('optivault_ce3_tests'));
    await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  },
  { timeout: 180000 }
);
after(async () => {
  await mongoose.disconnect();
  if (repl) await repl.stop();
});
test('administration and stock endpoints reject anonymous requests', async () => {
  await request(app).get('/api/admin/companies').expect(401);
  await request(app).post('/api/warehouse/reset').send({ warehouseId: 'WH-UNKNOWN' }).expect(401);
  await request(app).get('/api/requests').expect(401);
});
test('approval provisions unique warehouses without overwriting another company', async () => {
  const companies = [];
  for (const name of ['Star Logistics', 'State Freight']) {
    const company = await Company.create({
      name,
      contact: 'Owner',
      email: randomUUID() + '@test.invalid',
      password: 'Password123!',
      requestedWarehouses: 1,
    });
    await request(app)
      .post('/api/admin/companies/decide')
      .set('Authorization', 'Bearer ' + admin())
      .send({ email: company.email, decision: 'approved' })
      .expect(200);
    companies.push(await Company.findById(company._id));
  }
  assert.notEqual(companies[0].warehouses[0].id, companies[1].warehouses[0].id);
  for (const c of companies)
    assert.equal(await Slot.countDocuments({ warehouseId: c.warehouses[0].id }), 32);
});
test('role, ownership, status and server-side warehouse unlock are enforced', async () => {
  const a = await fixture(),
    b = await fixture();
  await request(app)
    .get('/api/warehouse/' + b.id)
    .set(headers(a.company, b.id))
    .expect(403);
  await request(app)
    .post('/api/warehouse/allocate')
    .set(headers(a.company, a.id, 'company-admin'))
    .send({ warehouseId: a.id, item: item() })
    .expect(403);
  await request(app)
    .get('/api/warehouse/' + a.id)
    .set('Authorization', 'Bearer ' + token(a.company))
    .expect(403);
  await request(app)
    .post('/api/warehouse/unlock')
    .set('Authorization', 'Bearer ' + token(a.company))
    .send({ warehouseId: a.id, passcode: 'wrong' })
    .expect(403);
  const unlock = await request(app)
    .post('/api/warehouse/unlock')
    .set('Authorization', 'Bearer ' + token(a.company))
    .send({ warehouseId: a.id, passcode: '654321' })
    .expect(200);
  assert.ok(unlock.body.accessToken);
  const list = await request(app)
    .get('/api/warehouse/company/' + encodeURIComponent(a.company.name))
    .set('Authorization', 'Bearer ' + token(a.company))
    .expect(200);
  assert.equal(list.body.warehouses[0].passcode, undefined);
  await Company.updateOne({ _id: a.company._id }, { $set: { status: 'rejected' } });
  await request(app)
    .get('/api/auth/me')
    .set('Authorization', 'Bearer ' + token(a.company))
    .expect(403);
});
test('stock-in writes exactly once and retries are idempotent', async () => {
  const { id, company } = await fixture(),
    h = headers(company, id),
    body = { warehouseId: id, item: item(2) };
  await request(app)
    .post('/api/warehouse/allocate')
    .set(h)
    .send(body)
    .expect((res) => {
      if (res.status !== 200) throw new Error(JSON.stringify(res.body));
    });
  await request(app).post('/api/warehouse/allocate').set(h).send(body).expect(200);
  assert.equal((await Slot.findOne({ warehouseId: id })).units.length, 2);
  assert.equal(await Movement.countDocuments({ warehouseId: id }), 1);
  await request(app)
    .post('/api/warehouse/allocate')
    .set(h)
    .send({ ...body, item: item(3) })
    .expect(409);
});
test('concurrent allocations preserve every accepted unit', async () => {
  const { id, company } = await fixture();
  await Promise.all(
    [2, 3, 4].map((qty) =>
      request(app)
        .post('/api/warehouse/allocate')
        .set(headers(company, id))
        .send({ warehouseId: id, item: item(qty) })
        .expect(200)
    )
  );
  assert.equal((await Slot.findOne({ warehouseId: id })).units.length, 9);
});
test('waiting stock survives reload and is reallocated atomically after removal', async () => {
  const { id, company } = await fixture({ capacity: 1 });
  await request(app)
    .post('/api/warehouse/allocate')
    .set(headers(company, id))
    .send({ warehouseId: id, item: item(2) })
    .expect(200);
  const read = await request(app)
    .get('/api/warehouse/' + id)
    .set(headers(company, id))
    .expect(200);
  assert.equal(read.body.warehouse.pending.length, 1);
  assert.equal(read.body.warehouse.racks[0].slots[0].units.length, 1);
  await request(app)
    .post('/api/warehouse/remove')
    .set(headers(company, id))
    .send({ warehouseId: id, slotId: 'A-01-1', sku: 'SKU-TEST', quantity: 1 })
    .expect(200);
  assert.equal((await State.findOne({ warehouseId: id })).pending.length, 0);
  assert.equal((await Slot.findOne({ warehouseId: id })).units.length, 1);
  assert.equal(await Movement.countDocuments({ warehouseId: id }), 2);
});
test('invalid removals never change stock', async () => {
  const { id, company } = await fixture();
  await request(app)
    .post('/api/warehouse/allocate')
    .set(headers(company, id))
    .send({ warehouseId: id, item: item(5) })
    .expect(200);
  for (const quantity of [-1, 0, 1.5, 'bad', 6])
    await request(app)
      .post('/api/warehouse/remove')
      .set(headers(company, id))
      .send({ warehouseId: id, slotId: 'A-01-1', sku: 'SKU-TEST', quantity })
      .expect(400);
  assert.equal((await Slot.findOne({ warehouseId: id })).units.length, 5);
});
test('failed transfer rolls back; successful transfer preserves unit identity', async () => {
  const { id, company } = await fixture({ second: true });
  await request(app)
    .post('/api/warehouse/allocate')
    .set(headers(company, id))
    .send({ warehouseId: id, item: item(2) })
    .expect(200);
  await Slot.updateOne({ warehouseId: id, slotId: 'B-01-1' }, { $set: { maxWeight: 1 } });
  const body = {
    warehouseId: id,
    fromSlotId: 'A-01-1',
    toSlotId: 'B-01-1',
    sku: 'SKU-TEST',
    quantity: 2,
  };
  await request(app)
    .post('/api/warehouse/transfer')
    .set(headers(company, id))
    .send(body)
    .expect(400);
  assert.equal((await Slot.findOne({ warehouseId: id, slotId: 'A-01-1' })).units.length, 2);
  assert.equal((await Slot.findOne({ warehouseId: id, slotId: 'B-01-1' })).units.length, 0);
  await Slot.updateOne({ warehouseId: id, slotId: 'B-01-1' }, { $set: { maxWeight: 100 } });
  await request(app)
    .post('/api/warehouse/transfer')
    .set(headers(company, id))
    .send(body)
    .expect(200);
  assert.equal((await Slot.findOne({ warehouseId: id, slotId: 'A-01-1' })).units.length, 0);
  assert.equal((await Slot.findOne({ warehouseId: id, slotId: 'B-01-1' })).units.length, 2);
});
test('GET never provisions unknown warehouses and legacy sync is unavailable', async () => {
  const { id, company } = await fixture(),
    before = await Slot.countDocuments();
  await request(app).get('/api/warehouse/WH-UNKNOWN').set(headers(company, id)).expect(404);
  await request(app)
    .post('/api/warehouse/sync')
    .set(headers(company, id))
    .send({ warehouseId: id, racks: [] })
    .expect(404);
  assert.equal(await Slot.countDocuments(), before);
});
test('legacy ambiguous ownership fails closed', async () => {
  const { id, company } = await fixture();
  await Company.create({
    name: 'Duplicate legacy owner',
    contact: 'Owner',
    email: randomUUID() + '@test.invalid',
    password: 'Password123!',
    status: 'approved',
    warehouses: [{ id, name: 'Legacy', city: 'Test', passcode: '123456', slots: 1 }],
  });
  await request(app)
    .get('/api/warehouse/' + id)
    .set(headers(company, id))
    .expect(409);
});
test('warehouse review notes persist for the company and validate before a decision', async () => {
  const { id, company } = await fixture();
  const submission = await request(app)
    .post('/api/requests')
    .set(headers(company, id, 'company-admin'))
    .send({
      type: 'open',
      city: 'Jaipur',
      address: '12 Test Road',
      contact: 'Site owner',
      proposedSlots: 16,
    })
    .expect(200);
  const path = '/api/requests/' + submission.body.request._id + '/decide';
  const adminHeaders = { Authorization: 'Bearer ' + admin() };
  await request(app)
    .post(path)
    .set(headers(company, id, 'company-admin'))
    .send({ decision: 'rejected', reason: 'Unauthorized review' })
    .expect(403);
  await request(app)
    .post(path)
    .set(adminHeaders)
    .send({ decision: 'rejected', reason: 'x'.repeat(1001) })
    .expect(400);
  await request(app)
    .post(path)
    .set(adminHeaders)
    .send({ decision: 'rejected', reason: { bad: true } })
    .expect(400);
  assert.equal((await WarehouseRequest.findById(submission.body.request._id)).status, 'pending');
  await request(app)
    .post(path)
    .set(adminHeaders)
    .send({ decision: 'rejected', reason: '  Please clarify the site address.  ' })
    .expect(200);
  const history = await request(app)
    .get('/api/requests')
    .set(headers(company, id, 'company-admin'))
    .expect(200);
  const saved = history.body.requests.find((entry) => entry._id === submission.body.request._id);
  assert.equal(saved.decisionNote, 'Please clarify the site address.');
  assert.equal(saved.status, 'rejected');
  const other = await fixture();
  const unrelated = await request(app)
    .get('/api/requests')
    .set(headers(other.company, other.id, 'company-admin'))
    .expect(200);
  assert.equal(
    unrelated.body.requests.some((entry) => entry._id === saved._id),
    false
  );
});

test('warehouse summaries identify owners when companies have the same display name', async () => {
  const first = await fixture(),
    second = await fixture();
  await Company.updateMany(
    { _id: { $in: [first.company._id, second.company._id] } },
    { $set: { name: 'Same company display name' } }
  );
  const response = await request(app)
    .get('/api/admin/warehouses')
    .set('Authorization', 'Bearer ' + admin())
    .expect(200);
  assert.equal(
    response.body.warehouses.find((site) => site.id === first.id).companyId,
    first.company._id.toString()
  );
  assert.equal(
    response.body.warehouses.find((site) => site.id === second.id).companyId,
    second.company._id.toString()
  );
});

test('warehouse requests persist, provision exact capacity and safely decommission', async () => {
  const { id, company } = await fixture(),
    companyHeaders = headers(company, id, 'company-admin'),
    adminHeaders = { Authorization: 'Bearer ' + admin() };
  const submission = await request(app)
    .post('/api/requests')
    .set(companyHeaders)
    .send({
      type: 'open',
      city: 'New city',
      address: 'Industrial road',
      contact: 'Site lead',
      proposedSlots: 24,
    })
    .expect(200);
  assert.equal(await WarehouseRequest.countDocuments({ _id: submission.body.request._id }), 1);
  await request(app)
    .post('/api/requests/' + submission.body.request._id + '/decide')
    .set(adminHeaders)
    .send({ decision: 'approved' })
    .expect(200);
  const decided = await WarehouseRequest.findById(submission.body.request._id);
  assert.equal(await Slot.countDocuments({ warehouseId: decided.warehouseId }), 24);
  const removal = await request(app)
    .post('/api/requests')
    .set(companyHeaders)
    .send({ type: 'delete', warehouseId: id })
    .expect(200);
  await request(app)
    .post('/api/warehouse/allocate')
    .set(headers(company, id))
    .send({ warehouseId: id, item: item() })
    .expect(200);
  const url = '/api/requests/' + removal.body.request._id + '/decide';
  await request(app).post(url).set(adminHeaders).send({ decision: 'approved' }).expect(409);
  await request(app)
    .post('/api/warehouse/reset')
    .set(headers(company, id))
    .send({ warehouseId: id, confirm: id })
    .expect(200);
  await request(app).post(url).set(adminHeaders).send({ decision: 'approved' }).expect(200);
  assert.equal(await Slot.countDocuments({ warehouseId: id }), 0);
  assert.equal(await Movement.countDocuments({ warehouseId: id }), 2);
});
test('unlisted origins receive no CORS grant and backend source is not served', async () => {
  const response = await request(app)
    .get('/api')
    .set('Origin', 'https://untrusted.example')
    .expect(200);
  assert.equal(response.headers['access-control-allow-origin'], undefined);
  const source = await request(app).get('/controllers/authController.js');
  assert.ok(!source.text.includes('generateToken'));
});
test('health reports a database outage with HTTP 503', async () => {
  await mongoose.disconnect();
  await request(app).get('/api/health').expect(503);
  await mongoose.connect(repl.getUri('optivault_ce3_tests'));
});

test('registration validates counts and blocks pending logins before approval', async () => {
  const email = randomUUID() + '@test.invalid';
  const body = {
    companyName: 'Registered company',
    contactName: 'Owner',
    workEmail: email,
    warehouseCount: 1,
    password: 'Password123!',
  };
  for (const warehouseCount of [0, 11, 1.5])
    await request(app)
      .post('/api/auth/register')
      .send({ ...body, warehouseCount })
      .expect(400);
  await request(app).post('/api/auth/register').send(body).expect(201);
  await request(app)
    .post('/api/auth/login')
    .send({ email, password: body.password, role: 'supervisor' })
    .expect(403);
  await request(app)
    .post('/api/admin/companies/decide')
    .set('Authorization', 'Bearer ' + admin())
    .send({ email, decision: 'approved' })
    .expect(200);
  const signedIn = await request(app)
    .post('/api/auth/login')
    .send({ email, password: body.password, role: 'supervisor' })
    .expect(200);
  assert.ok(signedIn.body.token);
  assert.equal(signedIn.body.user.warehouses[0].passcode, undefined);
  await request(app)
    .post('/api/auth/login')
    .send({ email, password: body.password, role: 'unrecognized' })
    .expect(400);
});
test('Google authentication fails closed without a configured audience', async () => {
  await request(app)
    .post('/api/auth/google')
    .send({ credential: 'fake-token', role: 'company-admin' })
    .expect(503);
});
