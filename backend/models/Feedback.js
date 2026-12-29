const mongoose = require('mongoose');

const ACCURACY_LEVELS = ['accurate', 'partially_accurate', 'inaccurate'];

const feedbackSchema = new mongoose.Schema(
  {
    investigation: { type: mongoose.Schema.Types.ObjectId, ref: 'Investigation', required: true, index: true },
    investigationId: { type: String, required: true, trim: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    helpful: { type: Boolean, required: true },
    accuracy: { type: String, enum: ACCURACY_LEVELS, default: 'accurate' },
    selectedRootCause: { type: String, default: '', trim: true, maxlength: 500 },
    comment: { type: String, default: '', trim: true, maxlength: 1500 },
    submittedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    submittedByName: { type: String, default: 'Engineer', trim: true, maxlength: 100 },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Feedback', feedbackSchema);
module.exports.ACCURACY_LEVELS = ACCURACY_LEVELS;
