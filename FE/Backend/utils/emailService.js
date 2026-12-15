const mailErrorCodes = new Set([
  'EAUTH',
  'ETIMEDOUT',
  'ECONNECTION',
  'ESOCKET',
  'EDNS',
  'ETLS',
  'EENVELOPE',
  'EMESSAGE',
  'ESTREAM',
  'EPROTOCOL',
]);
const escapeHtml = (value) =>
  String(value || '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );
const isMailConfigured = () => {
  const configured = Boolean(
    (process.env.EMAIL_RELAY_URL && process.env.EMAIL_RELAY_SECRET) ||
    (process.env.SMTP_USER &&
      process.env.SMTP_PASS &&
      (process.env.SMTP_HOST || process.env.SMTP_SERVICE))
  );
  if (!configured) return false;
  try {
    applicationUrl();
    return true;
  } catch {
    return false;
  }
};
const applicationUrl = () => {
  const configured =
    process.env.PUBLIC_APP_URL ||
    (process.env.NODE_ENV === 'production' ? process.env.FRONTEND_URL?.split(',')[0] : '') ||
    `http://localhost:${process.env.PORT || 5001}`;
  const url = new URL(configured.trim());
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    throw new Error('Configure a valid public application URL.');
  return url.href.replace(/\/$/, '');
};
const socketRetryCodes = new Set(['ESOCKET', 'ECONNECTION', 'ETIMEDOUT']);
const buildTransportConfig = (portOverride) => {
  const service = (process.env.SMTP_SERVICE || '').trim();
  const host = (process.env.SMTP_HOST || '').trim();
  const user = (process.env.SMTP_USER || '').trim();
  const rawPass = (process.env.SMTP_PASS || '').trim();
  const pass =
    service.toLowerCase() === 'gmail' || host.toLowerCase() === 'smtp.gmail.com'
      ? rawPass.replace(/\s+/g, '')
      : rawPass;
  const port = portOverride || Number(process.env.SMTP_PORT) || 587;
  const secure = port === 465 || (process.env.SMTP_SECURE === 'true' && port !== 587);

  return {
    ...(service
      ? { service }
      : {
          host,
          port,
          secure,
          ...(host ? { tls: { servername: host } } : {}),
        }),
    auth: { user, pass },
    family: 4,
    requireTLS: true,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  };
};
const sendMail = async ({ to, subject, html, text }) => {
  const relayUrl = (process.env.EMAIL_RELAY_URL || '').trim();
  const token = (process.env.EMAIL_RELAY_SECRET || '').trim();

  try {
    if (!isMailConfigured()) throw new Error('Account email delivery is not configured.');

    const recipients = Array.isArray(to)
      ? to.map((item) => (typeof item === 'string' ? item : item.email)).filter(Boolean)
      : [String(to || '').trim()];

    if (!recipients.length || !subject || (!html && !text)) {
      throw new Error('Recipient, subject, and message are required');
    }

    if (!relayUrl || !token) {
      const nodemailer = require('nodemailer');
      const mailOptions = {
        from: (process.env.EMAIL_FROM || process.env.SMTP_USER || '').trim(),
        to: recipients.join(', '),
        subject,
        html,
        text,
      };
      const primaryConfig = buildTransportConfig();
      try {
        await nodemailer.createTransport(primaryConfig).sendMail(mailOptions);
      } catch (primaryError) {
        const canRetryPort465 =
          !process.env.SMTP_SERVICE &&
          primaryConfig.port === 587 &&
          socketRetryCodes.has(primaryError?.code);
        if (!canRetryPort465) throw primaryError;
        await nodemailer.createTransport(buildTransportConfig(465)).sendMail(mailOptions);
      }
      return { success: true };
    }
    for (const recipient of recipients) {
      const response = await fetch(relayUrl, {
        method: 'POST',
        signal: AbortSignal.timeout(10000),
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          token,
          to: recipient,
          subject,
          html: html || '',
          text: text || String(html || '').replace(/<[^>]*>/g, ' '),
        }),
      });

      const responseText = await response.text();
      let result;

      try {
        result = JSON.parse(responseText);
      } catch {
        throw new Error('Email relay returned an invalid response');
      }

      if (!response.ok || result.success !== true) {
        throw new Error('The configured email relay could not accept the message.');
      }
    }

    return { success: true };
  } catch (error) {
    // Provider messages can contain credentials or reset links. Log only safe classifications.
    console.warn('[Account email] Delivery failed.', {
      code: mailErrorCodes.has(error?.code) ? error.code : 'EMAIL_DELIVERY_FAILED',
      responseCode:
        Number.isInteger(error?.responseCode) &&
        error.responseCode >= 100 &&
        error.responseCode <= 599
          ? error.responseCode
          : undefined,
    });
    return {
      success: false,
      error: isMailConfigured()
        ? 'Email delivery failed. Check the configured email service.'
        : 'Account email delivery is not configured.',
    };
  }
};
/**
 * 1. Send Registration Received Confirmation (called in authController.js)
 */
