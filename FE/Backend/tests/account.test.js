const { before, after, beforeEach, test, mock } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID, createHash } = require('crypto');
const jwt = require('jsonwebtoken');
process.env.JWT_SECRET = 'account-test-only-' + randomUUID() + randomUUID();
process.env.PLATFORM_ADMIN_EMAIL = 'account-admin@test.invalid';
process.env.PLATFORM_ADMIN_PASSWORD = 'Account-admin-password-2026!';
process.env.NODE_ENV = 'test';
process.env.EMAIL_RELAY_URL = '';
process.env.EMAIL_RELAY_SECRET = '';
process.env.SMTP_USER = '';
process.env.SMTP_PASS = '';
process.env.GOOGLE_CLIENT_ID = '';
process.env.PUBLIC_APP_URL = 'http://localhost:5011';
process.env.MONGOMS_DOWNLOAD_DIR = require('path').resolve(
  __dirname,
  '../../.cache/mongodb-binaries'
);
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const request = require('supertest');
const app = require('../server');
const Company = require('../models/Company');
const accounts = require('../services/accountAccess');
const email = require('../utils/emailService');
let repl, outbox, configured, delivered;
const password = 'Original-company-password-2026!';
const digest = (value) => createHash('sha256').update(value).digest('hex');
const fixture = (extra = {}) =>
  Company.create({
    name: 'Account fixture ' + randomUUID(),
    contact: 'Owner',
    email: randomUUID() + '@test.invalid',
    password,
    status: 'approved',
    warehouses: [],
    ...extra,
  });
const login = (company, body = {}) =>
  request(app)
    .post('/api/auth/login')
    .send({ email: company.email, password, role: 'company-admin', ...body });
const status = (token) =>
  request(app)
    .get('/api/auth/application-status')
    .set('Authorization', 'Bearer ' + token);

before(
  async () => {
    repl = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: 'wiredTiger' },
      binary: { version: '8.2.1' },
    });
    await mongoose.connect(repl.getUri('optivault_account_tests'));
    await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
    mock.method(email, 'isMailConfigured', () => configured);
    mock.method(email, 'sendAccountLink', async (message) => {
      outbox.push(message);
      return { success: delivered };
    });
    mock.method(email, 'sendPasswordChanged', async (message) => {
      outbox.push({ ...message, purpose: 'password-changed' });
      return { success: true };
    });
  },
  { timeout: 180000 }
);
beforeEach(() => {
  outbox = [];
  configured = true;
  delivered = true;
});
after(async () => {
  mock.restoreAll();
  await mongoose.disconnect();
  if (repl) await repl.stop();
});

test('unknown accounts and incorrect passwords have the same sign-in response', async () => {
  const company = await fixture();
  const unknown = await request(app)
    .post('/api/auth/login')
    .send({ email: 'missing@test.invalid', password, role: 'company-admin' })
    .expect(401);
  const wrong = await login(company, { password: 'Incorrect-password!' }).expect(401);
  assert.deepEqual(unknown.body, wrong.body);
});

test('Google-only accounts cannot authenticate through the password timing fallback', async () => {
  const company = await fixture({ googleId: 'test-google-' + randomUUID(), password: undefined });
  await login(company, { password: 'unused-account-timing-check' }).expect(401);
});

test('registration issues a restricted status session and verification token without workspace access', async () => {
  const result = await request(app)
    .post('/api/auth/register')
    .send({
      companyName: 'New account',
      contactName: 'Owner',
      workEmail: randomUUID() + '@test.invalid',
      warehouseCount: 1,
      password,
    })
    .expect(201);
  assert.ok(result.body.applicationToken);
  assert.equal(result.body.verificationSent, true);
  const view = await status(result.body.applicationToken).expect(200);
  assert.equal(view.body.application.status, 'pending');
  assert.equal(view.body.application.emailVerificationRequired, true);
  assert.equal(view.body.application.readyToSignIn, false);
  assert.match(view.headers['cache-control'], /no-store/);
  await request(app)
    .get('/api/auth/me')
    .set('Authorization', 'Bearer ' + result.body.applicationToken)
    .expect(401);
  await request(app)
    .get('/api/requests')
    .set('Authorization', 'Bearer ' + result.body.applicationToken)
    .expect(401);
  assert.equal(result.body.token, undefined);
  assert.equal(outbox[0].purpose, 'verify-email');
  assert.equal(view.body.application.verificationTokenHash, undefined);
});

