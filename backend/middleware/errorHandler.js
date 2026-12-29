const mongoose = require('mongoose');

class ApiError extends Error {
  constructor(status, message, details = []) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

const notFound = (req, res) => {
  res.status(404).json({ success: false, error: { message: `Route not found: ${req.method} ${req.originalUrl}` } });
};

// Centralized error handler: every failure leaves the API in the same JSON shape.
// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
  let status = err.status || 500;
  let message = err.message || 'Unexpected server error.';
  let details = err.details || [];

  if (err.type === 'entity.parse.failed') { status = 400; message = 'Request body is not valid JSON.'; }
  else if (err.type === 'entity.too.large') { status = 413; message = 'Request body is too large.'; }
  else if (err instanceof mongoose.Error.ValidationError) { status = 400; message = 'Validation failed.'; details = Object.values(err.errors).map((e) => e.message); }
  else if (err.code === 11000) { status = 409; message = 'An incident with this ID already exists.'; }
  else if (err instanceof mongoose.Error.CastError) { status = 400; message = 'Invalid ID format.'; }
  else if (err.name === 'MongooseError' || /MongoServerSelectionError|MongoNetworkError|before initial connection/i.test(`${err.name} ${err.message}`)) {
    status = 503; message = 'The database is not reachable. Check that MongoDB is running and MONGODB_URI is correct.'; details = [];
  }

  if (status >= 500) console.error(err);
  res.status(status).json({ success: false, error: { message, details } });
};

module.exports = { ApiError, notFound, errorHandler };
