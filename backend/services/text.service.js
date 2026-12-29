/**
 * Text preprocessing for the matching engine.
 * Pipeline: normalize -> tokenize -> remove stop words -> light stemming.
 * Everything here is deterministic and dependency-free so it is easy to test and explain.
 */

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'if', 'in', 'on', 'at', 'to', 'of', 'for', 'with', 'from', 'by',
  'is', 'are', 'was', 'were', 'be', 'been', 'being', 'it', 'its', 'this', 'that', 'these', 'those', 'as',
  'not', 'no', 'we', 'our', 'they', 'them', 'there', 'then', 'than', 'when', 'after', 'before', 'while',
  'which', 'what', 'why', 'how', 'has', 'have', 'had', 'do', 'does', 'did', 'can', 'cannot', 'could',
  'would', 'should', 'will', 'also', 'still', 'some', 'all', 'any', 'again', 'into', 'very', 'just', 'get',
  'gets', 'getting', 'got', 'now', 'new', 'only', 'so', 'up', 'out', 'over', 'about', 'because', 'since',
]);

// Small, documented synonym table. Applied before stemming.
const ALIASES = {
  mongo: 'mongodb', db: 'database', postgresql: 'postgres', psql: 'postgres', k8s: 'kubernetes',
  env: 'environment', ssl: 'tls', cert: 'certificate',
  js: 'javascript', ts: 'typescript', py: 'python', node: 'nodejs',
  conn: 'connect', err: 'error', perm: 'permission', perms: 'permission',
  unable: 'cannot',
};

// Words that share a prefix are mapped to one canonical stem.
const CANONICAL_PREFIXES = [
  [/^connect/, 'connect'],
  [/^config/, 'config'],
  [/^authenticat/, 'auth'],
  [/^authoriz/, 'auth'],
  [/^deploy/, 'deploy'],
  [/^fail/, 'fail'],
  [/^perform/, 'perform'],
];

/** Lowercase, replace punctuation/underscores with spaces, collapse whitespace. */
function normalize(text) {
  if (text === null || text === undefined) return '';
  return String(text)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** A deliberately small suffix-stripper (not a full Porter stemmer). */
function stem(token) {
  for (const [pattern, canonical] of CANONICAL_PREFIXES) {
    if (pattern.test(token)) return canonical;
  }
  if (token.length <= 3 || /^\d+$/.test(token)) return token;
  if (token.endsWith('ies') && token.length > 4) return `${token.slice(0, -3)}y`;
  if (/(sses|shes|ches|xes|zes)$/.test(token)) return token.slice(0, -2);
  for (const suffix of ['ments', 'ment', 'ions', 'ion', 'ing', 'ed']) {
    if (token.endsWith(suffix) && token.length - suffix.length >= 4) return token.slice(0, -suffix.length);
  }
  if (token.endsWith('s') && !/(ss|us|is)$/.test(token)) return token.slice(0, -1);
  return token;
}

/**
 * Convert free text into a list of meaningful tokens.
 * @param {string} text
 * @param {{removeStopWords?: boolean, useStemming?: boolean}} [options]
 * @returns {string[]}
 */
function tokenize(text, { removeStopWords = true, useStemming = true } = {}) {
  const normalized = normalize(text);
  if (!normalized) return [];
  const tokens = [];
  for (const raw of normalized.split(' ')) {
    if (raw.length < 2) continue; // drop single characters
    if (removeStopWords && STOP_WORDS.has(raw)) continue;
    const word = ALIASES[raw] || raw;
    tokens.push(useStemming ? stem(word) : word);
  }
  return tokens;
}

/** Stem for a single raw word, using the same alias + stem rules as tokenize(). */
function stemOf(raw) {
  return stem(ALIASES[raw] || raw);
}

module.exports = { STOP_WORDS, ALIASES, normalize, stem, stemOf, tokenize };