test('email verification is single-use and separate from company approval', async () => {
  const company = await fixture({ status: 'pending', emailVerificationRequired: true });
  await accounts.sendVerification(company);
  const raw = outbox[0].token;
  const saved = await Company.findById(company._id).select('+verificationTokenHash');
  assert.notEqual(saved.verificationTokenHash, raw);
  assert.equal(saved.verificationTokenHash, digest(raw));
  const verified = await request(app)
    .post('/api/auth/verify-email')
    .send({ token: raw })
    .expect(200);
  await request(app).post('/api/auth/verify-email').send({ token: raw }).expect(400);
  const view = await status(verified.body.applicationToken).expect(200);
  assert.equal(view.body.application.emailVerified, true);
  assert.equal(view.body.application.status, 'pending');
  await login(company).expect(403);
  await Company.updateOne({ _id: company._id }, { $set: { status: 'approved' } });
  await login(company).expect(200);
});

test('password reset is atomic, hashes the token, and invalidates old sessions and warehouse grants', async () => {
  const warehouseId = 'WH-' + randomUUID().replaceAll('-', '').toUpperCase();
  const company = await fixture({
    warehouses: [{ id: warehouseId, passcode: '654321', name: 'Test warehouse' }],
  });
  const old = await login(company, { role: 'supervisor' }).expect(200);
  const application = await accounts.applicationToken(company);
  const grant = await request(app)
    .post('/api/warehouse/unlock')
    .set('Authorization', 'Bearer ' + old.body.token)
    .send({ warehouseId, passcode: '654321' })
    .expect(200);
  const generic = await request(app)
    .post('/api/auth/forgot-password')
    .send({ email: company.email })
    .expect(200);
  const raw = outbox.find((message) => message.purpose === 'reset-password').token;
  assert.equal(generic.body.token, undefined);
  const saved = await Company.findById(company._id).select('+passwordResetTokenHash');
  assert.equal(saved.passwordResetTokenHash, digest(raw));
  await request(app).post('/api/auth/forgot-password').send({ email: company.email }).expect(200);
  assert.equal(outbox.filter((message) => message.purpose === 'reset-password').length, 1);
  const next = 'Updated-company-password-2026!';
  const results = await Promise.all(
    [1, 2].map(() =>
      request(app)
        .post('/api/auth/reset-password')
        .send({ token: raw, password: next, confirmPassword: next })
    )
  );
  assert.deepEqual(results.map((result) => result.status).sort(), [200, 400]);
  await request(app)
    .get('/api/auth/me')
    .set('Authorization', 'Bearer ' + old.body.token)
    .expect(401);
  await status(application).expect(401);
  await login(company).expect(401);
  const fresh = await login(company, { password: next, role: 'supervisor' }).expect(200);
  await request(app)
    .post('/api/warehouse/allocate')
    .set('Authorization', 'Bearer ' + fresh.body.token)
    .set('X-Warehouse-Access', grant.body.accessToken)
    .send({ warehouseId, item: {} })
    .expect(403);
  assert.equal((await Company.findById(company._id)).passwordResetTokenHash, undefined);
});

test('expired reset links and mismatched confirmation leave the password unchanged', async () => {
  const company = await fixture();
  await request(app).post('/api/auth/forgot-password').send({ email: company.email }).expect(200);
  const token = outbox[0].token;
  await request(app)
    .post('/api/auth/reset-password')
    .send({ token, password: 'New-password-2026!', confirmPassword: 'Different-password!' })
    .expect(400);
  await Company.updateOne(
    { _id: company._id },
    { $set: { passwordResetExpiresAt: new Date(Date.now() - 1000) } }
  );
  await request(app)
    .post('/api/auth/reset-password')
    .send({ token, password: 'New-password-2026!', confirmPassword: 'New-password-2026!' })
    .expect(400);
  assert.equal(await (await Company.findById(company._id)).comparePassword(password), true);
});

test('recovery responses do not reveal whether a company is registered', async () => {
  const company = await fixture();
  const known = await request(app)
    .post('/api/auth/forgot-password')
    .send({ email: company.email })
    .expect(200);
  const unknown = await request(app)
    .post('/api/auth/forgot-password')
    .send({ email: 'unknown-company@test.invalid' })
    .expect(200);
  assert.deepEqual(known.body, unknown.body);
  assert.equal(outbox.length, 1);
});

async function vercelRequest(work) {
  const symbol = Symbol.for('@vercel/request-context');
  const previous = globalThis[symbol];
  const pending = [];
  globalThis[symbol] = { get: () => ({ waitUntil: (task) => pending.push(task) }) };
  try {
    await work(pending);
  } finally {
    if (previous === undefined) delete globalThis[symbol];
    else globalThis[symbol] = previous;
  }
}

