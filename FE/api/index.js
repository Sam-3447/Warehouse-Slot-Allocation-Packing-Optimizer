const app = require('../Backend/server');
const prepareAPI = require('../Backend/services/startup');

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  try {
    await prepareAPI();
  } catch (error) {
    console.error(
      '[API startup] Initialization failed. Check server environment and database access.',
      error.name
    );
    res.statusCode = 503;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.end(
      JSON.stringify({
        success: false,
        message: 'The server is temporarily unavailable. Please try again shortly.',
      })
    );
  }
  // Vercel rewrites preserve the incoming /api/... URL, method, body and query.
  return app(req, res);
};
