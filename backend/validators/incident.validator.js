const { CATEGORIES, STATUSES, SEVERITIES, PRIORITIES } = require('../models/Incident');

const asList = (value) => {
  if (Array.isArray(value)) return value.map((v) => String(v).trim()).filter(Boolean);
  if (typeof value === 'string') return value.split(',').map((v) => v.trim()).filter(Boolean);
  return [];
};
const asText = (value) => (typeof value === 'string' ? value.trim() : '');

/** Validate and clean an incident payload. `partial` allows updates that send only some fields. */
function validateIncident(body = {}, { partial = false } = {}) {
  const errors = [];
  const data = {};
  const has = (k) => body[k] !== undefined;

  if (!partial || has('title')) {
    data.title = asText(body.title);
    if (data.title.length < 5 || data.title.length > 200) errors.push('Title must be 5 to 200 characters.');
  }
  if (!partial || has('description')) {
    data.description = asText(body.description);
    if (data.description.length < 20 || data.description.length > 5000) errors.push('Description must be 20 to 5000 characters.');
  }
  if (!partial || has('category')) {
    data.category = body.category;
    if (!CATEGORIES.includes(data.category)) errors.push(`Category must be one of: ${CATEGORIES.join(', ')}.`);
  }
  if (has('technologies')) data.technologies = asList(body.technologies);
  else if (!partial) data.technologies = [];
  if (has('errorMessage')) data.errorMessage = asText(body.errorMessage).slice(0, 3000);
  if (has('rootCause')) data.rootCause = asText(body.rootCause);
  if (has('resolution')) data.resolution = asText(body.resolution);
  if (has('correctiveMeasures')) data.correctiveMeasures = asList(Array.isArray(body.correctiveMeasures) ? body.correctiveMeasures : String(body.correctiveMeasures).split('\n'));
  if (has('status')) {
    data.status = body.status;
    if (!STATUSES.includes(data.status)) errors.push(`Status must be one of: ${STATUSES.join(', ')}.`);
  }
  if (has('severity') && body.severity !== '') {
    data.severity = body.severity;
    if (!SEVERITIES.includes(data.severity)) errors.push(`Severity must be one of: ${SEVERITIES.join(', ')}.`);
  }
  if (has('priority') && body.priority !== '') {
    data.priority = body.priority;
    if (!PRIORITIES.includes(data.priority)) errors.push(`Priority must be one of: ${PRIORITIES.join(', ')}.`);
  }
  if (has('incidentId')) data.incidentId = asText(body.incidentId).toUpperCase();
  return { data, errors };
}

/** A resolved incident needs a root cause and a resolution so it can serve as evidence. */
function checkResolved(merged) {
  const errors = [];
  if (merged.status === 'Resolved') {
    if (!merged.rootCause) errors.push('A resolved incident needs a root cause.');
    if (!merged.resolution) errors.push('A resolved incident needs a resolution.');
  }
  return errors;
}

const CONTRADICTION_GROUPS = [
  { label: 'rate limiting (HTTP 429)', pattern: /\b(429|too many requests|rate limit|rate limiting)\b/i },
  { label: 'database connection failure (ECONNREFUSED/MongoDB)', pattern: /\b(econnrefused|mongoserverselectionerror|27017|database connection refused)\b/i },
  { label: 'payload size limit (HTTP 413)', pattern: /\b(413|payload too large|entity too large)\b/i },
  { label: 'SSL/TLS certificate error', pattern: /\b(cert_has_expired|expired certificate|err_tls_cert)\b/i },
];

/** Detect obvious contradictions between title/description and errorMessage. */
function detectSubmissionContradiction(submission) {
  const err = asText(submission.errorMessage);
  if (!err) return null;
  const text = `${asText(submission.title)} ${asText(submission.description)}`;
  const textMatches = CONTRADICTION_GROUPS.filter((g) => g.pattern.test(text));
  const errMatches = CONTRADICTION_GROUPS.filter((g) => g.pattern.test(err));

  if (textMatches.length === 1 && errMatches.length === 1 && textMatches[0].label !== errMatches[0].label) {
    return `Submitted title/description mentions ${textMatches[0].label}, but the error message indicates ${errMatches[0].label}. Verify that all fields belong to the same incident.`;
  }
  return null;
}

/** Validate a new issue submitted for investigation. */
function validateSubmission(body = {}) {
  const { data, errors } = validateIncident(body);
  const out = { ...data, errorMessage: data.errorMessage || '' };
  const threshold = body.threshold === undefined || body.threshold === '' ? undefined : Number(body.threshold);
  if (threshold !== undefined && (!Number.isFinite(threshold) || threshold < 0 || threshold > 100)) errors.push('Threshold must be a number from 0 to 100.');
  const contradiction = detectSubmissionContradiction(out);
  if (contradiction) errors.push(contradiction);
  return { data: out, threshold, errors };
}

module.exports = { validateIncident, checkResolved, validateSubmission, detectSubmissionContradiction };