test('Vercel retains delayed reset delivery after the generic response', async () => {
  const company = await fixture();
  const original = email.sendAccountLink;
  let finish,
    deliveredAfterResponse = false;
  email.sendAccountLink = (message) => {
    outbox.push(message);
    return new Promise((resolve) => {
      finish = (result) => {
        deliveredAfterResponse = true;
        resolve(result);
      };
    });
  };
  await vercelRequest(async (pending) => {
    try {
      const known = await request(app)
        .post('/api/auth/forgot-password')
        .send({ email: company.email })
        .timeout({ deadline: 5000 })
        .expect(200);
      assert.equal(deliveredAfterResponse, false);
      assert.equal(pending.length, 1);
      const unknown = await request(app)
        .post('/api/auth/forgot-password')
        .send({ email: 'absent-vercel-account@test.invalid' })
        .expect(200);
      assert.deepEqual(known.body, unknown.body);
      finish({ success: true });
      await Promise.all(pending);
      const saved = await Company.findById(company._id).select('+passwordResetTokenHash');
      assert.equal(saved.passwordResetTokenHash, digest(outbox[0].token));
    } finally {
      finish?.({ success: true });
      await Promise.all(pending);
      email.sendAccountLink = original;
    }
  });
});

test('Vercel retains failed-delivery cleanup after the reset response', async () => {
  const company = await fixture();
  const original = email.sendAccountLink;
  let finish;
  email.sendAccountLink = () =>
    new Promise((resolve) => {
      finish = resolve;
    });
  await vercelRequest(async (pending) => {
    try {
      await request(app)
        .post('/api/auth/forgot-password')
        .send({ email: company.email })
        .timeout({ deadline: 5000 })
        .expect(200);
      assert.equal(pending.length, 1);
      assert.ok(
        (await Company.findById(company._id).select('+passwordResetTokenHash'))
          .passwordResetTokenHash
      );
      finish({ success: false });
      await Promise.all(pending);
      const saved = await Company.findById(company._id).select(
        '+passwordResetTokenHash +passwordResetSentAt +passwordResetExpiresAt'
      );
      assert.equal(saved.passwordResetTokenHash, undefined);
      assert.equal(saved.passwordResetSentAt, undefined);
      assert.equal(saved.passwordResetExpiresAt, undefined);
      assert.equal(await saved.comparePassword(password), true);
    } finally {
      finish?.({ success: false });
      await Promise.all(pending);
      email.sendAccountLink = original;
    }
  });
});

test('Vercel retains the password-change notification after a successful reset', async () => {
  const company = await fixture();
  const original = email.sendPasswordChanged;
  let finish,
    notified = false;
  await vercelRequest(async (pending) => {
    try {
      await request(app)
        .post('/api/auth/forgot-password')
        .send({ email: company.email })
        .expect(200);
      await Promise.all(pending);
      const token = outbox[0].token;
      email.sendPasswordChanged = () =>
        new Promise((resolve) => {
          finish = () => {
            notified = true;
            resolve({ success: true });
          };
        });
      await request(app)
        .post('/api/auth/reset-password')
        .send({
          token,
          password: 'Vercel-updated-password-2026!',
          confirmPassword: 'Vercel-updated-password-2026!',
        })
        .timeout({ deadline: 5000 })
        .expect(200);
      assert.equal(notified, false);
      assert.equal(pending.length, 2);
      finish();
      await Promise.all(pending);
      assert.equal(notified, true);
    } finally {
      finish?.();
      await Promise.all(pending);
      email.sendPasswordChanged = original;
    }
  });
});

test('missing mail configuration is explicit and does not lock out existing accounts', async () => {
  configured = false;
  const company = await fixture();
  const config = await request(app).get('/api/auth/configuration').expect(200);
  assert.equal(config.body.passwordRecoveryAvailable, false);
  await request(app).post('/api/auth/forgot-password').send({ email: company.email }).expect(503);
  await request(app)
    .post('/api/auth/forgot-password')
    .send({ email: 'unknown@test.invalid' })
    .expect(503);
  await login(company).expect(200);
  const registration = await request(app)
    .post('/api/auth/register')
    .send({
      companyName: 'Mail unavailable',
      contactName: 'Owner',
      workEmail: randomUUID() + '@test.invalid',
      warehouseCount: 1,
      password,
    })
    .expect(201);
  const view = await status(registration.body.applicationToken).expect(200);
  assert.equal(view.body.application.emailVerificationRequired, false);
  assert.equal(registration.body.verificationSent, false);
  assert.equal(outbox.length, 0);
});

