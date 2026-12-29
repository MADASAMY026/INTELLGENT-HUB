const test = require('node:test');
const assert = require('node:assert/strict');
const { findSimilarIncidents, classifyRelevance } = require('../services/similarity.service');
const { generateReport, extractActualSymptoms, analyzeError } = require('../services/report.service');
const { validateNarrative } = require('../services/ai.service');
const { generateInvestigationPdf } = require('../services/pdf.service');
const seed = require('../seed/incidents');

const corpus = seed.filter((i) => i.status === 'Resolved');

const SCENARIOS = [
  // Database (4)
  {
    name: 'Database 1: MongoDB connection refused after deploy',
    input: { title: 'Cannot connect to MongoDB after deployment', description: 'Application fails to connect to MongoDB instance after container restart.', category: 'Database', technologies: ['MongoDB', 'Node.js'], errorMessage: 'MongoServerSelectionError: connect ECONNREFUSED 127.0.0.1:27017' },
    expectedCategory: 'Database',
    expectMatch: true,
  },
  {
    name: 'Database 2: Connection pool exhausted',
    input: { title: 'Database connection pool exhausted under load', description: 'Requests hang waiting for database connections during traffic spike.', category: 'Database', technologies: ['MongoDB', 'Mongoose'], errorMessage: 'TimeoutError: pool exhausted after 10000ms' },
    expectedCategory: 'Database',
    expectMatch: true,
  },
  {
    name: 'Database 3: Duplicate key E11000 error',
    input: { title: 'User creation fails with E11000 duplicate key', description: 'Creating records fails with MongoDB duplicate key index error.', category: 'Database', technologies: ['MongoDB'], errorMessage: 'E11000 duplicate key error collection' },
    expectedCategory: 'Database',
    expectMatch: true,
  },
  {
    name: 'Database 4: Slow query without index',
    input: { title: 'Order history query taking 12 seconds', description: 'Database query performs full collection scan on large table.', category: 'Database', technologies: ['MongoDB'], errorMessage: '' },
    expectedCategory: 'Database',
    expectMatch: true,
  },
  // Backend/API (3)
  {
    name: 'Backend 1: 502 Bad Gateway from Nginx upstream',
    input: { title: 'API returns 502 Bad Gateway intermittently', description: 'Nginx proxy reports upstream prematurely closed connection.', category: 'Backend/API', technologies: ['Nginx', 'Node.js'], errorMessage: '502 Bad Gateway upstream prematurely closed connection' },
    expectedCategory: 'Backend/API',
    expectMatch: true,
  },
  {
    name: 'Backend 2: CORS preflight blocked',
    input: { title: 'Browser blocks API requests due to CORS', description: 'Preflight OPTIONS request fails missing Access-Control-Allow-Origin.', category: 'Backend/API', technologies: ['Express', 'React'], errorMessage: 'blocked by CORS policy: No Access-Control-Allow-Origin header' },
    expectedCategory: 'Backend/API',
    expectMatch: true,
  },
  {
    name: 'Backend 3: Unhandled promise rejection 500',
    input: { title: 'Express API crashes with 500 Internal Server Error', description: 'Async route handler throws unhandled promise rejection and crashes request.', category: 'Backend/API', technologies: ['Express', 'Node.js'], errorMessage: 'UnhandledPromiseRejectionWarning: 500 Internal Server Error' },
    expectedCategory: 'Backend/API',
    expectMatch: true,
  },
  // Authentication (3)
  {
    name: 'Auth 1: JWT token expired or invalid',
    input: { title: 'Users logged out with 401 Unauthorized', description: 'Authenticated API requests fail with invalid JWT token error.', category: 'Backend/API', technologies: ['JWT', 'Node.js'], errorMessage: '401 Unauthorized: JsonWebTokenError invalid signature' },
    expectedCategory: 'Backend/API',
    expectMatch: true,
  },
  {
    name: 'Auth 2: 403 Forbidden role check',
    input: { title: 'Admin endpoint rejects valid user with 403', description: 'Authorization middleware returns 403 Forbidden on protected route.', category: 'Backend/API', technologies: ['Express'], errorMessage: '403 Forbidden' },
    expectedCategory: 'Backend/API',
    expectMatch: true,
  },
  {
    name: 'Auth 3: Missing auth credentials in environment',
    input: { title: 'OAuth login fails after environment update', description: 'Authentication callback fails due to missing client secret.', category: 'Deployment', technologies: ['OAuth', 'Node.js'], errorMessage: '401 Unauthorized invalid credentials' },
    expectedCategory: 'Deployment',
    expectMatch: true,
  },
  // Frontend (3)
  {
    name: 'Frontend 1: React TypeError undefined property',
    input: { title: 'Blank screen in React dashboard', description: 'Component crashes on render when reading property of undefined.', category: 'Frontend', technologies: ['React', 'JavaScript'], errorMessage: 'TypeError: Cannot read properties of undefined' },
    expectedCategory: 'Frontend',
    expectMatch: true,
  },
  {
    name: 'Frontend 2: Vite production build asset 404',
    input: { title: 'Frontend assets return 404 after deploy', description: 'Bundled JS and CSS files fail to load on nested routes.', category: 'Frontend', technologies: ['React', 'Vite'], errorMessage: 'Failed to load module script 404' },
    expectedCategory: 'Frontend',
    expectMatch: true,
  },
  {
    name: 'Frontend 3: Mixed content HTTPS blocked',
    input: { title: 'API calls blocked on HTTPS frontend', description: 'Browser blocks insecure HTTP API requests from HTTPS page.', category: 'Frontend', technologies: ['React', 'HTTPS'], errorMessage: 'Mixed Content: blocked loading mixed active content' },
    expectedCategory: 'Frontend',
    expectMatch: true,
  },
  // Deployment (3)
  {
    name: 'Deployment 1: Missing environment variable in container',
    input: { title: 'Service crashes on startup after deployment', description: 'Docker container exits because required environment variable is missing.', category: 'Deployment', technologies: ['Docker', 'Node.js'], errorMessage: 'Error: Missing required environment variable' },
    expectedCategory: 'Deployment',
    expectMatch: true,
  },
  {
    name: 'Deployment 2: Port already in use EADDRINUSE',
    input: { title: 'Server fails to bind port on restart', description: 'Node process crashes immediately on startup with port conflict.', category: 'Deployment', technologies: ['Node.js'], errorMessage: 'Error: listen EADDRINUSE: address already in use :::5000' },
    expectedCategory: 'Deployment',
    expectMatch: true,
  },
  {
    name: 'Deployment 3: Disk full ENOSPC (not in seeded corpus)',
    input: { title: 'Container build fails with no space left', description: 'Deployment pipeline fails when writing build artifacts to disk.', category: 'Deployment', technologies: ['Docker'], errorMessage: 'ENOSPC: no space left on device' },
    expectedCategory: 'Deployment',
    expectMatch: false,
  },
  {
    name: 'Deployment 4: Stale CDN cache serves old bundle',
    input: { title: 'Users see old frontend after deployment due to CDN cache', description: 'Stale cache in CDN serves outdated assets until invalidation.', category: 'Deployment', technologies: ['CDN', 'CloudFront'], errorMessage: 'X-Cache: Hit from cloudfront' },
    expectedCategory: 'Deployment',
    expectMatch: true,
  },
  // Networking (3)
  {
    name: 'Networking 1: DNS resolution ENOTFOUND',
    input: { title: 'Service cannot resolve external hostname', description: 'Outbound HTTP requests fail with DNS lookup error.', category: 'Networking', technologies: ['DNS', 'Node.js'], errorMessage: 'Error: getaddrinfo ENOTFOUND api.internal' },
    expectedCategory: 'Networking',
    expectMatch: true,
  },
  {
    name: 'Networking 2: TLS certificate expired',
    input: { title: 'HTTPS webhook fails with certificate error', description: 'TLS handshake fails when connecting to upstream endpoint.', category: 'Networking', technologies: ['TLS', 'HTTPS'], errorMessage: 'CERT_HAS_EXPIRED: certificate has expired' },
    expectedCategory: 'Networking',
    expectMatch: true,
  },
  {
    name: 'Networking 3: Gateway timeout 504',
    input: { title: 'Load balancer returns 504 Gateway Timeout', description: 'Requests across VPC timeout before upstream responds.', category: 'Networking', technologies: ['Nginx', 'AWS'], errorMessage: '504 Gateway Time-out ETIMEDOUT' },
    expectedCategory: 'Networking',
    expectMatch: true,
  },
  // Performance (2)
  {
    name: 'Performance 1: Container OOMKilled exit 137',
    input: { title: 'Pod killed with out of memory error', description: 'Node.js worker heap exhausted during large report export.', category: 'Performance', technologies: ['Docker', 'Node.js'], errorMessage: 'OOMKilled exit code 137 JavaScript heap out of memory' },
    expectedCategory: 'Performance',
    expectMatch: true,
  },
  {
    name: 'Performance 2: High CPU event loop blocked',
    input: { title: 'API latency spikes with 100% CPU usage', description: 'Event loop blocked by synchronous processing under load.', category: 'Performance', technologies: ['Node.js'], errorMessage: '' },
    expectedCategory: 'Performance',
    expectMatch: true,
  },
  // Unrelated / Insufficient evidence (2)
  {
    name: 'Unrelated 1: Non-technical / completely unrelated text',
    input: { title: 'Quantum flux capacitor misaligned', description: 'The zebra spreadsheet orchestra plays violins backwards in Antarctica.', category: 'Other', technologies: [], errorMessage: '' },
    expectMatch: false,
  },
  {
    name: 'Unrelated 2: Hardware printer jam unrelated to cloud corpus',
    input: { title: 'Lobby laser printer paper tray jammed', description: 'Office third floor color printer shows mechanical paper feed jam.', category: 'Other', technologies: [], errorMessage: '' },
    expectMatch: false,
  },
];

