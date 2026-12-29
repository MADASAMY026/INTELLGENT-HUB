const mongoose = require('mongoose');
const { ApiError } = require('./errorHandler');

module.exports = (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.id)) return next(new ApiError(400, 'Invalid ID format.'));
  return next();
};
