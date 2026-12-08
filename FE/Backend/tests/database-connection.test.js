const { test, beforeEach, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

const modulePath = require.resolve('../config/db');
let state, command, originalDB, originalState;

beforeEach(() => {
  process.env.MONGODB_URI = 'mongodb://database.test.invalid/fixture';
  process.env.VERCEL = '1';
  delete require.cache[modulePath];
  state = 0;
  originalDB = mongoose.connection.db;
  originalState = Object.getOwnPropertyDescriptor(mongoose.connection, 'readyState');
  Object.defineProperty(mongoose.connection, 'readyState', {
    configurable: true,
    get: () => state,
  });
  command = mock.fn(async () => ({ setName: 'test-replica' }));
  mongoose.connection.db = { admin: () => ({ command }) };
  mock.method(mongoose, 'disconnect', async () => {
    state = 0;
  });
});
afterEach(() => {
  mock.restoreAll();
  mongoose.connection.db = originalDB;
  if (originalState) Object.defineProperty(mongoose.connection, 'readyState', originalState);
  else delete mongoose.connection.readyState;
  delete require.cache[modulePath];
});

test('concurrent requests share one connection attempt and warm requests reuse the pool', async () => {
  let release;
  const waiting = new Promise((resolve) => {
    release = resolve;
  });
  const connect = mock.method(mongoose, 'connect', async (uri, options) => {
    assert.equal(uri, process.env.MONGODB_URI);
    assert.equal(options.maxPoolSize, 5);
    state = 2;
    await waiting;
    state = 1;
    return mongoose;
  });
  const connectDB = require('../config/db');
  const first = connectDB(),
    second = connectDB();
  assert.equal(first, second);
  release();
  await Promise.all([first, second]);
  await connectDB();
  assert.equal(connect.mock.callCount(), 1);
  assert.equal(command.mock.callCount(), 1);
});

test('a failed first connection can recover on the next request', async () => {
  let attempts = 0;
  mock.method(mongoose, 'connect', async () => {
    if (++attempts === 1) throw new Error('Temporary database failure');
    state = 1;
    return mongoose;
  });
  const connectDB = require('../config/db');
  await assert.rejects(connectDB(), /Temporary database failure/);
  await connectDB();
  assert.equal(attempts, 2);
});

test('a disconnected warm instance reconnects and rechecks transaction support', async () => {
  const connect = mock.method(mongoose, 'connect', async () => {
    state = 1;
    return mongoose;
  });
  const connectDB = require('../config/db');
  await connectDB();
  state = 0;
  await connectDB();
  assert.equal(connect.mock.callCount(), 2);
  assert.equal(command.mock.callCount(), 2);
});

test('a standalone database is rejected without building or altering model indexes', async () => {
  command.mock.mockImplementation(async () => ({}));
  mock.method(mongoose, 'connect', async () => {
    state = 1;
    return mongoose;
  });
  await assert.rejects(require('../config/db')(), /Atlas or a replica set/);
  assert.equal(mongoose.disconnect.mock.callCount(), 1);
});

test('Vercel requires an explicit URI rather than attempting a localhost database', async () => {
  process.env.MONGODB_URI = '';
  const connect = mock.method(mongoose, 'connect', async () => {
    throw new Error('Must not connect');
  });
  await assert.rejects(require('../config/db')(), /Set MONGODB_URI/);
  assert.equal(connect.mock.callCount(), 0);
});
