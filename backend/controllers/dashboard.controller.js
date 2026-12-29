const Incident = require('../models/Incident');
const Investigation = require('../models/Investigation');
const Feedback = require('../models/Feedback');
const asyncHandler = require('../middleware/asyncHandler');

// GET /api/dashboard/stats: every number is calculated from the database.
exports.stats = asyncHandler(async (req, res) => {
  const [
    total,
    resolved,
    openOrInProgress,
    sample,
    investigations,
    recentIncidents,
    recentInvestigations,
    latest,
    categoryAgg,
    severityAgg,
    priorityAgg,
    techAgg,
    modeAgg,
    matchStatusAgg,
    trendAgg,
    feedbackAgg,
  ] = await Promise.all([
    Incident.countDocuments(),
    Incident.countDocuments({ status: 'Resolved' }),
    Incident.countDocuments({ status: { $in: ['Open', 'In Progress'] } }),
    Incident.countDocuments({ isSample: true }),
    Investigation.countDocuments(),
    Incident.find().sort({ createdAt: -1, _id: -1 }).limit(5).select('incidentId title category status severity priority createdAt').lean(),
    Investigation.find().sort({ createdAt: -1 }).limit(5).select('investigationId title matchStatus reportMode createdAt').lean(),
    Investigation.findOne().sort({ createdAt: -1 }).lean(),
    Incident.aggregate([{ $group: { _id: '$category', count: { $sum: 1 } } }, { $sort: { count: -1 } }]),
    Incident.aggregate([{ $group: { _id: { $ifNull: ['$severity', 'Medium'] }, count: { $sum: 1 } } }, { $sort: { count: -1 } }]),
    Incident.aggregate([{ $group: { _id: { $ifNull: ['$priority', 'P3'] }, count: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
    Incident.aggregate([
      { $unwind: '$technologies' },
      { $group: { _id: '$technologies', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 8 },
    ]),
    Investigation.aggregate([{ $group: { _id: '$reportMode', count: { $sum: 1 } } }]),
    Investigation.aggregate([{ $group: { _id: '$matchStatus', count: { $sum: 1 } } }]),
    Incident.aggregate([
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m', date: '$createdAt' } },
          incidents: { $sum: 1 },
          resolved: { $sum: { $cond: [{ $eq: ['$status', 'Resolved'] }, 1, 0] } },
        },
      },
      { $sort: { _id: 1 } },
      { $limit: 12 },
    ]),
    Feedback.aggregate([
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          helpfulCount: { $sum: { $cond: ['$helpful', 1, 0] } },
          avgRating: { $avg: '$rating' },
        },
      },
    ]),
  ]);

  const fb = feedbackAgg[0] || { total: 0, helpfulCount: 0, avgRating: 0 };
  const resolutionRate = total > 0 ? Math.round((resolved / total) * 100) : 0;

  res.json({
    success: true,
    data: {
      incidents: { total, resolved, openOrInProgress, sample },
      investigations: { total: investigations },
      recentIncidents,
      recentInvestigations,
      latestInvestigation: latest,
      analytics: {
        resolutionRate,
        byCategory: categoryAgg.map((x) => ({ category: x._id || 'Other', count: x.count })),
        bySeverity: severityAgg.map((x) => ({ severity: x._id || 'Medium', count: x.count })),
        byPriority: priorityAgg.map((x) => ({ priority: x._id || 'P3', count: x.count })),
        topTechnologies: techAgg.map((x) => ({ technology: x._id, count: x.count })),
        investigationsByMode: modeAgg.map((x) => ({ mode: x._id, count: x.count })),
        investigationsByMatchStatus: matchStatusAgg.map((x) => ({ status: x._id, count: x.count })),
        incidentTrend: trendAgg.map((x) => ({ period: x._id, incidents: x.incidents, resolved: x.resolved })),
        feedbackSummary: {
          total: fb.total,
          helpfulCount: fb.helpfulCount,
          helpfulRate: fb.total > 0 ? Math.round((fb.helpfulCount / fb.total) * 100) : 0,
          avgRating: fb.avgRating ? Number(fb.avgRating.toFixed(2)) : 0,
        },
      },
    },
  });
});
