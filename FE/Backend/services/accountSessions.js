const jwt = require('jsonwebtoken');
const { randomUUID, createHash } = require('crypto');
const AuthSession = require('../models/AuthSession');
const httpError = require('../utils/httpError');

const legacyId = (token) => 'legacy-' + createHash('sha256').update(token).digest('hex');

async function issue(payload, { remember = false, application = false } = {}) {
  const jti = randomUUID();
  const token = jwt.sign(payload, process.env.JWT_SECRET, {
    algorithm: 'HS256',
    jwtid: jti,
    expiresIn: application ? '2h' : remember ? process.env.JWT_EXPIRES_IN || '7d' : '12h',
  });
  const decoded = jwt.decode(token);
  await AuthSession.create({
    _id: jti,
    companyId: payload.id,
    role: payload.role,
    purpose: application ? 'application-status' : 'account',
    expiresAt: new Date(decoded.exp * 1000),
  });
  return token;
}

async function check(decoded, token) {
  if (decoded.jti) {
    const session = await AuthSession.findById(decoded.jti).lean();
    if (!session || session.revokedAt || session.expiresAt <= new Date())
      throw httpError(401, 'Your session has ended. Please sign in again.');
    if (
      session.purpose !== (decoded.purpose || 'account') ||
      session.role !== decoded.role ||
      String(session.companyId || '') !== String(decoded.id || '')
    )
      throw httpError(401, 'Your session is not valid. Please sign in again.');
  } else if (await AuthSession.exists({ _id: legacyId(token), revokedAt: { $ne: null } })) {
    throw httpError(401, 'Your session has ended. Please sign in again.');
  }
}

async function revoke(token) {
  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
  } catch {
    return;
  }
  if (decoded.purpose && decoded.purpose !== 'application-status') return;
  if (decoded.jti) {
    await AuthSession.updateOne({ _id: decoded.jti }, { $set: { revokedAt: new Date() } });
  } else {
    await AuthSession.updateOne(
      { _id: legacyId(token) },
      {
        $set: {
          revokedAt: new Date(),
          expiresAt: new Date(decoded.exp ? decoded.exp * 1000 : Date.now() + 7 * 86400000),
          role: decoded.role,
        },
      },
      { upsert: true }
    );
  }
}

module.exports = { issue, check, revoke };
