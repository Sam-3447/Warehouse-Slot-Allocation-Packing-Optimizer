const notFound = (req, res, next) =>
  next(Object.assign(new Error('Resource not found.'), { status: 404 }));
const errorHandler = (err, req, res, next) => {
  if (res.headersSent) return next(err);
  let status = err.status || err.statusCode || 500;
  if (err.name === 'ValidationError' || err.name === 'CastError') status = 400;
  if (err.code === 11000 || err.name === 'VersionError') status = 409;
  const message =
    err.code === 11000
      ? 'This record already exists. Refresh and try again.'
      : status >= 500 && process.env.NODE_ENV === 'production'
        ? 'The server could not complete the request.'
        : err.message;
  if (status >= 500) console.error('[API Error]', err.message);
  res.status(status).json({ success: false, message });
};
module.exports = { notFound, errorHandler };