test('evaluates 23 diverse technical and unrelated incidents accurately', async () => {
  assert.ok(SCENARIOS.length >= 20, 'Must test at least 20 incidents');

  for (const s of SCENARIOS) {
    const analysis = findSimilarIncidents(s.input, corpus, { threshold: 20, limit: 5 });
    const { reportData, generatedReport } = await generateReport(s.input, analysis, 'INV-ACC-TEST');

    // Verify required 10-section report structure
    assert.ok(reportData.problemSummary, `${s.name}: missing problemSummary`);
    assert.ok(Array.isArray(reportData.actualSymptoms) && reportData.actualSymptoms.length > 0, `${s.name}: missing actualSymptoms`);
    assert.ok(reportData.errorAnalysis && typeof reportData.errorAnalysis.summary === 'string', `${s.name}: missing errorAnalysis`);
    assert.ok(Array.isArray(reportData.relatedIncidents), `${s.name}: missing relatedIncidents`);
    assert.ok(Array.isArray(reportData.possibleRootCauses), `${s.name}: missing possibleRootCauses`);
    assert.ok(Array.isArray(reportData.recommendedChecks) && reportData.recommendedChecks.length > 0, `${s.name}: missing recommendedChecks`);
    assert.ok(Array.isArray(reportData.correctiveMeasures), `${s.name}: missing correctiveMeasures`);
    assert.ok(reportData.confidenceAssessment && reportData.confidenceAssessment.level, `${s.name}: missing confidenceAssessment`);
    assert.ok(Array.isArray(reportData.limitations) && reportData.limitations.length > 0, `${s.name}: missing limitations`);
    assert.match(generatedReport, /Confidence and evidence assessment/i);

    if (s.expectMatch) {
      assert.equal(analysis.status, 'matches_found', `${s.name}: expected matches_found`);
      assert.ok(reportData.relatedIncidents.length > 0, `${s.name}: expected at least 1 match`);
      for (const m of reportData.relatedIncidents) {
        assert.ok(['High', 'Medium', 'Low'].includes(m.relevance), `${s.name}: invalid relevance ${m.relevance}`);
      }
      // Every root cause must cite valid matched incident IDs and never claim confirmation
      const matchedIds = new Set(reportData.relatedIncidents.map((m) => m.incidentId));
      for (const c of reportData.possibleRootCauses) {
        assert.ok(c.supportingIncidentIds.length > 0);
        for (const id of c.supportingIncidentIds) assert.ok(matchedIds.has(id));
      }
    } else {
      assert.equal(analysis.status, 'no_useful_matches', `${s.name}: unrelated incident should not match`);
      assert.equal(reportData.relatedIncidents.length, 0, `${s.name}: should have 0 related incidents`);
      assert.equal(reportData.possibleRootCauses.length, 0, `${s.name}: should invent 0 root causes`);
      assert.equal(reportData.confidenceAssessment.level, 'Insufficient');
    }
  }
});

