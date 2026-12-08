const mongoose = require('mongoose');
const validateEnvironment = require('../config/env');
const connectDB = require('../config/db');

let indexesPromise = null;

module.exports = async function prepareAPI() {
  validateEnvironment();
  await connectDB();
  // Unique indexes protect sessions and idempotent stock writes. Build once per instance.
  if (!indexesPromise) {
    indexesPromise = Promise.all(Object.values(mongoose.models).map((model) => model.init())).catch(
      (error) => {
        indexesPromise = null;
        throw error;
      }
    );
  }
  await indexesPromise;
};
