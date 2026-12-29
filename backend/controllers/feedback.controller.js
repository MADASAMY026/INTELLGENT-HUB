const Investigation = require('../models/Investigation');
const Feedback = require('../models/Feedback');
const asyncHandler = require('../middleware/asyncHandler');
const { ApiError } = require('../middleware/errorHandler');
const { validateFeedback } = require('../validators/feedback.validator');

exports.listForInvestigation = asyncHandler(async (req, res) => {
  const investigation = await Investigation.findById(req.params.id).select('investigationId').lean();
  if (!investigation) throw new ApiError(404, 'Investigation not found.');

  const items = await Feedback.find({ investigation: req.params.id }).sort({ createdAt: -1 }).lean();
  const total = items.length;
  const helpfulCount = items.filter((f) => f.helpful).length;
  const avgRating = total ? Number((items.reduce((s, f) => s + f.rating, 0) / total).toFixed(2)) : 0;

  res.json({
    success: true,
    data: items,
    summary: {
      total,
      helpfulCount,
      helpfulRate: total ? Math.round((helpfulCount / total) * 100) : 0,
      avgRating,
    },
  });
});

exports.createForInvestigation = asyncHandler(async (req, res) => {
  const { data, errors } = validateFeedback(req.body);
  if (errors.length) throw new ApiError(400, 'Validation failed.', errors);

  const investigation = await Investigation.findById(req.params.id).select('investigationId').lean();
  if (!investigation) throw new ApiError(404, 'Investigation not found.');

  const feedback = await Feedback.create({
    ...data,
    investigation: investigation._id,
    investigationId: investigation.investigationId,
    submittedBy: req.user?._id,
    submittedByName: req.user?.name || (typeof req.body.submittedByName === 'string' && req.body.submittedByName.trim().slice(0, 100)) || 'Engineer',
  });

  res.status(201).json({ success: true, data: feedback });
});
