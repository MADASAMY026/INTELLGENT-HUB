/**
 * Lightweight, deterministic semantic concept embedding service.
 *
 * Maps technical incident text onto L2-normalized semantic concept vectors
 * (e.g., rate_limiting, payload_size, memory_exhaustion, database_connection, auth_failure)
 * and detects HTTP status code compatibility so technically unrelated incidents
 * (such as HTTP 429 vs HTTP 413) are not conflated.
 */
const { normalize } = require('./text.service');

const SEMANTIC_CONCEPTS = {
  rate_limiting: [
    '429', 'too many requests', 'rate limit', 'rate limiting', 'throttling',
    'throttled', 'quota exceeded', 'request limit', 'burst limit',
  ],
  payload_size: [
    '413', 'payload too large', 'entity too large', 'request entity too large',
    'file size', 'upload limit', 'max body size', 'body size limit', 'client_max_body_size',
  ],
  memory_exhaustion: [
    'oom', 'oomkilled', 'out of memory', 'ran out of memory', 'memory exhaustion',
    'memory leak', 'heap', 'heap limit', 'allocation failed', 'ram', 'garbage collection',
    'gc pause', 'sigkill', 'exit code 137',
  ],
  database_connection: [
    'mongodb', 'postgres', 'mysql', 'redis', 'database', 'econnrefused',
    'connection refused', 'connection string', 'pool exhausted', 'too many connections',
    'mongoose', '27017', '5432', '3306', '6379', 'replica set',
  ],
  database_auth: [
    'authentication failed', 'auth failed', 'bad auth', 'password authentication failed',
    'access denied for user', 'sasl', 'scram', 'invalid db credentials',
  ],
  network_timeout: [
    'timeout', 'timed out', 'etimedout', 'econnreset', 'connection reset',
    'socket hang up', 'unreachable', 'enetunreach', '504', 'gateway timeout',
    'firewall', 'security group', 'network restriction', 'latency',
  ],
  auth_failure: [
    'unauthorized', '401', '403', 'forbidden', 'jwt', 'token expired',
    'invalid token', 'authentication', 'authorization', 'login failed',
    'credentials', 'oauth', 'session', 'access denied', 'permission denied',
  ],
  cors_browser: [
    'cors', 'access control allow origin', 'preflight', 'blocked by cors',
    'cross origin', 'csp', 'content security policy',
  ],
  mixed_content: [
    'mixed content', 'insecure request', 'http on https', 'blocked loading mixed',
  ],
  cdn_caching: [
    'cdn', 'cache', 'caching', 'stale cache', 'cache control', 'cloudfront',
    'cloudflare', 'invalidation', 'cache hit', 'cache miss', 'ttl',
  ],
  node_version_compat: [
    'node version', 'nodejs version', 'nvm', 'unsupported engine', 'engines',
    'version mismatch', 'node 16', 'node 18', 'node 20', 'node 22', 'syntaxerror',
  ],
  gateway_error: [
    '502', '503', '504', 'bad gateway', 'service unavailable',
    'gateway timeout', 'upstream prematurely closed', 'upstream',
  ],
  server_error_500: [
    '500', 'internal server error', 'unhandled rejection', 'uncaught exception',
    'crash', 'crashed', 'process exited',
  ],
  deployment_config: [
    'deploy', 'deployment', 'environment variable', 'env', 'missing key',
    'misconfigured', 'configuration', 'docker', 'container', 'kubernetes', 'pod', 'build failed',
  ],
  ssl_tls: [
    'ssl', 'tls', 'certificate', 'cert', 'expired certificate', 'self signed',
    'https', 'handshake', 'err_tls_cert_altname_invalid', 'cert_has_expired',
  ],
  performance_cpu: [
    'slow', 'high cpu', 'cpu usage', '100 cpu', 'event loop', 'blocked',
    'bottleneck', 'high load', 'unresponsive',
  ],
  disk_storage: [
    'disk full', 'enospc', 'no space left', 'storage', 'volume', 'disk usage', 'inode',
  ],
  dns_resolution: [
    'dns', 'enotfound', 'getaddrinfo', 'name resolution', 'nxdomain', 'hostname',
  ],
  frontend_ui: [
    'react', 'hydration', 'render', 'rendering', 'layout', 'css', 'dom',
    'white screen', 'blank page', 'bundle', 'vite', 'webpack', 'typeerror',
    'cannot read properties', 'undefined', 'hook', 'state',
  ],
  database_query: [
    'slow query', 'missing index', 'collection scan', 'deadlock', 'lock timeout',
    'migration', 'schema', 'duplicate key', 'e11000', 'transaction',
  ],
};

const CONCEPT_NAMES = Object.keys(SEMANTIC_CONCEPTS);

const HTTP_CODE_RE = /\b(400|401|403|404|408|409|413|415|422|429|500|502|503|504)\b/g;

const HTTP_CODE_GROUPS = {
  400: 'client_bad_request',
  401: 'auth',
  403: 'auth',
  404: 'not_found',
  408: 'timeout',
  409: 'conflict',
  413: 'payload_size',
  415: 'media_type',
  422: 'validation',
  429: 'rate_limit',
  500: 'server_error',
  502: 'gateway',
  503: 'gateway',
  504: 'gateway',
};

