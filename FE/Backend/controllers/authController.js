const { OAuth2Client } = require('google-auth-library');
const bcrypt = require('bcryptjs');
const Company = require('../models/Company');
const emailService = require('../utils/emailService');
const account = require('../services/accountAccess');
const sessions = require('../services/accountSessions');
const httpError = require('../utils/httpError');
const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);
const dummyPassword = bcrypt.hashSync('unused-account-timing-check', 10);
const roles = ['company-admin', 'supervisor', 'platform-admin'];
const endpoint = (handler) => async (req, res, next) => {
  try {
    res.json(await handler(req));
  } catch (error) {
    next(error);
  }
};

async function credentials(email, password) {
  const normalized = account.normalizeEmail(email);
  const company = normalized
    ? await Company.findOne({ email: normalized }).select('+authVersion')
    : null;
  const valid =
    typeof password === 'string' &&
    password.length <= 1024 &&
    (await bcrypt.compare(password, company?.password || dummyPassword));
  return company?.password && valid ? company : null;
}
async function restrictedLogin(company, role, res) {
  if (
    company.status === 'approved' &&
    (!company.emailVerificationRequired || company.emailVerifiedAt)
  )
    return false;
  res.status(403).json({
    success: false,
    code: 'APPLICATION_STATUS_REQUIRED',
    message: 'Check your application status to continue.',
    applicationToken: await account.applicationToken(company, role),
  });
  return true;
}
async function companyLogin(company, role, remember) {
  return {
    success: true,
    token: await sessions.issue(
      {
        id: company._id.toString(),
        role,
        email: company.email,
        companyName: company.name,
        authVersion: account.version(company),
      },
      { remember }
    ),
    user: {
      id: company._id.toString(),
      role,
      email: company.email,
      company: company.name,
      warehouses: company.warehouses.map((warehouse) => {
        const site = warehouse.toObject();
        if (role === 'supervisor') delete site.passcode;
        return site;
      }),
    },
  };
}

const register = async (req, res, next) => {
  try {
    const { companyName, contactName, workEmail, warehouseCount, password } = req.body;
    if (
      ![companyName, contactName].every(
        (value) => typeof value === 'string' && value.trim().length && value.length <= 160
      ) ||
      !account.normalizeEmail(workEmail)
    )
      throw httpError(400, 'Valid company, contact and email fields are required.');
    if (!account.validPassword(password))
      throw httpError(400, 'Password must have at least 8 characters and at most 72 UTF-8 bytes.');
    const count = Number(warehouseCount);
    if (!Number.isInteger(count) || count < 1 || count > 10)
      throw httpError(400, 'Request between 1 and 10 warehouses.');
    const normalized = account.normalizeEmail(workEmail);
    if (await Company.exists({ email: normalized }))
      throw httpError(
        409,
        'A company is already registered with that email address. Sign in to check its status.'
      );
    const reference = 'OV-' + require('crypto').randomUUID().toUpperCase();
    const company = await Company.create({
      name: companyName.trim(),
      contact: contactName.trim(),
      email: normalized,
      password,
      requestedWarehouses: count,
      status: 'pending',
      reference,
      warehouses: [],
      emailVerificationRequired: emailService.isMailConfigured(),
    });
    let verificationSent = false;
    if (company.emailVerificationRequired) {
      try {
        await account.sendVerification(company);
        verificationSent = true;
      } catch {
        console.warn('[Account email] Registration verification delivery failed.');
      }
    }
    res.status(201).json({
      success: true,
      message:
        'Registration received. Track email verification and company approval on your application page.',
      reference,
      applicationToken: await account.applicationToken(company),
      verificationSent,
      company: {
        id: company._id,
        name: company.name,
        email: company.email,
        contact: company.contact,
        requestedWarehouses: count,
        status: company.status,
        reference,
      },
    });
  } catch (error) {
    next(error);
  }
};

