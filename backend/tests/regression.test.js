const test = require('node:test');
const assert = require('node:assert/strict');
const { findSimilarIncidents } = require('../services/similarity.service');
const { extractHttpStatusCodes, httpStatusCompatibility } = require('../services/semantic.service');
const { generateReport } = require('../services/report.service');
const { validateSubmission } = require('../validators/incident.validator');
const seed = require('../seed/incidents');

const resolvedSeed = seed.filter((i) => i.status === 'Resolved');

test('HTTP 429 rate limiting does not match HTTP 413, CDN cache, CPU 100%, mixed content, or Node version mismatch', async () => {
  const config = require('../config/env');
  assert.equal(config.match.threshold, 20);

  const rateLimitQuery = {
    title: 'API requests rejected due to rate limiting',
    description: 'Clients receive HTTP 429 Too Many Requests when calling the public API.',
    category: 'Backend/API',
    technologies: ['Node.js', 'Express'],
    errorMessage: 'HTTP 429 Too Many Requests',
  };

  // Against the seeded repository (which contains INC-API-014, INC-DEP-017, INC-PERF-012, INC-NET-026, INC-DEP-009):
  const analysis = findSimilarIncidents(rateLimitQuery, resolvedSeed, { threshold: config.match.threshold });
  const matchedIds = analysis.matches.map((m) => m.incident.incidentId);

  for (const forbiddenId of ['INC-API-014', 'INC-DEP-017', 'INC-PERF-012', 'INC-NET-026', 'INC-DEP-009']) {
    assert.equal(matchedIds.includes(forbiddenId), false, `${forbiddenId} must not match HTTP 429`);
  }

  assert.equal(analysis.status, 'no_useful_matches');
  assert.equal(analysis.matches.length, 0);

  const { reportData, generatedReport } = await generateReport(rateLimitQuery, analysis, 'INV-REG-429');
  assert.match(reportData.matchingSummary, /threshold of 20/i);
  assert.match(reportData.matchingSummary, /Insufficient relevant historical evidence/i);
  assert.match(generatedReport, /threshold of 20/i);
  assert.deepEqual(reportData.possibleRootCauses, []);
  assert.ok(reportData.recommendedChecks.length > 0);
});

test('HTTP 413 correctly matches a genuine file upload payload-size incident in seeded repository', () => {
  const uploadQuery = {
    title: 'File upload fails with 413 Payload Too Large',
    description: 'Large multipart file upload fails through Nginx reverse proxy.',
    category: 'Backend/API',
    technologies: ['Nginx', 'Express'],
    errorMessage: '413 Request Entity Too Large',
  };
  const res = findSimilarIncidents(uploadQuery, resolvedSeed);
  assert.equal(res.status, 'matches_found');
  assert.equal(res.matches[0].incident.incidentId, 'INC-API-014');
});

test('HTTP 429 matches a rate-limiting incident and rejects HTTP 413', () => {
  const corpus = [
    {
      incidentId: 'INC-API-413',
      title: 'File upload fails with 413 Payload Too Large',
      description: 'Nginx rejects large multipart uploads exceeding client_max_body_size.',
      category: 'Backend/API',
      technologies: ['Nginx', 'Express'],
      errorMessage: '413 Request Entity Too Large',
      rootCause: 'Nginx client_max_body_size was left at 1MB default.',
      resolution: 'Increase client_max_body_size to 25MB.',
    },
    {
      incidentId: 'INC-API-429',
      title: 'API gateway throttles burst traffic with 429 Too Many Requests',
      description: 'Rate limiter rejects client requests during traffic spike.',
      category: 'Backend/API',
      technologies: ['Express', 'Redis'],
      errorMessage: 'HTTP 429 Too Many Requests - rate limit exceeded',
      rootCause: 'Per-IP rate limit window was set too low for burst traffic.',
      resolution: 'Adjust rate-limit window and add exponential backoff.',
    },
  ];

  const query = {
    title: 'API requests rejected due to rate limiting',
    description: 'Users see throttling errors when calling API endpoints.',
    category: 'Backend/API',
    technologies: ['Express'],
    errorMessage: 'HTTP 429 Too Many Requests',
  };

  const result = findSimilarIncidents(query, corpus);
  assert.equal(result.status, 'matches_found');
  assert.equal(result.matches[0].incident.incidentId, 'INC-API-429');
  assert.ok(!result.matches.some((m) => m.incident.incidentId === 'INC-API-413'));
});