/** Extract distinct HTTP status codes mentioned in title, errorMessage, or description. */
function extractHttpStatusCodes(doc = {}) {
  const raw = [doc.title, doc.errorMessage, doc.description].filter(Boolean).join(' ');
  const matches = raw.match(HTTP_CODE_RE) || [];
  return [...new Set(matches)];
}

/**
 * Evaluate HTTP status code compatibility between query and candidate incident.
 * Returns { factor: number, conflict: boolean, exactMatch: boolean }.
 * - Conflicting HTTP codes (e.g. 429 vs 413) receive factor 0.25 (penalized).
 * - Exact matching HTTP codes receive factor 1.0 and exactMatch=true.
 */
function httpStatusCompatibility(codesA, codesB) {
  if (!codesA.length || !codesB.length) {
    return { factor: 1, conflict: false, exactMatch: false };
  }
  const setB = new Set(codesB);
  if (codesA.some((c) => setB.has(c))) {
    return { factor: 1, conflict: false, exactMatch: true };
  }
  const groupsA = new Set(codesA.map((c) => HTTP_CODE_GROUPS[c] || c));
  const groupsB = new Set(codesB.map((c) => HTTP_CODE_GROUPS[c] || c));
  for (const g of groupsA) {
    if (groupsB.has(g)) {
      return { factor: 0.85, conflict: false, exactMatch: false };
    }
  }
  return { factor: 0.25, conflict: true, exactMatch: false };
}

/**
 * Build an L2-normalized semantic concept vector for an incident-like object.
 * Emphasizes technical symptoms, title, and errorMessage over generic category names.
 * @param {object} doc
 * @returns {{ vector: Map<string, number>, norm: number }}
 */
function buildSemanticVector(doc = {}) {
  const rawText = [
    doc.title,
    doc.errorMessage,
    doc.errorMessage, // double-weight error message signals in semantic vector
    doc.description,
    Array.isArray(doc.technologies) ? doc.technologies.join(' ') : doc.technologies,
  ]
    .filter(Boolean)
    .join(' ');

  const text = ` ${normalize(rawText)} `;
  if (!text.trim()) return { vector: new Map(), norm: 0 };

  const vector = new Map();
  let sumSquares = 0;

  for (const concept of CONCEPT_NAMES) {
    let hits = 0;
    for (const phrase of SEMANTIC_CONCEPTS[concept]) {
      if (text.includes(` ${phrase} `) || (phrase.includes(' ') && text.includes(phrase))) {
        hits += phrase.includes(' ') ? 2 : 1;
      }
    }
    if (hits > 0) {
      const weight = 1 + Math.log(hits);
      vector.set(concept, weight);
      sumSquares += weight * weight;
    }
  }

  return { vector, norm: Math.sqrt(sumSquares) };
}

/**
 * Cosine similarity between two semantic vectors (0 to 1).
 */
function semanticSimilarity(docA, docB) {
  const a = docA.vector ? docA : buildSemanticVector(docA);
  const b = docB.vector ? docB : buildSemanticVector(docB);
  if (!a.norm || !b.norm) return 0;

  let dot = 0;
  for (const [concept, weight] of a.vector) {
    const other = b.vector.get(concept);
    if (other) dot += weight * other;
  }
  return dot / (a.norm * b.norm);
}

const DISTINCTIVE_CONCEPTS = new Set([
  'rate_limiting',
  'payload_size',
  'cors_browser',
  'mixed_content',
  'cdn_caching',
  'node_version_compat',
  'ssl_tls',
  'dns_resolution',
  'disk_storage',
]);

/**
 * Semantic Compatibility Gate: verifies whether a candidate incident is technically
 * compatible with the submitted query before accepting it as relevant evidence.
 */
function checkTechnicalCompatibility(qSemantic, dSemantic, qHttpCodes = [], dHttpCodes = []) {
  const httpCompat = httpStatusCompatibility(qHttpCodes, dHttpCodes);
  if (httpCompat.conflict) {
    return { compatible: false, httpCompat, reason: 'Conflicting HTTP status codes' };
  }

  // If the query has identified technical concepts, require at least one shared concept.
  if (qSemantic.vector.size > 0 && dSemantic.vector.size > 0) {
    let shared = 0;
    for (const concept of qSemantic.vector.keys()) {
      if (dSemantic.vector.has(concept)) shared += 1;
    }
    if (shared === 0) {
      return { compatible: false, httpCompat, reason: 'No shared technical concept' };
    }

    // If the query has a distinctive concept (e.g. rate_limiting, cdn_caching, mixed_content),
    // require the candidate to share at least one distinctive concept from the query.
    const qDistinctive = [...qSemantic.vector.keys()].filter((c) => DISTINCTIVE_CONCEPTS.has(c));
    if (qDistinctive.length > 0 && !qDistinctive.some((c) => dSemantic.vector.has(c))) {
      return { compatible: false, httpCompat, reason: 'Missing matching primary technical concept' };
    }
  }

  return { compatible: true, httpCompat, reason: '' };
}

module.exports = {
  SEMANTIC_CONCEPTS,
  extractHttpStatusCodes,
  httpStatusCompatibility,
  checkTechnicalCompatibility,
  buildSemanticVector,
  semanticSimilarity,
};
