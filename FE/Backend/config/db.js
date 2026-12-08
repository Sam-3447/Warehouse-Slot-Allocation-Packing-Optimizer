const mongoose = require('mongoose');
let connectionPromise = null;
let initialized = false;

module.exports = function connectDB() {
  // Reuse a warm function's pool, but allow recovery after a full disconnect.
  if (initialized && mongoose.connection.readyState !== 1) {
    initialized = false;
    connectionPromise = null;
  }
  if (!connectionPromise) {
    connectionPromise = (async () => {
      if (process.env.VERCEL === '1' && !process.env.MONGODB_URI?.trim()) {
        throw new Error('Set MONGODB_URI in the Vercel project environment variables.');
      }
      const connection = await mongoose.connect(
        process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/optivault?replicaSet=rs0',
        { serverSelectionTimeoutMS: 10000, maxPoolSize: 5, minPoolSize: 0 }
      );
      const hello = await mongoose.connection.db.admin().command({ hello: 1 });
      if (!hello.setName && hello.msg !== 'isdbgrid') {
        await mongoose.disconnect();
        throw new Error(
          'OptiVault CE3 requires MongoDB Atlas or a replica set for transactional inventory updates.'
        );
      }
      initialized = true;
      return connection;
    })().catch((error) => {
      connectionPromise = null;
      initialized = false;
      throw error;
    });
  }
  return connectionPromise;
};
