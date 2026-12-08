require('./config/env');
const path = require('path');
const fs = require('fs');
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');
const prepareAPI = require('./services/startup');
const { notFound, errorHandler } = require('./middleware/errorMiddleware');
function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", 'https://accounts.google.com'],
          frameSrc: ['https://accounts.google.com'],
          connectSrc: ["'self'", 'https://accounts.google.com'],
          styleSrc: [
            "'self'",
            "'unsafe-inline'",
            'https://accounts.google.com',
            'https://fonts.googleapis.com',
          ],
          fontSrc: ["'self'", 'https://fonts.gstatic.com'],
          imgSrc: ["'self'", 'data:', 'https://lh3.googleusercontent.com'],
        },
      },
      crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
    })
  );
  const origins = (
    process.env.FRONTEND_URL ||
    'http://localhost:5173,http://127.0.0.1:5173,http://localhost:5001,http://127.0.0.1:5001'
  )
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  app.use(
    cors({
      origin: (origin, done) => done(null, !origin || origins.includes(origin)),
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Warehouse-Access', 'Idempotency-Key'],
    })
  );
  app.use(express.json({ limit: '256kb' }));
  app.use(
    '/api',
    rateLimit({ windowMs: 60000, limit: 300, standardHeaders: 'draft-8', legacyHeaders: false })
  );
  app.get('/api', (req, res) =>
    res.json({ success: true, service: 'OptiVault CE3', version: '3.0.0' })
  );
  app.get('/api/health', (req, res) => {
    const connected = mongoose.connection.readyState === 1;
    res.status(connected ? 200 : 503).json({
      success: connected,
      status: connected ? 'healthy' : 'unavailable',
      database: connected ? 'connected' : 'disconnected',
    });
  });
  app.use(
    '/api/auth',
    rateLimit({
      windowMs: 15 * 60000,
      limit: 60,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
    }),
    require('./routes/authRoutes')
  );
  app.use('/api/admin', require('./routes/adminRoutes'));
  app.use(
    '/api/warehouse/unlock',
    rateLimit({ windowMs: 15 * 60000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false })
  );
  app.use('/api/warehouse', require('./routes/warehouseRoutes'));
  app.use('/api/requests', require('./routes/requestRoutes'));
  app.use('/api', notFound);
  const frontend = path.resolve(__dirname, '../Frontend/dist');
  if (process.env.VERCEL !== '1' && fs.existsSync(path.join(frontend, 'index.html'))) {
    app.use(express.static(frontend));
    app.get('/{*path}', (req, res) => res.sendFile(path.join(frontend, 'index.html')));
  }
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
const app = createApp();
if (require.main === module) {
  (async () => {
    await prepareAPI();
    const server = app.listen(process.env.PORT || 5001, '0.0.0.0', () =>
      console.log('Open OptiVault: http://localhost:' + (process.env.PORT || 5001))
    );
    const stop = () =>
      server.close(async () => {
        await mongoose.disconnect();
        process.exit(0);
      });
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
  })().catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}
module.exports = app;