const login = async (req, res, next) => {
  try {
    const { email, password, role = 'company-admin', remember = false } = req.body;
    if (
      typeof email !== 'string' ||
      typeof password !== 'string' ||
      !password ||
      !roles.includes(role)
    )
      throw httpError(400, 'Valid credentials and role are required.');
    const normalized = email.trim().toLowerCase();
    const adminEmail = (process.env.PLATFORM_ADMIN_EMAIL || '').trim().toLowerCase();
    const adminPassword = process.env.PLATFORM_ADMIN_PASSWORD || '';
    if (role === 'platform-admin' || (adminEmail && normalized === adminEmail)) {
      if (
        !adminEmail ||
        adminPassword.length < 12 ||
        normalized !== adminEmail ||
        password !== adminPassword
      )
        throw httpError(401, 'Email or password is incorrect.');
      return res.json({
        success: true,
        token: await sessions.issue(
          { role: 'platform-admin', email: adminEmail, company: 'OptiVault' },
          { remember: remember === true }
        ),
        user: { role: 'platform-admin', email: adminEmail, company: 'OptiVault' },
      });
    }
    const company = await credentials(normalized, password);
    if (!company) throw httpError(401, 'Email or password is incorrect.');
    if (await restrictedLogin(company, role, res)) return;
    res.json(await companyLogin(company, role, remember === true));
  } catch (error) {
    next(error);
  }
};

const googleAuth = async (req, res, next) => {
  try {
    const { credential, role = 'company-admin', remember = false } = req.body;
    if (!['company-admin', 'supervisor'].includes(role))
      throw httpError(400, 'Choose a supported Google sign-in role.');
    if (typeof credential !== 'string' || !credential)
      throw httpError(400, 'Google credential token is required.');
    if (!process.env.GOOGLE_CLIENT_ID) throw httpError(503, 'Google sign-in is not configured.');
    let payload;
    try {
      payload = (
        await googleClient.verifyIdToken({
          idToken: credential,
          audience: process.env.GOOGLE_CLIENT_ID,
        })
      ).getPayload();
    } catch {
      throw httpError(401, 'Invalid or expired Google authentication token.');
    }
    if (!payload.email_verified || !payload.email)
      throw httpError(401, 'A verified Google email is required.');
    const normalized = payload.email.trim().toLowerCase();
    if (normalized === (process.env.PLATFORM_ADMIN_EMAIL || '').trim().toLowerCase())
      throw httpError(403, 'Use the platform administrator sign-in page.');
    const company = await Company.findOne({ email: normalized }).select('+authVersion');
    if (!company) throw httpError(404, 'Register your company before using Google sign-in.');
    if (company.googleId && company.googleId !== payload.sub)
      throw httpError(401, 'This Google identity does not match the company account.');
    company.googleId = payload.sub;
    company.avatar = payload.picture || company.avatar;
    company.emailVerifiedAt = company.emailVerifiedAt || new Date();
    await company.save();
    if (await restrictedLogin(company, role, res)) return;
    res.json(await companyLogin(company, role, remember === true));
  } catch (error) {
    next(error);
  }
};

const applicationAccess = endpoint(async (req) => {
  const company = await credentials(req.body.email, req.body.password);
  if (!company) throw httpError(401, 'Email or password is incorrect.');
  return { success: true, applicationToken: await account.applicationToken(company) };
});
const applicationStatus = endpoint(async (req) => {
  const { company, role } = await account.applicationAccount(req);
  return { success: true, application: account.statusView(company, role) };
});
const resendVerification = endpoint(async (req) => {
  const { company } = await account.applicationAccount(req);
  return account.sendVerification(company);
});
const forgotPassword = endpoint(async (req) => {
  const started = Date.now();
  const result = await account.requestReset(req.body.email);
  const remaining = 250 - (Date.now() - started);
  if (remaining > 0) await new Promise((resolve) => setTimeout(resolve, remaining));
  return result;
});
const logout = endpoint(async (req) => {
  const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
  if (token) await sessions.revoke(token);
  return { success: true };
});
const getMe = (req, res) => res.json({ success: true, user: req.user });
const configuration = (req, res) =>
  res.json({
    success: true,
    passwordRecoveryAvailable: emailService.isMailConfigured(),
    emailVerificationAvailable: emailService.isMailConfigured(),
  });
const resetPassword = endpoint((req) => account.resetPassword(req.body));
const verifyEmail = endpoint((req) => account.verifyEmail(req.body.token));
module.exports = {
  register,
  login,
  googleAuth,
  getMe,
  configuration,
  applicationAccess,
  applicationStatus,
  resendVerification,
  forgotPassword,
  resetPassword,
  verifyEmail,
  logout,
};
