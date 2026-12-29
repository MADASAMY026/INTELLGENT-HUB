const crypto = require('crypto');
const Incident = require('../models/Incident');
const Investigation = require('../models/Investigation');
const config = require('../config/env');
const asyncHandler = require('../middleware/asyncHandler');
const { ApiError } = require('../middleware/errorHandler');
const { validateSubmission } = require('../validators/incident.validator');
const { findSimilarIncidents } = require('../services/similarity.service');
const { generateReport } = require('../services/report.service');
const { generateInvestigationPdf } = require('../services/pdf.service');

const newInvestigationId = () => `INV-${Date.now().toString(36).toUpperCase()}${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

// POST /api/incidents/analyze: match, build the report, save the investigation.
exports.analyze = asyncHandler(async (req, res) => {
  const { data: submission, threshold, errors } = validateSubmission(req.body);
  if (errors.length) throw new ApiError(400, 'Validation failed.', errors);

  // Only resolved incidents have a verified root cause, so only they are used as evidence.
  const corpus = await Incident.find({ status: 'Resolved' }).lean();
  const analysis = findSimilarIncidents(submission, corpus, {
    threshold: threshold ?? config.match.threshold,
    highThreshold: config.match.highRelevanceThreshold,
    mediumThreshold: config.match.mediumRelevanceThreshold,
    limit: config.match.limit,
  });

  const investigationId = newInvestigationId();
  const report = await generateReport(submission, analysis, investigationId);

  const investigation = await Investigation.create({
    investigationId,
    ...submission,
    matchStatus: analysis.status,
    threshold: analysis.threshold,
    matchedIncidents: analysis.matches.map(({ incident, score, relevance, matchedTerms }) => ({
      incident: incident._id, incidentId: incident.incidentId, title: incident.title, score, relevance,
      rootCause: incident.rootCause, resolution: incident.resolution, matchedTerms,
    })),
    possibleRootCauses: report.reportData.possibleRootCauses,
    recommendedChecks: report.reportData.recommendedChecks,
    correctiveActions: report.reportData.correctiveMeasures,
    generatedReport: report.generatedReport,
    reportData: report.reportData,
    reportMode: report.reportMode,
    reportNote: report.reportNote,
  });

  res.status(201).json({ success: true, data: investigation });
});

exports.list = asyncHandler(async (req, res) => {
  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 10, 1), 50);
  const filter = {};
  if (req.query.category) filter.category = req.query.category;
  if (req.query.reportMode) filter.reportMode = req.query.reportMode;
  if (req.query.matchStatus) filter.matchStatus = req.query.matchStatus;
  if (req.query.q && String(req.query.q).trim()) {
    const safe = String(req.query.q).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const rx = new RegExp(safe, 'i');
    filter.$or = [{ title: rx }, { investigationId: rx }, { description: rx }];
  }
  const [items, total] = await Promise.all([
    Investigation.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit)
      .select('investigationId title category severity priority technologies matchStatus reportMode createdAt matchedIncidents.incidentId matchedIncidents.score').lean(),
    Investigation.countDocuments(filter),
  ]);
  res.json({ success: true, data: items, meta: { page, limit, total, totalPages: Math.max(Math.ceil(total / limit), 1) } });
});

exports.getOne = asyncHandler(async (req, res) => {
  const investigation = await Investigation.findById(req.params.id).lean();
  if (!investigation) throw new ApiError(404, 'Investigation not found.');
  res.json({ success: true, data: investigation });
});

exports.downloadPdf = asyncHandler(async (req, res) => {
  const investigation = await Investigation.findById(req.params.id).lean();
  if (!investigation) throw new ApiError(404, 'Investigation not found.');

  const pdfBuffer = await generateInvestigationPdf(investigation);
  const safeId = String(investigation.investigationId || investigation._id).replace(/[^a-zA-Z0-9_-]/g, '');
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="investigation-${safeId}.pdf"`);
  res.setHeader('Content-Length', pdfBuffer.length);
  res.send(pdfBuffer);
});