test('rejected application details require valid credentials or a scoped status session', async () => {
  const company = await fixture({
    status: 'rejected',
    decisionNote: 'Please clarify your warehouse details.',
  });
  await request(app).get('/api/auth/application-status').expect(401);
  await request(app)
    .post('/api/auth/application-access')
    .send({ email: company.email, password: 'wrong' })
    .expect(401);
  const access = await request(app)
    .post('/api/auth/application-access')
    .send({ email: company.email, password })
    .expect(200);
  const view = await status(access.body.applicationToken).expect(200);
  assert.equal(view.body.application.decisionNote, company.decisionNote);
  assert.equal(view.body.application.status, 'rejected');
  assert.equal(view.body.application.readyToSignIn, false);
});

test('verification resend cooldown and token purposes are enforced', async () => {
  const company = await fixture({ emailVerificationRequired: true });
  const token = await accounts.applicationToken(company);
  await request(app)
    .post('/api/auth/resend-verification')
    .set('Authorization', 'Bearer ' + token)
    .expect(200);
  const raw = outbox[0].token;
  await request(app)
    .post('/api/auth/resend-verification')
    .set('Authorization', 'Bearer ' + token)
    .expect(429);
  await request(app)
    .post('/api/auth/reset-password')
    .send({ token: raw, password: 'New-password-2026!', confirmPassword: 'New-password-2026!' })
    .expect(400);
  await Company.updateOne(
    { _id: company._id },
    { $set: { verificationSentAt: new Date(Date.now() - 61000) } }
  );
  await request(app)
    .post('/api/auth/resend-verification')
    .set('Authorization', 'Bearer ' + token)
    .expect(200);
  await request(app).post('/api/auth/verify-email').send({ token: raw }).expect(400);
  await request(app).post('/api/auth/verify-email').send({ token: outbox[1].token }).expect(200);
});

test('logout revokes one current session and legacy tokens without revoking a different login', async () => {
  const company = await fixture();
  const first = await login(company).expect(200),
    second = await login(company).expect(200);
  await request(app)
    .post('/api/auth/logout')
    .set('Authorization', 'Bearer ' + first.body.token)
    .expect(200);
  await request(app)
    .get('/api/auth/me')
    .set('Authorization', 'Bearer ' + first.body.token)
    .expect(401);
  await request(app)
    .get('/api/auth/me')
    .set('Authorization', 'Bearer ' + second.body.token)
    .expect(200);
  const legacy = jwt.sign(
    { id: company._id.toString(), role: 'company-admin' },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );
  await request(app)
    .get('/api/auth/me')
    .set('Authorization', 'Bearer ' + legacy)
    .expect(200);
  await request(app)
    .post('/api/auth/logout')
    .set('Authorization', 'Bearer ' + legacy)
    .expect(200);
  await request(app)
    .get('/api/auth/me')
    .set('Authorization', 'Bearer ' + legacy)
    .expect(401);
});

test('failed reset email delivery removes the unusable token without changing the password', async () => {
  const company = await fixture();
  delivered = false;
  await request(app).post('/api/auth/forgot-password').send({ email: company.email }).expect(200);
  const saved = await Company.findById(company._id).select('+passwordResetTokenHash');
  assert.equal(saved.passwordResetTokenHash, undefined);
  assert.equal(await saved.comparePassword(password), true);
});

test('remembered sessions have a longer lifetime and private security fields stay out of admin lists', async () => {
  const company = await fixture();
  const ordinary = jwt.decode((await login(company).expect(200)).body.token);
  const remembered = jwt.decode((await login(company, { remember: true }).expect(200)).body.token);
  assert.ok(remembered.exp - remembered.iat > ordinary.exp - ordinary.iat);
  const admin = jwt.sign(
    { role: 'platform-admin', email: process.env.PLATFORM_ADMIN_EMAIL },
    process.env.JWT_SECRET
  );
  const list = await request(app)
    .get('/api/admin/companies')
    .set('Authorization', 'Bearer ' + admin)
    .expect(200);
  const text = JSON.stringify(list.body);
  for (const field of [
    'passwordResetTokenHash',
    'verificationTokenHash',
    'authVersion',
    'password',
  ])
    assert.equal(text.includes('"' + field + '"'), false);
});
