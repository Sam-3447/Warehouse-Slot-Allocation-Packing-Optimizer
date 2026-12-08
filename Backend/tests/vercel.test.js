const { test, before, after, mock } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const path = require('node:path');

// This test process cannot use the original database or send real account emails.
process.env.NODE_ENV = 'test';
process.env.VERCEL = '1';
process.env.JWT_SECRET = 'vercel-test-only-' + randomUUID() + randomUUID();
process.env.MONGODB_URI = '';
process.env.PLATFORM_ADMIN_EMAIL = 'vercel-admin@test.invalid';
process.env.PLATFORM_ADMIN_PASSWORD = 'Vercel-test-admin-2026!';
process.env.SMTP_USER = '';
process.env.SMTP_PASS = '';
process.env.EMAIL_RELAY_URL = '';
process.env.EMAIL_RELAY_SECRET = '';
process.env.GOOGLE_CLIENT_ID = '';
process.env.MONGOMS_DOWNLOAD_DIR = path.resolve(__dirname, '../../.cache/mongodb-binaries');

const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const handler = require('../../api');
const Company = require('../models/Company');
const Slot = require('../models/Slot');
const State = require('../models/WarehouseState');
let repl, connect;

before(
  async () => {
    repl = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: 'wiredTiger' },
      binary: { version: '8.2.1' },
    });
    process.env.MONGODB_URI = repl.getUri('optivault_vercel_tests');
    const original = mongoose.connect.bind(mongoose);
    connect = mock.method(mongoose, 'connect', (...args) => original(...args));
  },
  { timeout: 120000 }
);
after(async () => {
  mock.restoreAll();
  await mongoose.disconnect();
  if (repl) await repl.stop();
});

test('cold and warm API requests initialize once and report actual database health', async () => {
  const responses = await Promise.all([
    request(handler).get('/api/health?check=cold'),
    request(handler).get('/api/health?check=concurrent'),
  ]);
  for (const response of responses) {
    assert.equal(response.status, 200);
    assert.equal(response.body.database, 'connected');
    assert.equal(response.headers['cache-control'], 'private, no-store');
  }
  assert.equal((await request(handler).get('/api/health')).status, 200);
  assert.equal(connect.mock.callCount(), 1);
});

test('the Vercel entry preserves authentication routes and POST request bodies', async () => {
  const response = await request(handler).post('/api/auth/login').send({
    email: process.env.PLATFORM_ADMIN_EMAIL,
    password: process.env.PLATFORM_ADMIN_PASSWORD,
    role: 'platform-admin',
  });
  assert.equal(response.status, 200);
  assert.equal(response.body.user.role, 'platform-admin');
  assert.ok(response.body.token);
});

test('unknown API routes return JSON 404 rather than the React page', async () => {
  const response = await request(handler).get('/api/not-a-route?sku=TEST');
  assert.equal(response.status, 404);
  assert.match(response.headers['content-type'], /application\/json/);
  assert.equal(response.body.success, false);
});

test('stock transactions and duplicate-request protection work through the deployment entry', async () => {
  const warehouseId = 'WH-' + randomUUID().replaceAll('-', '').toUpperCase();
  const company = await Company.create({
    name: 'Vercel stock fixture',
    contact: 'Test owner',
    email: randomUUID() + '@test.invalid',
    password: 'Test-company-password-2026!',
    status: 'approved',
    warehouses: [
      { id: warehouseId, name: 'Test warehouse', city: 'Test city', slots: 1, passcode: '654321' },
    ],
  });
  await Slot.create({
    warehouseId,
    rackId: 'A',
    rackName: 'Rack A',
    zone: 'Fast-pick',
    distanceFromDock: 1,
    slotId: 'A-01-1',
    bay: 1,
    level: 1,
    maxVolume: 100,
    maxWeight: 100,
    units: [],
  });
  await State.create({ warehouseId, pending: [], log: [], revision: 0 });
  const token = jwt.sign(
    { id: company._id.toString(), email: company.email, role: 'supervisor' },
    process.env.JWT_SECRET
  );
  const unlocked = await request(handler)
    .post('/api/warehouse/unlock')
    .set('Authorization', 'Bearer ' + token)
    .send({ warehouseId, passcode: '654321' });
  assert.equal(unlocked.status, 200);
  const grant = unlocked.body.accessToken;
  assert.ok(grant);
  const key = randomUUID();
  const body = {
    warehouseId,
    item: {
      sku: 'VERCEL-SKU',
      name: 'Test carton',
      l: 10,
      w: 10,
      h: 10,
      weight: 1,
      qty: 1,
      velocity: 'medium',
      fragile: false,
    },
  };
  for (let i = 0; i < 2; i++) {
    const response = await request(handler)
      .post('/api/warehouse/allocate')
      .set('Authorization', 'Bearer ' + token)
      .set('X-Warehouse-Access', grant)
      .set('Idempotency-Key', key)
      .send(body);
    assert.equal(response.status, 200);
  }
  const slot = await Slot.findOne({ warehouseId });
  assert.equal(slot.units.length, 1);
});

test('configuration failures return a safe retryable response instead of leaking startup details', async () => {
  const secret = process.env.JWT_SECRET;
  const logger = mock.method(console, 'error', () => {});
  try {
    process.env.JWT_SECRET = 'too-short';
    const response = await request(handler).get('/api/health');
    assert.equal(response.status, 503);
    assert.equal(response.body.success, false);
    assert.match(response.body.message, /temporarily unavailable/);
    assert.equal(JSON.stringify(response.body).includes('too-short'), false);
    assert.equal(logger.mock.callCount(), 1);
  } finally {
    process.env.JWT_SECRET = secret;
    logger.mock.restore();
  }
  assert.equal((await request(handler).get('/api/health')).status, 200);
});