test('HTTP 401 vs HTTP 403 ranks exact status code higher and separates auth errors', () => {
  const corpus = [
    {
      incidentId: 'INC-AUTH-401',
      title: 'API returns 401 Unauthorized for expired JWT tokens',
      description: 'Authentication fails when JWT token signature or expiry is invalid.',
      category: 'Backend/API',
      technologies: ['JWT', 'Express'],
      errorMessage: '401 Unauthorized: jwt expired',
    },
    {
      incidentId: 'INC-AUTH-403',
      title: 'Admin route returns 403 Forbidden for Developer role',
      description: 'Authorization middleware denies access due to missing Admin role.',
      category: 'Backend/API',
      technologies: ['Express'],
      errorMessage: '403 Forbidden: insufficient permissions',
    },
  ];

  const q401 = {
    title: 'Token validation fails with 401 Unauthorized',
    description: 'Users get 401 Unauthorized after token expires.',
    category: 'Backend/API',
    technologies: ['JWT'],
    errorMessage: '401 Unauthorized',
  };
  const r401 = findSimilarIncidents(q401, corpus);
  assert.equal(r401.matches[0].incident.incidentId, 'INC-AUTH-401');

  const q403 = {
    title: 'Role check blocks user with 403 Forbidden',
    description: 'Authenticated user receives 403 Forbidden on admin endpoint.',
    category: 'Backend/API',
    technologies: ['Express'],
    errorMessage: '403 Forbidden',
  };
  const r403 = findSimilarIncidents(q403, corpus);
  assert.equal(r403.matches[0].incident.incidentId, 'INC-AUTH-403');
});

test('MongoDB connection failure vs database authentication failure ranks accurately', () => {
  const corpus = [
    {
      incidentId: 'INC-DB-CONN',
      title: 'MongoDB connection refused on port 27017',
      description: 'Application cannot reach MongoDB host due to ECONNREFUSED.',
      category: 'Database',
      technologies: ['MongoDB', 'Mongoose'],
      errorMessage: 'MongoServerSelectionError: connect ECONNREFUSED 127.0.0.1:27017',
    },
    {
      incidentId: 'INC-DB-AUTH',
      title: 'Database authentication failed with bad auth credentials',
      description: 'MongoDB rejects connection due to invalid username or password.',
      category: 'Database',
      technologies: ['MongoDB'],
      errorMessage: 'MongoServerError: bad auth : Authentication failed',
    },
  ];

  const connQuery = {
    title: 'Cannot connect to MongoDB service',
    description: 'Service fails to open socket to MongoDB 27017.',
    category: 'Database',
    technologies: ['MongoDB'],
    errorMessage: 'connect ECONNREFUSED 127.0.0.1:27017',
  };
  const connRes = findSimilarIncidents(connQuery, corpus);
  assert.equal(connRes.matches[0].incident.incidentId, 'INC-DB-CONN');

  const authQuery = {
    title: 'MongoDB login rejected with authentication failed',
    description: 'Database rejects credentials during startup.',
    category: 'Database',
    technologies: ['MongoDB'],
    errorMessage: 'bad auth : Authentication failed',
  };
  const authRes = findSimilarIncidents(authQuery, corpus);
  assert.equal(authRes.matches[0].incident.incidentId, 'INC-DB-AUTH');
});

test('JavaScript memory leak does not match slow database query', () => {
  const corpus = [
    {
      incidentId: 'INC-DB-SLOW',
      title: 'Slow database query causes collection scan',
      description: 'Missing index on orders collection causes slow query execution.',
      category: 'Database',
      technologies: ['MongoDB'],
      errorMessage: 'Query exceeded 5000ms threshold',
    },
  ];

  const memoryQuery = {
    title: 'Node.js process crashes from JavaScript memory leak',
    description: 'Worker pod OOMKilled after JavaScript heap out of memory.',
    category: 'Performance',
    technologies: ['Node.js'],
    errorMessage: 'FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory',
  };

  const result = findSimilarIncidents(memoryQuery, corpus);
  assert.equal(result.status, 'no_useful_matches');
  assert.equal(result.matches.length, 0);
});

test('CORS error does not match DNS resolution error', () => {
  const corpus = [
    {
      incidentId: 'INC-NET-DNS',
      title: 'DNS resolution failed for internal service',
      description: 'Service cannot resolve hostname via getaddrinfo ENOTFOUND.',
      category: 'Networking',
      technologies: ['DNS', 'Node.js'],
      errorMessage: 'Error: getaddrinfo ENOTFOUND auth.internal',
    },
  ];

  const corsQuery = {
    title: 'Frontend requests blocked by CORS policy',
    description: 'Browser rejects preflight OPTIONS request missing Access-Control-Allow-Origin.',
    category: 'Frontend',
    technologies: ['React', 'Express'],
    errorMessage: 'Access to fetch blocked by CORS policy: No Access-Control-Allow-Origin header',
  };

  const result = findSimilarIncidents(corsQuery, corpus);
  assert.equal(result.status, 'no_useful_matches');
  assert.equal(result.matches.length, 0);
});

