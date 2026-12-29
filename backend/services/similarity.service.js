/**
 * Transparent text-matching engine: TF-IDF vectors + cosine similarity.
 *
 * Field weighting (documented, see FIELD_WEIGHTS): each token's count is multiplied by the
 * weight of the field it appears in, so a word in the title counts 3x as much as the same
 * word in the description. We then use sublinear TF (1 + ln(count)) and smoothed IDF
 * (ln((N + 1) / (df + 1)) + 1) over the historical corpus.
 *
 * The score is a TEXT SIMILARITY ESTIMATE from 0 to 100. It is not proof of a shared root cause.
 */
const { tokenize, normalize, stemOf } = require('./text.service');
const { buildSemanticVector, semanticSimilarity, extractHttpStatusCodes, checkTechnicalCompatibility } = require('./semantic.service');

const FIELD_WEIGHTS = { title: 3, errorMessage: 5, category: 0.5, technologies: 2.5, description: 1, rootCause: 1.5 };
const DEFAULT_TFIDF_WEIGHT = 0.65;
const DEFAULT_SEMANTIC_WEIGHT = 0.35;
const DEFAULT_THRESHOLD = 20;
const DEFAULT_HIGH_THRESHOLD = 60;
const DEFAULT_MEDIUM_THRESHOLD = 30;
const DEFAULT_LIMIT = 5;
const MIN_QUERY_TOKENS = 3;

/** Classify a 0-100 similarity score into High, Medium, or Low relevance. */
function classifyRelevance(score, { high = DEFAULT_HIGH_THRESHOLD, medium = DEFAULT_MEDIUM_THRESHOLD } = {}) {
  if (score >= high) return 'High';
  if (score >= medium) return 'Medium';
  return 'Low';
}

/** Weighted term counts for one incident-like object. Returns Map<token, weightedCount>. */
function weightedTermCounts(doc = {}) {
  const fields = {
    title: doc.title,
    errorMessage: doc.errorMessage,
    category: doc.category,
    technologies: Array.isArray(doc.technologies) ? doc.technologies.join(' ') : doc.technologies,
    description: doc.description,
    rootCause: doc.rootCause,
  };
  const counts = new Map();
  for (const [field, weight] of Object.entries(FIELD_WEIGHTS)) {
    for (const token of tokenize(fields[field])) {
      counts.set(token, (counts.get(token) || 0) + weight);
    }
  }
  return counts;
}

function idfFor(term, df, size) {
  return Math.log((size + 1) / ((df.get(term) || 0) + 1)) + 1;
}

/** Turn weighted counts into a TF-IDF vector and its Euclidean norm. */
function toVector(counts, df, size) {
  const vector = new Map();
  let sumSquares = 0;
  for (const [term, count] of counts) {
    const weight = (1 + Math.log(count)) * idfFor(term, df, size);
    vector.set(term, weight);
    sumSquares += weight * weight;
  }
  return { vector, norm: Math.sqrt(sumSquares) };
}

/** Build the document-frequency table for a corpus. */
function buildCorpusStats(corpus) {
  const df = new Map();
  const countsList = corpus.map((incident) => weightedTermCounts(incident));
  for (const counts of countsList) {
    for (const term of counts.keys()) df.set(term, (df.get(term) || 0) + 1);
  }
  return { df, countsList, size: corpus.length };
}

/** Cosine similarity of two {vector, norm} objects. Returns a value from 0 to 1. */
function cosineSimilarity(a, b) {
  if (!a.norm || !b.norm) return 0;
  const [small, large] = a.vector.size <= b.vector.size ? [a, b] : [b, a];
  let dot = 0;
  for (const [term, weight] of small.vector) {
    const other = large.vector.get(term);
    if (other) dot += weight * other;
  }
  return dot / (a.norm * b.norm);
}

/** Map each stem to a readable word from the query, so the UI shows "application" instead of "applicat". */
function displayWords(query) {
  const map = new Map();
  const text = [query?.title, query?.description, query?.errorMessage, query?.category, Array.isArray(query?.technologies) ? query.technologies.join(' ') : query?.technologies].join(' ');
  for (const raw of normalize(text).split(' ')) {
    const key = stemOf(raw);
    if (raw.length > 1 && !map.has(key)) map.set(key, raw);
  }
  return map;
}

