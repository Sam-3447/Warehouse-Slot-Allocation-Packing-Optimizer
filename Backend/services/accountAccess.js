const { randomBytes, createHash } = require('crypto');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { waitUntil } = require('@vercel/functions');
const Company = require('../models/Company');
const sessions = require('./accountSessions');
const email = require('../utils/emailService');
const httpError = require('../utils/httpError');

const hash = (value) => createHash('sha256').update(value).digest('hex');
const validToken = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const validPassword = (value) =>
  typeof value === 'string' && value.length >= 8 && Buffer.byteLength(value, 'utf8') <= 72;
const normalizeEmail = (value) =>
  typeof value === 'string' && value.length <= 160 && /^\S+@\S+\.\S+$/.test(value.trim())
    ? value.trim().toLowerCase()
    : null;
const version = (company) => Number(company.authVersion || 0);
const versionFilter = (company) =>
  version(company)
    ? { authVersion: version(company) }
    : { $or: [{ authVersion: 0 }, { authVersion: { $exists: false } }] };

async function applicationToken(company, role = 'company-admin') {
  return sessions.issue(
    {
      id: company._id.toString(),
      role,
      purpose: 'application-status',
      authVersion: version(company),
    },
    { application: true }
  );
}

async function applicationAccount(req) {
  const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
  } catch {
    throw httpError(401, 'Your application-status session expired. Sign in to check again.');
  }
  if (
    decoded.purpose !== 'application-status' ||
    !['company-admin', 'supervisor'].includes(decoded.role)
  )
    throw httpError(401, 'Sign in to view your application status.');
  await sessions.check(decoded, token);
  const company = await Company.findById(decoded.id).select('+authVersion +verificationSentAt');
  if (!company || version(company) !== (decoded.authVersion || 0))
    throw httpError(401, 'Your application-status session expired. Sign in to check again.');
  return { company, role: decoded.role };
}

function statusView(company, role) {
  return {
    name: company.name,
    email: company.email,
    reference: company.reference || null,
    requestedWarehouses: company.requestedWarehouses,
    status: company.status,
    createdAt: company.createdAt,
    decidedAt: company.decidedAt,
    decisionNote: company.status === 'rejected' ? company.decisionNote || '' : '',
    emailVerificationRequired: company.emailVerificationRequired,
    emailVerified: Boolean(company.emailVerifiedAt),
    emailAvailable: email.isMailConfigured(),
    retryAfterSeconds: Math.max(
      0,
      Math.ceil((Number(company.verificationSentAt || 0) + 60000 - Date.now()) / 1000)
    ),
    readyToSignIn:
      company.status === 'approved' &&
      (!company.emailVerificationRequired || Boolean(company.emailVerifiedAt)),
    role,
  };
}

async function sendVerification(company) {
  if (!email.isMailConfigured())
    throw httpError(
      503,
      'Account email is not configured. Please contact your platform administrator.'
    );
  if (company.emailVerifiedAt) return { success: true, message: 'Your email is already verified.' };
  const raw = randomBytes(32).toString('hex');
  const tokenHash = hash(raw);
  const updated = await Company.findOneAndUpdate(
    {
      _id: company._id,
      emailVerifiedAt: null,
      $or: [
        { verificationSentAt: { $exists: false } },
        { verificationSentAt: { $lte: new Date(Date.now() - 60000) } },
      ],
    },
    {
      $set: {
        verificationTokenHash: tokenHash,
        verificationExpiresAt: new Date(Date.now() + 24 * 3600000),
        verificationSentAt: new Date(),
      },
    },
    { returnDocument: 'after' }
  );
  if (!updated)
    throw httpError(429, 'Please wait one minute before requesting another verification email.');
  const result = await email
    .sendAccountLink({
      to: company.email,
      name: company.contact,
      purpose: 'verify-email',
      token: raw,
      reference: company.reference,
    })
    .catch(() => ({ success: false }));
  if (!result.success) {
    await Company.updateOne(
      { _id: company._id, verificationTokenHash: tokenHash },
      { $unset: { verificationTokenHash: 1, verificationExpiresAt: 1, verificationSentAt: 1 } }
    );
    throw httpError(503, 'The verification email could not be sent. Please try again later.');
  }
  return {
    success: true,
    message: 'A new verification link has been sent.',
    retryAfterSeconds: 60,
  };
}

