const mongoose = require('mongoose');
const Incident = require('../models/Incident');
const asyncHandler = require('../middleware/asyncHandler');
const { ApiError } = require('../middleware/errorHandler');
const { validateIncident, checkResolved } = require('../validators/incident.validator');
const { findSimilarIncidents } = require('../services/similarity.service');

const PREFIX = { Database: 'DB', 'Backend/API': 'API', Frontend: 'FE', Deployment: 'DEP', Networking: 'NET', Performance: 'PERF', Other: 'GEN' };
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const SORT_OPTIONS = {
  newest: { createdAt: -1, _id: -1 },
  oldest: { createdAt: 1, _id: 1 },
  title: { title: 1, _id: -1 },
  status: { status: 1, createdAt: -1 },
  severity: { severity: 1, createdAt: -1 },
};

/** Next human-readable ID for a category, e.g. INC-DB-037. */
async function nextIncidentId(category) {
  const prefix = PREFIX[category] || 'GEN';
  const existing = await Incident.find({ incidentId: new RegExp(`^INC-${prefix}-\\d+$`) }).select('incidentId').lean();
  const max = existing.reduce((m, i) => Math.max(m, Number(i.incidentId.split('-')[2])), 0);
  return `INC-${prefix}-${String(max + 1).padStart(3, '0')}`;
}

exports.list = asyncHandler(async (req, res) => {
  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 10, 1), 50);
  const filter = {};
  if (req.query.category) filter.category = req.query.category;
  if (req.query.status) filter.status = req.query.status;
  if (req.query.severity) filter.severity = req.query.severity;
  if (req.query.priority) filter.priority = req.query.priority;
  if (req.query.isSample === 'true' || req.query.isSample === 'false') {
    filter.isSample = req.query.isSample === 'true';
  }
  if (req.query.technology && String(req.query.technology).trim()) {
    filter.technologies = new RegExp(escapeRegex(String(req.query.technology).trim()), 'i');
  }
  if (req.query.dateFrom || req.query.dateTo) {
    filter.createdAt = {};
    if (req.query.dateFrom) {
      const from = new Date(req.query.dateFrom);
      if (!Number.isNaN(from.getTime())) filter.createdAt.$gte = from;
    }
    if (req.query.dateTo) {
      const to = new Date(req.query.dateTo);
      if (!Number.isNaN(to.getTime())) {
        to.setHours(23, 59, 59, 999);
        filter.createdAt.$lte = to;
      }
    }
    if (Object.keys(filter.createdAt).length === 0) delete filter.createdAt;
  }
  if (req.query.q && String(req.query.q).trim()) {
    const rx = new RegExp(escapeRegex(String(req.query.q).trim()), 'i');
    filter.$or = [
      { title: rx },
      { description: rx },
      { incidentId: rx },
      { technologies: rx },
      { category: rx },
      { errorMessage: rx },
      { rootCause: rx },
    ];
  }
  const sort = SORT_OPTIONS[req.query.sortBy] || SORT_OPTIONS.newest;
  const [items, total] = await Promise.all([
    Incident.find(filter).sort(sort).skip((page - 1) * limit).limit(limit).lean(),
    Incident.countDocuments(filter),
  ]);
  res.json({ success: true, data: items, meta: { page, limit, total, totalPages: Math.max(Math.ceil(total / limit), 1) } });
});

exports.getOne = asyncHandler(async (req, res) => {
  const incident = await Incident.findById(req.params.id).lean();
  if (!incident) throw new ApiError(404, 'Incident not found.');
  res.json({ success: true, data: incident });
});

exports.create = asyncHandler(async (req, res) => {
  const { data, errors } = validateIncident(req.body);
  data.status = data.status || 'Open';
  errors.push(...checkResolved(data));
  if (errors.length) throw new ApiError(400, 'Validation failed.', errors);
  data.incidentId = data.incidentId || (await nextIncidentId(data.category));
  if (req.user?._id) data.createdBy = req.user._id;
  const incident = await Incident.create(data);
  res.status(201).json({ success: true, data: incident });
});

exports.update = asyncHandler(async (req, res) => {
  const { data, errors } = validateIncident(req.body, { partial: true });
  const incident = await Incident.findById(req.params.id);
  if (!incident) throw new ApiError(404, 'Incident not found.');
  errors.push(...checkResolved({ ...incident.toObject(), ...data }));
  if (errors.length) throw new ApiError(400, 'Validation failed.', errors);
  incident.set(data);
  await incident.save();
  res.json({ success: true, data: incident });
});

exports.remove = asyncHandler(async (req, res) => {
  const incident = await Incident.findByIdAndDelete(req.params.id);
  if (!incident) throw new ApiError(404, 'Incident not found.');
  res.json({ success: true, data: { _id: incident._id, incidentId: incident.incidentId } });
});

/** POST /api/incidents/check-duplicates: check whether a draft incident resembles existing records. */
exports.checkDuplicates = asyncHandler(async (req, res) => {
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
  if (title.length < 3 && description.length < 10) {
    throw new ApiError(400, 'Provide at least a title (3+ chars) or description (10+ chars) to check for duplicates.');
  }

  const thresholdRaw = req.body?.threshold === undefined ? 30 : Number(req.body.threshold);
  const threshold = Number.isFinite(thresholdRaw) && thresholdRaw >= 0 && thresholdRaw <= 100 ? thresholdRaw : 30;

  const query = {};
  if (req.body?.excludeId && mongoose.isValidObjectId(req.body.excludeId)) {
    query._id = { $ne: req.body.excludeId };
  }

  const corpus = await Incident.find(query).lean();
  const submission = {
    title,
    description,
    category: typeof req.body?.category === 'string' ? req.body.category : '',
    technologies: Array.isArray(req.body?.technologies)
      ? req.body.technologies
      : typeof req.body?.technologies === 'string'
        ? req.body.technologies.split(',').map((t) => t.trim()).filter(Boolean)
        : [],
    errorMessage: typeof req.body?.errorMessage === 'string' ? req.body.errorMessage : '',
  };

  const analysis = findSimilarIncidents(submission, corpus, { threshold, limit: 5 });
  const matches = analysis.matches.map(({ incident, score, matchedTerms }) => ({
    _id: incident._id,
    incidentId: incident.incidentId,
    title: incident.title,
    category: incident.category,
    status: incident.status,
    severity: incident.severity || 'Medium',
    priority: incident.priority || 'P3',
    score,
    matchedTerms,
  }));

  res.json({
    success: true,
    data: {
      hasDuplicates: matches.length > 0,
      threshold,
      status: analysis.status,
      matches,
    },
  });
});