const sendRegistrationReceivedEmail = async ({ to, companyName, contactName, reference }) => {
  const siteUrl = process.env.FRONTEND_URL || 'https://nexvault-warehouse.vercel.app';

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #0f172a; padding: 30px; color: #f8fafc;">
      <div style="max-width: 540px; margin: 0 auto; background: #1e293b; border-radius: 8px; padding: 30px; border: 1px solid #334155;">
        <h2 style="color: #38bdf8; margin-top: 0;">NEXVAULT Application Received</h2>
        <p>Hello <strong>${escapeHtml(contactName || 'Team')}</strong>,</p>
        <p>We received your registration request for <strong>${escapeHtml(companyName)}</strong>.</p>
        <div style="background: #0f172a; border-left: 4px solid #38bdf8; padding: 12px 16px; margin: 20px 0;">
          <p style="margin: 0; font-size: 13px; color: #94a3b8;">Tracking Reference ID:</p>
          <p style="margin: 5px 0 0; font-family: monospace; font-size: 16px; font-weight: bold; color: #38bdf8;">${escapeHtml(reference)}</p>
        </div>
        <p style="font-size: 14px; color: #94a3b8;">Our Platform Administration team will review your warehouse profile. You will receive an email as soon as your account is approved.</p>
        <div style="margin-top: 25px; padding-top: 15px; border-top: 1px solid #334155; font-size: 12px; color: #64748b;">
          NEXVAULT B2B Automated Notification
        </div>
      </div>
    </div>
  `;

  return sendMail({
    to,
    subject: `[NEXVAULT] Registration Received — ${escapeHtml(reference)}`,
    html,
  });
};

/**
 * 2. Send Approval Email (called in adminController.js)
 */
const sendApprovalEmail = async ({ to, companyName, contactName, appUrl }) => {
  let base;
  try {
    base = applicationUrl();
  } catch {
    return { success: false, error: 'Configure a valid PUBLIC_APP_URL for account emails.' };
  }
  const loginUrl = `${base.replace(/\/$/, '')}/signin?role=company-admin`;

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #0f172a; padding: 30px; color: #f8fafc;">
      <div style="max-width: 540px; margin: 0 auto; background: #1e293b; border-radius: 8px; padding: 30px; border: 1px solid #334155;">
        <span style="background: #065f46; color: #34d399; font-size: 11px; font-weight: bold; padding: 3px 8px; border-radius: 4px; text-transform: uppercase;">Approved</span>
        <h2 style="color: #ffffff; margin-top: 12px;">Welcome to NEXVAULT, ${escapeHtml(companyName)}!</h2>
        <p>Dear ${escapeHtml(contactName || 'Team')},</p>
        <p>Your registration for <strong>${escapeHtml(companyName)}</strong> has been reviewed and <strong>approved</strong> by the platform admin team.</p>
        <p>Your company workspace is active. You can now log in to manage your warehouse facilities and 2D slot inventory.</p>
        <div style="text-align: center; margin: 30px 0;">
          <a href="${loginUrl}" style="background: #38bdf8; color: #0f172a; padding: 12px 24px; border-radius: 6px; font-weight: bold; text-decoration: none; display: inline-block;">Log In to Company Workspace →</a>
        </div>
        <div style="margin-top: 25px; padding-top: 15px; border-top: 1px solid #334155; font-size: 12px; color: #64748b;">
          NEXVAULT — Warehouse Management & Slot Allocation System
        </div>
      </div>
    </div>
  `;

  return sendMail({
    to,
    subject: `[NEXVAULT] Account Approved — ${escapeHtml(companyName)}`,
    html,
  });
};

