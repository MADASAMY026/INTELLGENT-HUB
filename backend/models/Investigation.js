const mongoose = require('mongoose');

const matchedIncidentSchema = new mongoose.Schema(
  {
    incident: { type: mongoose.Schema.Types.ObjectId, ref: 'Incident' },
    // Snapshot fields keep the report readable even if the incident is later edited or deleted.
    incidentId: String,
    title: String,
    score: Number, // text-similarity estimate, 0-100
    relevance: String, // High, Medium, or Low
    rootCause: String,
    resolution: String,
    matchedTerms: [String],
  },
  { _id: false }
);

const investigationSchema = new mongoose.Schema(
  {
    investigationId: { type: String, required: true, unique: true },
    title: { type: String, required: true },
    description: { type: String, required: true },
    category: { type: String, required: true },
    severity: { type: String, default: 'Medium' },
    priority: { type: String, default: 'P3' },
    technologies: { type: [String], default: [] },
    errorMessage: { type: String, default: '' },
    matchStatus: {
      type: String,
      enum: ['matches_found', 'no_useful_matches', 'insufficient_input', 'empty_repository'],
      required: true,
    },
    threshold: Number,
    matchedIncidents: { type: [matchedIncidentSchema], default: [] },
    possibleRootCauses: { type: [mongoose.Schema.Types.Mixed], default: [] },
    recommendedChecks: { type: [mongoose.Schema.Types.Mixed], default: [] },
    correctiveActions: { type: [mongoose.Schema.Types.Mixed], default: [] },
    generatedReport: { type: String, required: true }, // plain-text/markdown version
    reportData: { type: mongoose.Schema.Types.Mixed }, // structured version used by the UI
    reportMode: { type: String, enum: ['AI', 'Template'], required: true },
    reportNote: { type: String, default: '' },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

module.exports = mongoose.model('Investigation', investigationSchema);