async function requestReset(address) {
  const generic = {
    success: true,
    message:
      'If an eligible account exists for this email, a password-reset link will be sent. Please check your inbox and spam folder.',
  };
  if (!email.isMailConfigured())
    throw httpError(
      503,
      'Password-reset email is not configured. Please contact your platform administrator.'
    );
  const emailAddress = normalizeEmail(address);
  if (!emailAddress) throw httpError(400, 'Enter a valid company email address.');
  const company = await Company.findOne({ email: emailAddress }).select('+authVersion');
  if (
    !company ||
    !company.password ||
    emailAddress === (process.env.PLATFORM_ADMIN_EMAIL || '').trim().toLowerCase()
  )
    return generic;
  const raw = randomBytes(32).toString('hex');
  const tokenHash = hash(raw);
  const updated = await Company.findOneAndUpdate(
    {
      _id: company._id,
      ...versionFilter(company),
      $and: [
        {
          $or: [
            { passwordResetSentAt: { $exists: false } },
            { passwordResetSentAt: { $lte: new Date(Date.now() - 60000) } },
          ],
        },
      ],
    },
    {
      $set: {
        passwordResetTokenHash: tokenHash,
        passwordResetExpiresAt: new Date(Date.now() + 30 * 60000),
        passwordResetSentAt: new Date(),
      },
    }
  );
  if (!updated) return generic;
  // Keep delivery and failure cleanup alive on Vercel without delaying the public response.
  waitUntil(
    Promise.resolve(
      email.sendAccountLink({
        to: company.email,
        name: company.contact,
        purpose: 'reset-password',
        token: raw,
      })
    )
      .then(async (result) => {
        if (!result.success)
          await Company.updateOne(
            { _id: company._id, passwordResetTokenHash: tokenHash },
            {
              $unset: {
                passwordResetTokenHash: 1,
                passwordResetExpiresAt: 1,
                passwordResetSentAt: 1,
              },
            }
          );
      })
      .catch(() => console.warn('[Account email] Password-reset delivery failed.'))
  );
  return generic;
}

async function resetPassword({ token, password, confirmPassword }) {
  if (!validToken(token))
    throw httpError(400, 'This reset link is invalid or expired. Request a new one.');
  if (!validPassword(password))
    throw httpError(400, 'Use a password with at least 8 characters and at most 72 UTF-8 bytes.');
  if (password !== confirmPassword) throw httpError(400, 'The two passwords do not match.');
  const passwordHash = await bcrypt.hash(password, 10);
  const company = await Company.findOneAndUpdate(
    { passwordResetTokenHash: hash(token), passwordResetExpiresAt: { $gt: new Date() } },
    {
      $set: { password: passwordHash },
      $inc: { authVersion: 1 },
      $unset: { passwordResetTokenHash: 1, passwordResetExpiresAt: 1, passwordResetSentAt: 1 },
    },
    { returnDocument: 'after' }
  );
  if (!company) throw httpError(400, 'This reset link is invalid or expired. Request a new one.');
  waitUntil(
    Promise.resolve(email.sendPasswordChanged({ to: company.email, name: company.contact })).catch(
      () => console.warn('[Account email] Password-change notification failed.')
    )
  );
  return {
    success: true,
    message:
      'Your password has been updated. All previous company sessions have ended. Sign in with your new password.',
  };
}

async function verifyEmail(token) {
  if (!validToken(token))
    throw httpError(400, 'This verification link is invalid or expired. Request a new one.');
  const company = await Company.findOneAndUpdate(
    {
      verificationTokenHash: hash(token),
      verificationExpiresAt: { $gt: new Date() },
      emailVerifiedAt: null,
    },
    {
      $set: { emailVerifiedAt: new Date() },
      $unset: { verificationTokenHash: 1, verificationExpiresAt: 1 },
    },
    { returnDocument: 'after' }
  ).select('+authVersion');
  if (!company)
    throw httpError(400, 'This verification link is invalid or expired. Request a new one.');
  return {
    success: true,
    message: 'Your email is verified. Company approval is checked separately.',
    applicationToken: await applicationToken(company),
  };
}

module.exports = {
  applicationToken,
  applicationAccount,
  statusView,
  sendVerification,
  requestReset,
  resetPassword,
  verifyEmail,
  version,
  validPassword,
  normalizeEmail,
};
