const User = require('../models/User');
const { verifyToken } = require('../services/auth.service');
const { ApiError } = require('../middleware/errorHandler');
const asyncHandler = require('./asyncHandler');

function extractBearer(req) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  return header.slice(7).trim() || null;
}

const optionalAuth = asyncHandler(async (req, res, next) => {
  const token = extractBearer(req);
  if (!token) return next();
  const payload = verifyToken(token);
  if (!payload?.sub) return next();
  const user = await User.findById(payload.sub).select('name email role isActive').lean();
  if (user && user.isActive) req.user = user;
  next();
});

const requireAuth = asyncHandler(async (req, res, next) => {
  const token = extractBearer(req);
  if (!token) throw new ApiError(401, 'Authentication required. Please sign in.');
  const payload = verifyToken(token);
  if (!payload?.sub) throw new ApiError(401, 'Invalid or expired session. Please sign in again.');

  const user = await User.findById(payload.sub).select('name email role isActive').lean();
  if (!user || !user.isActive) throw new ApiError(401, 'Account is disabled or no longer exists.');
  req.user = user;
  next();
});

const requireRole = (...roles) => (req, res, next) => {
  if (!req.user) return next(new ApiError(401, 'Authentication required.'));
  if (!roles.includes(req.user.role)) {
    return next(new ApiError(403, `Access denied. Requires role: ${roles.join(' or ')}.`));
  }
  return next();
};

module.exports = { optionalAuth, requireAuth, requireRole };
