const path = require('path');
require('dotenv').config({
  path: [path.resolve(__dirname, '../../.env'), path.resolve(__dirname, '../.env')],
  quiet: true,
});
module.exports = () => {
  if (
    !process.env.JWT_SECRET ||
    process.env.JWT_SECRET.length < 32 ||
    /change[-_ ]?me|your[_-]jwt/i.test(process.env.JWT_SECRET)
  ) {
    throw new Error(
      'Set JWT_SECRET to a random value of at least 32 characters before starting the server.'
    );
  }
};
