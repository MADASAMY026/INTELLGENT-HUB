const mongoose = require('mongoose');

const CATEGORIES = ['Database', 'Backend/API', 'Frontend', 'Deployment', 'Networking', 'Performance', 'Other'];
const STATUSES = ['Open', 'In Progress', 'Resolved'];
const SEVERITIES = ['Critical', 'High', 'Medium', 'Low'];
const PRIORITIES = ['P1', 'P2', 'P3', 'P4'];

const incidentSchema = new mongoose.Schema(
  {
    incidentId: { type: String, required: true, unique: true, trim: true, uppercase: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, required: true, trim: true, maxlength: 5000 },
    category: { type: String, required: true, enum: CATEGORIES },
    severity: { type: String, enum: SEVERITIES, default: 'Medium' },
    priority: { type: String, enum: PRIORITIES, default: 'P3' },
    technologies: { type: [String], default: [] },
    errorMessage: { type: String, default: '', trim: true, maxlength: 3000 },
    rootCause: { type: String, default: '', trim: true, maxlength: 3000 },
    correctiveMeasures: { type: [String], default: [] },
    resolution: { type: String, default: '', trim: true, maxlength: 3000 },
    status: { type: String, enum: STATUSES, default: 'Open' },
    // true for demonstration records created by the seed script
    isSample: { type: Boolean, default: false },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

incidentSchema.index({ status: 1, category: 1, severity: 1, priority: 1 });

module.exports = mongoose.model('Incident', incidentSchema);
module.exports.CATEGORIES = CATEGORIES;
module.exports.STATUSES = STATUSES;
module.exports.SEVERITIES = SEVERITIES;
module.exports.PRIORITIES = PRIORITIES;