test('SSL certificate error does not match API timeout', () => {
  const corpus = [
    {
      incidentId: 'INC-API-TIMEOUT',
      title: 'Upstream API request times out with 504 Gateway Timeout',
      description: 'Load balancer returns 504 ETIMEDOUT when upstream service hangs.',
      category: 'Networking',
      technologies: ['Nginx', 'Node.js'],
      errorMessage: '504 Gateway Time-out ETIMEDOUT',
    },
  ];

  const sslQuery = {
    title: 'HTTPS connection fails with expired SSL certificate',
    description: 'TLS handshake rejected due to expired certificate.',
    category: 'Networking',
    technologies: ['TLS', 'HTTPS'],
    errorMessage: 'CERT_HAS_EXPIRED: certificate has expired',
  };

  const result = findSimilarIncidents(sslQuery, corpus);
  assert.equal(result.status, 'no_useful_matches');
  assert.equal(result.matches.length, 0);
});

test('httpStatusCompatibility penalizes conflicting status codes and preserves matching ones', () => {
  const c429 = extractHttpStatusCodes({ errorMessage: 'HTTP 429 Too Many Requests' });
  const c413 = extractHttpStatusCodes({ errorMessage: '413 Payload Too Large' });
  assert.deepEqual(c429, ['429']);
  assert.deepEqual(c413, ['413']);

  const conflict = httpStatusCompatibility(c429, c413);
  assert.equal(conflict.conflict, true);
  assert.ok(conflict.factor < 0.5);

  const match = httpStatusCompatibility(c429, ['429']);
  assert.equal(match.exactMatch, true);
  assert.equal(match.factor, 1);
});

test('genuinely similar incidents in seeded repository still achieve strong scores', () => {
  const mongoQuery = {
    title: 'Cannot connect to MongoDB after deployment',
    description: 'After deployment the application cannot connect to the MongoDB database.',
    category: 'Database',
    technologies: ['MongoDB', 'Node.js'],
    errorMessage: '',
  };
  const mongoRes = findSimilarIncidents(mongoQuery, resolvedSeed);
  assert.equal(mongoRes.status, 'matches_found');
  assert.ok(mongoRes.matches[0].score >= 40, `Expected strong match score >= 40, got ${mongoRes.matches[0].score}`);

  const badGatewayQuery = {
    title: 'Requests failing with proxy errors',
    description: 'Users see 502 Bad Gateway errors intermittently.',
    category: 'Backend/API',
    technologies: ['Nginx'],
    errorMessage: '502 Bad Gateway upstream prematurely closed connection',
  };
  const gwRes = findSimilarIncidents(badGatewayQuery, resolvedSeed);
  assert.equal(gwRes.status, 'matches_found');
  assert.equal(gwRes.matches[0].incident.incidentId, 'INC-API-019');
  assert.ok(gwRes.matches[0].score >= 40, `Expected strong match score >= 40, got ${gwRes.matches[0].score}`);
});

test('Test A & Test B: MongoDB ECONNREFUSED and HTTP 429 rate limiting remain completely isolated', async () => {
  const testA = {
    title: 'MongoDB Database Connection Refused',
    description: 'Backend cannot connect to MongoDB after restarting the application.',
    category: 'Database',
    technologies: ['Node.js', 'Express.js', 'MongoDB', 'Mongoose'],
    severity: 'High',
    priority: 'P1',
    errorMessage: 'MongoServerSelectionError: connect ECONNREFUSED 127.0.0.1:27017',
  };

  const testB = {
    title: 'API Rate Limit Exceeded',
    description: 'API requests are rejected because too many requests are sent within a short period.',
    category: 'Backend/API',
    technologies: ['Node.js', 'Express.js'],
    severity: 'Medium',
    priority: 'P3',
    errorMessage: 'HTTP 429 Too Many Requests',
  };

  const analysisA = findSimilarIncidents(testA, resolvedSeed, { threshold: 20 });
  const reportA = await generateReport(testA, analysisA, 'INV-TEST-A');
  assert.match(reportA.reportData.problemSummary, /MongoDB Database Connection Refused/);
  assert.match(reportA.reportData.errorAnalysis.summary, /Connection Refused \(ECONNREFUSED\)/);
  assert.doesNotMatch(reportA.generatedReport, /429|rate limit/i);
  assert.equal(analysisA.status, 'matches_found');

  const analysisB = findSimilarIncidents(testB, resolvedSeed, { threshold: 20 });
  const reportB = await generateReport(testB, analysisB, 'INV-TEST-B');
  assert.match(reportB.reportData.problemSummary, /API Rate Limit Exceeded/);
  assert.match(reportB.reportData.errorAnalysis.summary, /Rate Limit \/ Quota Exceeded \(429\)/);
  assert.doesNotMatch(reportB.generatedReport, /ECONNREFUSED|27017|MongoServerSelectionError/i);
});

test('validateSubmission detects obvious contradiction between title/description and errorMessage', () => {
  const mixed = validateSubmission({
    title: 'API requests rejected due to rate limiting',
    description: 'Clients receive HTTP 429 rate limiting errors on the API.',
    category: 'Backend/API',
    technologies: ['Node.js'],
    errorMessage: 'MongoServerSelectionError: connect ECONNREFUSED 127.0.0.1:27017',
  });
  assert.ok(mixed.errors.some((e) => /different technical problems|rate limiting.*database connection/i.test(e)));
});