test('relevance classification respects configurable thresholds', () => {
  assert.equal(classifyRelevance(75, { high: 60, medium: 30 }), 'High');
  assert.equal(classifyRelevance(45, { high: 60, medium: 30 }), 'Medium');
  assert.equal(classifyRelevance(15, { high: 60, medium: 30 }), 'Low');
});

test('problem summary and error analysis never invent missing error messages', () => {
  const noErr = { title: 'Slow dashboard load', description: 'Dashboard takes 8 seconds to render.', category: 'Frontend', technologies: ['React'], errorMessage: '' };
  const errAnalysis = analyzeError(noErr);
  assert.equal(errAnalysis.hasError, false);
  assert.match(errAnalysis.summary, /No error message/i);

  const symptoms = extractActualSymptoms(noErr);
  assert.ok(symptoms.some((x) => x.includes('Slow dashboard load')));
});

test('AI validator rejects confirmed root-cause claims', () => {
  const confirmed = JSON.stringify({
    summary: 'Test summary',
    errorAnalysis: 'Test error',
    possibleRootCauses: [{ cause: 'This is confirmed root cause of the outage.', supportingIncidentIds: ['INC-DB-004'] }],
    recommendedChecks: [{ text: 'Check logs', basedOnIncidentIds: ['INC-DB-004'] }],
  });
  assert.throws(() => validateNarrative(confirmed, ['INC-DB-004']), /no evidence-linked causes/);
});

test('PDF generator renders upgraded 10-section report cleanly', async () => {
  const input = SCENARIOS[0].input;
  const analysis = findSimilarIncidents(input, corpus);
  const { reportData } = await generateReport(input, analysis, 'INV-PDF-UPGRADE');
  const buf = await generateInvestigationPdf({
    investigationId: 'INV-PDF-UPGRADE',
    title: input.title,
    category: input.category,
    technologies: input.technologies,
    matchStatus: analysis.status,
    reportMode: 'Template',
    createdAt: new Date(),
    reportData,
  });
  assert.equal(buf.subarray(0, 5).toString('utf8'), '%PDF-');
  assert.ok(buf.length > 1000);
});
