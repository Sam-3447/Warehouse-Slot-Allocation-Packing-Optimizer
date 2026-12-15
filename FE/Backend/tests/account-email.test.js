const { test, beforeEach, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const email = require('../utils/emailService');
beforeEach(() => {
  process.env.PUBLIC_APP_URL = 'https://app.example.test';
  process.env.EMAIL_RELAY_URL = '';
  process.env.EMAIL_RELAY_SECRET = '';
  process.env.SMTP_USER = '';
  process.env.SMTP_PASS = '';
  process.env.SMTP_HOST = '';
  process.env.SMTP_PORT = '';
  process.env.SMTP_SECURE = '';
  process.env.SMTP_SERVICE = '';
});
afterEach(() => mock.restoreAll());

test('account links use only the configured origin and keep secrets in URL fragments', async () => {
  process.env.EMAIL_RELAY_URL = 'https://relay.example.test';
  process.env.EMAIL_RELAY_SECRET = 'test-only-relay-secret';
  let payload;
  mock.method(global, 'fetch', async (url, options) => {
    assert.equal(url, process.env.EMAIL_RELAY_URL);
    payload = JSON.parse(options.body);
    return { ok: true, text: async () => JSON.stringify({ success: true }) };
  });
  const result = await email.sendAccountLink({
    to: 'owner@example.test',
    name: '<script>bad()</script>',
    purpose: 'reset-password',
    token: 'a'.repeat(64),
  });
  assert.equal(result.success, true);
  assert.ok(
    payload.text.includes('https://app.example.test/reset-password#token=' + 'a'.repeat(64))
  );
  assert.equal(payload.html.includes('<script>'), false);
  assert.ok(payload.html.includes('&lt;script&gt;'));
  assert.equal(payload.html.includes('test-only-relay-secret'), false);
});

test('SMTP delivery requires explicit credentials and never substitutes a test mailbox', async () => {
  process.env.SMTP_HOST = 'smtp.example.test';
  process.env.SMTP_USER = 'owner@example.test';
  process.env.SMTP_PASS = 'test-only-password';
  let settings, outgoing;
  const nodemailer = require('nodemailer');
  const diagnostic = mock.method(console, 'warn', () => {});
  mock.method(nodemailer, 'createTransport', (config) => {
    settings = config;
    return {
      sendMail: async (message) => {
        outgoing = message;
        throw Object.assign(new Error('Authentication failed: ' + process.env.SMTP_PASS), {
          code: 'EAUTH',
          responseCode: 535,
          response: 'Provider details containing ' + process.env.SMTP_PASS,
        });
      },
    };
  });
  const fallback = mock.method(nodemailer, 'createTestAccount', async () => {
    throw new Error('No test mailbox should be created');
  });
  const result = await email.sendAccountLink({
    to: 'owner@example.test',
    name: 'Owner',
    purpose: 'verify-email',
    token: 'b'.repeat(64),
  });
  assert.equal(settings.requireTLS, true);
  assert.equal(settings.host, process.env.SMTP_HOST);
  assert.equal(settings.port, 587);
  assert.equal(outgoing.to, 'owner@example.test');
  assert.equal(result.success, false);
  assert.equal(fallback.mock.callCount(), 0);
  assert.equal(result.error.includes('test-only-password'), false);
  assert.deepEqual(diagnostic.mock.calls[0].arguments, [
    '[Account email] Delivery failed.',
    { code: 'EAUTH', responseCode: 535 },
  ]);
  assert.equal(JSON.stringify(diagnostic.mock.calls).includes(process.env.SMTP_PASS), false);
});

test('unconfigured or malformed email settings are unavailable instead of reporting delivery', async () => {
  assert.equal(email.isMailConfigured(), false);
  process.env.EMAIL_RELAY_URL = 'https://relay.example.test';
  process.env.EMAIL_RELAY_SECRET = 'test-only';
  process.env.PUBLIC_APP_URL = 'https://app.example.test/?redirect=elsewhere';
  assert.equal(email.isMailConfigured(), false);
  await assert.rejects(
    email.sendAccountLink({
      to: 'owner@example.test',
      purpose: 'verify-email',
      token: 'c'.repeat(64),
    }),
    /valid public application URL/
  );
});

test('SMTP retries once over implicit TLS port 465 after an ESOCKET failure on port 587', async () => {
  process.env.SMTP_HOST = 'smtp.gmail.com';
  process.env.SMTP_PORT = '587';
  process.env.SMTP_SECURE = 'true';
  process.env.SMTP_USER = 'owner@example.test';
  process.env.SMTP_PASS = 'abcd efgh ijkl mnop';
  const configs = [];
  const nodemailer = require('nodemailer');
  mock.method(nodemailer, 'createTransport', (config) => {
    configs.push(config);
    return {
      sendMail: async () => {
        if (config.port === 587) {
          throw Object.assign(new Error('Socket closed unexpectedly'), { code: 'ESOCKET' });
        }
        return { accepted: ['owner@example.test'] };
      },
    };
  });
  const result = await email.sendAccountLink({
    to: 'owner@example.test',
    name: 'Owner',
    purpose: 'verify-email',
    token: 'd'.repeat(64),
  });
  assert.equal(result.success, true);
  assert.equal(configs.length, 2);
  assert.equal(configs[0].port, 587);
  assert.equal(configs[0].secure, false);
  assert.equal(configs[0].family, 4);
  assert.equal(configs[0].auth.pass, 'abcdefghijklmnop');
  assert.equal(configs[1].port, 465);
  assert.equal(configs[1].secure, true);
});