/** The shared terms that contributed most to the score (for transparency in the UI). */
function topSharedTerms(a, b, count = 5) {
  const shared = [];
  for (const [term, weight] of a.vector) {
    const other = b.vector.get(term);
    if (other) shared.push([term, weight * other]);
  }
  return shared.sort((x, y) => y[1] - x[1]).slice(0, count).map(([term]) => term);
}

/**
 * Rank historical incidents against a newly reported issue.
 * @param {object} query   {title, description, category, technologies, errorMessage}
 * @param {object[]} corpus eligible historical incidents (the caller filters to Resolved)
 * @param {{threshold?: number, limit?: number}} [options]
 * @returns {{status: string, threshold: number, corpusSize: number, matches: {incident: object, score: number, matchedTerms: string[]}[]}}
 */
function findSimilarIncidents(query, corpus, options = {}) {
  const threshold = Number.isFinite(options.threshold) ? options.threshold : DEFAULT_THRESHOLD;
  const highThreshold = Number.isFinite(options.highThreshold) ? options.highThreshold : DEFAULT_HIGH_THRESHOLD;
  const mediumThreshold = Number.isFinite(options.mediumThreshold) ? options.mediumThreshold : DEFAULT_MEDIUM_THRESHOLD;
  const limit = Number.isFinite(options.limit) && options.limit > 0 ? options.limit : DEFAULT_LIMIT;

  const queryCounts = weightedTermCounts(query);
  // Use the description/title tokens only to judge whether the input is long enough.
  const contentTokens = tokenize(`${query?.title || ''} ${query?.description || ''} ${query?.errorMessage || ''}`);
  if (contentTokens.length < MIN_QUERY_TOKENS) {
    return { status: 'insufficient_input', threshold, corpusSize: corpus?.length || 0, matches: [] };
  }
  if (!Array.isArray(corpus) || corpus.length === 0) {
    return { status: 'empty_repository', threshold, corpusSize: 0, matches: [] };
  }

  const { df, countsList, size } = buildCorpusStats(corpus);
  const q = toVector(queryCounts, df, size);
  const qSemantic = buildSemanticVector(query);
  const qHttpCodes = extractHttpStatusCodes(query);
  const words = displayWords(query);

  const tfidfWeight = Number.isFinite(options.tfidfWeight) ? options.tfidfWeight : DEFAULT_TFIDF_WEIGHT;
  const semanticWeight = Number.isFinite(options.semanticWeight) ? options.semanticWeight : DEFAULT_SEMANTIC_WEIGHT;

  const scored = corpus.map((incident, i) => {
    const d = toVector(countsList[i], df, size);
    const dSemantic = buildSemanticVector(incident);
    const dHttpCodes = extractHttpStatusCodes(incident);
    const compat = checkTechnicalCompatibility(qSemantic, dSemantic, qHttpCodes, dHttpCodes);
    const tfidf = cosineSimilarity(q, d);
    const semantic = semanticSimilarity(qSemantic, dSemantic);
    const hybrid = (tfidfWeight * tfidf + semanticWeight * semantic) * compat.httpCompat.factor;
    const score = Math.round(Math.min(Math.max(hybrid, 0), 1) * 1000) / 10; // 0-100, one decimal
    return {
      incident,
      score,
      compatible: compat.compatible,
      relevance: classifyRelevance(score, { high: highThreshold, medium: mediumThreshold }),
      httpConflict: compat.httpCompat.conflict,
      tfidfScore: Math.round(Math.min(Math.max(tfidf, 0), 1) * 1000) / 10,
      semanticScore: Math.round(Math.min(Math.max(semantic, 0), 1) * 1000) / 10,
      matchedTerms: topSharedTerms(q, d).map((t) => words.get(t) || t),
    };
  });

  const matches = scored
    .filter((m) => m.compatible && m.score > 0 && m.score >= threshold)
    .sort((x, y) => y.score - x.score || String(x.incident.incidentId).localeCompare(String(y.incident.incidentId)))
    .slice(0, limit);

  return {
    status: matches.length ? 'matches_found' : 'no_useful_matches',
    threshold,
    relevanceThresholds: { high: highThreshold, medium: mediumThreshold },
    corpusSize: size,
    matches,
  };
}

module.exports = {
  FIELD_WEIGHTS, DEFAULT_THRESHOLD, DEFAULT_HIGH_THRESHOLD, DEFAULT_MEDIUM_THRESHOLD, DEFAULT_LIMIT, MIN_QUERY_TOKENS,
  classifyRelevance, weightedTermCounts, cosineSimilarity, findSimilarIncidents,
};
