const { ACCURACY_LEVELS } = require('../models/Feedback');

function validateFeedback(body = {}) {
  const errors = [];
  const data = {};

  const rating = Number(body.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    errors.push('Rating must be a whole number from 1 to 5.');
  } else {
    data.rating = rating;
  }

  if (typeof body.helpful !== 'boolean') {
    errors.push('Helpful must be a boolean (true or false).');
  } else {
    data.helpful = body.helpful;
  }

  if (body.accuracy !== undefined && body.accuracy !== '') {
    if (!ACCURACY_LEVELS.includes(body.accuracy)) {
      errors.push(`Accuracy must be one of: ${ACCURACY_LEVELS.join(', ')}.`);
    } else {
      data.accuracy = body.accuracy;
    }
  } else {
    data.accuracy = data.helpful ? 'accurate' : 'inaccurate';
  }

  if (body.selectedRootCause !== undefined) {
    data.selectedRootCause = typeof body.selectedRootCause === 'string'
      ? body.selectedRootCause.trim().slice(0, 500)
      : '';
  }

  if (body.comment !== undefined) {
    data.comment = typeof body.comment === 'string'
      ? body.comment.trim().slice(0, 1500)
      : '';
  }

  return { data, errors };
}

module.exports = { validateFeedback };
