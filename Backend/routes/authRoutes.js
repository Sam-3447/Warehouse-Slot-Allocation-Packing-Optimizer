const express = require('express');
const router = express.Router();
const { register, login, googleAuth, getMe } = require('../controllers/authController');
const { protect } = require('../middleware/authMiddleware');
const account = require('../controllers/authController');
const { rateLimit } = require('express-rate-limit');

router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
const recoveryLimit = () =>
  rateLimit({ windowMs: 15 * 60000, limit: 12, standardHeaders: 'draft-8', legacyHeaders: false });
router.get('/configuration', account.configuration);
router.post('/forgot-password', recoveryLimit(), account.forgotPassword);
router.post('/reset-password', recoveryLimit(), account.resetPassword);
router.post('/verify-email', recoveryLimit(), account.verifyEmail);
router.post('/resend-verification', recoveryLimit(), account.resendVerification);
router.post('/application-access', account.applicationAccess);
router.get('/application-status', account.applicationStatus);
router.post('/logout', account.logout);

router.post('/register', register);
router.post('/login', login);
router.post('/google', googleAuth);
router.get('/google/client-id', (req, res) => {
  res.json({ clientId: process.env.GOOGLE_CLIENT_ID || '' });
});
router.get('/me', protect, getMe);

module.exports = router;