/**
 * 3. Send Rejection Email (called in adminController.js)
 */
const sendRejectionEmail = async ({ to, companyName, contactName, reason }) => {
  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #0f172a; padding: 30px; color: #f8fafc;">
      <div style="max-width: 540px; margin: 0 auto; background: #1e293b; border-radius: 8px; padding: 30px; border: 1px solid #334155;">
        <span style="background: #7f1d1d; color: #fca5a5; font-size: 11px; font-weight: bold; padding: 3px 8px; border-radius: 4px; text-transform: uppercase;">Status Update</span>
        <h2 style="color: #ffffff; margin-top: 12px;">Registration Update for ${escapeHtml(companyName)}</h2>
        <p>Dear ${escapeHtml(contactName || 'Applicant')},</p>
        <p>Thank you for your interest in NEXVAULT. After review, we regret to inform you that your registration could not be approved at this time.</p>
        <div style="background: #0f172a; border-left: 4px solid #ef4444; padding: 12px; margin: 15px 0; font-size: 13px; color: #cbd5e1;">
          <strong>Review Note:</strong> ${escapeHtml(reason || 'Application criteria requirements were not met.')}
        </div>
        <p style="font-size: 13px; color: #94a3b8;">If you believe this was in error, please reach out to admin support.</p>
        <div style="margin-top: 25px; padding-top: 15px; border-top: 1px solid #334155; font-size: 12px; color: #64748b;">
          NEXVAULT Platform Administration
        </div>
      </div>
    </div>
  `;

  return sendMail({
    to,
    subject: `[NEXVAULT] Application Status Update — ${escapeHtml(companyName)}`,
    html,
  });
};

const sendAccountLink = async ({ to, name, purpose, token, reference }) => {
  const reset = purpose === 'reset-password';
  const url = `${applicationUrl()}/${reset ? 'reset-password' : 'verify-email'}#token=${token}`;
  const title = reset ? 'Reset your NEXVAULT password' : 'Verify your company email';
  const explanation = reset
    ? 'This single-use link expires in 30 minutes. If you did not request it, your password has not changed and you can ignore this email.'
    : 'Your application has been received. Verify this email address to complete the email step; platform approval is separate. This single-use link expires in 24 hours.';
  return sendMail({
    to,
    subject: `[NEXVAULT] ${title}`,
    text: `Hello ${name || 'there'},\n\n${explanation}\n\n${url}\n${reference ? 'Application reference: ' + reference : ''}`,
    html: `<div style="background:#f7f5ee;padding:32px;font-family:Arial,sans-serif;color:#172e38"><div style="max-width:520px;margin:auto;background:#fffdf8;padding:32px;border:1px solid #dcded2"><p style="color:#ad5839;font-weight:bold">NEXVAULT</p><h2>${title}</h2><p>Hello ${escapeHtml(name || 'there')},</p><p style="line-height:1.7">${explanation}</p>${reference ? `<p>Application reference: <strong>${escapeHtml(reference)}</strong></p>` : ''}<p style="margin:28px 0"><a href="${escapeHtml(url)}" style="background:#172e38;color:#fff;padding:14px 20px;text-decoration:none;display:inline-block">${reset ? 'Reset password' : 'Verify email'}</a></p><p style="font-size:12px;color:#69736e">If the button does not work, copy this link into your browser:</p><p style="word-break:break-all;font-size:12px">${escapeHtml(url)}</p></div></div>`,
  });
};
const sendPasswordChanged = ({ to, name }) =>
  sendMail({
    to,
    subject: '[NEXVAULT] Your password was changed',
    text: `Hello ${name || 'there'},\nYour NEXVAULT password has been changed and previous company sessions have ended. If this was not you, contact your platform administrator immediately.`,
  });

module.exports = {
  isMailConfigured,
  applicationUrl,
  sendAccountLink,
  sendPasswordChanged,
  sendRegistrationReceivedEmail,
  sendApprovalEmail,
  sendRejectionEmail,
};
