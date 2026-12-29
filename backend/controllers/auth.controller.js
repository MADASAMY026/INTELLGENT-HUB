const User = require('../models/User');
const { ROLES } = require('../models/User');
const asyncHandler = require('../middleware/asyncHandler');
const { ApiError } = require('../middleware/errorHandler');
const { hashPassword, verifyPassword, signToken } = require('../services/auth.service');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const sanitizeUser = (u) => ({
  _id: u._id,
  name: u.name,
  email: u.email,
  role: u.role,
  isActive: u.isActive,
  createdAt: u.createdAt,
});

exports.register = asyncHandler(async (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  const errors = [];
  if (name.length < 2 || name.length > 100) errors.push('Name must be 2 to 100 characters.');
  if (!EMAIL_RE.test(email)) errors.push('Please enter a valid email address.');
  if (password.length < 6 || password.length > 128) errors.push('Password must be 6 to 128 characters.');
  if (errors.length) throw new ApiError(400, 'Validation failed.', errors);

  const existing = await User.findOne({ email }).lean();
  if (existing) throw new ApiError(409, 'An account with this email already exists.');

  const user = await User.create({
    name,
    email,
    passwordHash: hashPassword(password),
    role: 'Developer', // Public registration always creates a Developer account.
  });

  const token = signToken(user);
  res.status(201).json({ success: true, data: { user: sanitizeUser(user), token } });
});

exports.login = asyncHandler(async (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!email || !password) throw new ApiError(400, 'Email and password are required.');

  const user = await User.findOne({ email }).select('+passwordHash');
  if (!user || !verifyPassword(password, user.passwordHash)) {
    throw new ApiError(401, 'Invalid email or password.');
  }
  if (!user.isActive) {
    throw new ApiError(403, 'This account has been deactivated by an administrator.');
  }

  const token = signToken(user);
  res.json({ success: true, data: { user: sanitizeUser(user), token } });
});

exports.me = asyncHandler(async (req, res) => {
  res.json({ success: true, data: sanitizeUser(req.user) });
});

exports.listUsers = asyncHandler(async (req, res) => {
  const users = await User.find().sort({ createdAt: -1 }).select('-passwordHash').lean();
  res.json({ success: true, data: users });
});

exports.updateUserRole = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) throw new ApiError(404, 'User not found.');

  if (req.body?.role !== undefined) {
    if (!ROLES.includes(req.body.role)) {
      throw new ApiError(400, `Role must be one of: ${ROLES.join(', ')}.`);
    }
    user.role = req.body.role;
  }
  if (req.body?.isActive !== undefined) {
    if (typeof req.body.isActive !== 'boolean') {
      throw new ApiError(400, 'isActive must be a boolean.');
    }
    user.isActive = req.body.isActive;
  }

  await user.save();
  res.json({ success: true, data: sanitizeUser(user) });
});
