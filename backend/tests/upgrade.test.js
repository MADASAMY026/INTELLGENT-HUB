const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const app = require('../app');
const { generateInvestigationPdf } = require('../services/pdf.service');
const { hashPassword, verifyPassword, signToken, verifyToken } = require('../services/auth.service');
const { validateFeedback } = require('../validators/feedback.validator');
const { validateIncident } = require('../validators/incident.validator');

test('PDF service generates a valid PDF buffer for an investigation', async () => {
  const sampleInv = {
    investigationId: 'INV-TEST-001',
    title: 'MongoDB connection pool exhausted under spike',
    description: 'Requests timed out waiting for available connections.',
    category: 'Database',
    technologies: ['MongoDB', 'Node.js'],
    matchStatus: 'matches_found',
    reportMode: 'Template',
    createdAt: new Date('2026-01-10T10:00:00Z'),
    reportData: {
      problemSummary: 'Connection pool exhausted.',
      matchingSummary: 'Matched 1 historical incident.',
      relatedIncidents: [
        { incidentId: 'INC-DB-001', title: 'Pool limit hit', score: 85, resolution: 'Increased maxPoolSize to 50', matchedTerms: ['pool', 'timeout'] },
      ],
      possibleRootCauses: [{ cause: 'Default pool size too small', supportingIncidentIds: ['INC-DB-001'] }],
      correctiveMeasures: [{ text: 'Raise maxPoolSize', incidentIds: ['INC-DB-001'] }],
      recommendedChecks: [{ text: 'Check active connections', basis: 'historical', incidentIds: ['INC-DB-001'] }],
      limitations: ['Verify in staging first.'],
    },
  };

  const buf = await generateInvestigationPdf(sampleInv);
  assert.ok(Buffer.isBuffer(buf));
  assert.ok(buf.length > 500);
  assert.equal(buf.subarray(0, 5).toString('utf8'), '%PDF-');
});

test('auth service hashes passwords and signs/verifies JWT tokens', () => {
  const hash = hashPassword('secret123');
  assert.ok(hash.includes(':'));
  assert.equal(verifyPassword('secret123', hash), true);
  assert.equal(verifyPassword('wrongpass', hash), false);

  const token = signToken({ _id: '507f1f77bcf86cd799439011', email: 'dev@example.com', name: 'Dev', role: 'Developer' });
  const payload = verifyToken(token);
  assert.equal(payload.sub, '507f1f77bcf86cd799439011');
  assert.equal(payload.role, 'Developer');

  const tampered = `${token.slice(0, -2)}xx`;
  assert.equal(verifyToken(tampered), null);
});

test('feedback validator enforces rating, helpful flag, and accuracy enum', () => {
  const bad = validateFeedback({ rating: 9, helpful: 'yes', accuracy: 'unknown' });
  assert.ok(bad.errors.length >= 3);

  const good = validateFeedback({
    rating: 4,
    helpful: true,
    accuracy: 'partially_accurate',
    selectedRootCause: 'Pool exhausted',
    comment: 'Helped narrow down the database timeout.',
  });
  assert.equal(good.errors.length, 0);
  assert.equal(good.data.rating, 4);
  assert.equal(good.data.helpful, true);
});

test('incident validator validates severity and priority classification', () => {
  const bad = validateIncident({
    title: 'API timeout on checkout',
    description: 'Checkout endpoint returns 504 after 30 seconds.',
    category: 'Backend/API',
    severity: 'Extreme',
    priority: 'P9',
  });
  assert.ok(bad.errors.some((e) => /Severity/.test(e)));
  assert.ok(bad.errors.some((e) => /Priority/.test(e)));

  const good = validateIncident({
    title: 'API timeout on checkout',
    description: 'Checkout endpoint returns 504 after 30 seconds.',
    category: 'Backend/API',
    severity: 'Critical',
    priority: 'P1',
  });
  assert.equal(good.errors.length, 0);
  assert.equal(good.data.severity, 'Critical');
  assert.equal(good.data.priority, 'P1');
});

test('protected endpoints reject unauthenticated requests with 401', async () => {
  const me = await request(app).get('/api/auth/me');
  assert.equal(me.status, 401);

  const users = await request(app).get('/api/auth/users');
  assert.equal(users.status, 401);

  const del = await request(app).delete('/api/incidents/507f1f77bcf86cd799439011');
  assert.equal(del.status, 401);
});

test('auth register/login and duplicate-check endpoints validate input', async () => {
  const reg = await request(app).post('/api/auth/register').send({ name: 'A', email: 'bad', password: '123' });
  assert.equal(reg.status, 400);
  assert.ok(reg.body.error.details.length >= 3);

  const login = await request(app).post('/api/auth/login').send({});
  assert.equal(login.status, 400);

  const dup = await request(app).post('/api/incidents/check-duplicates').send({ title: 'ab', description: 'short' });
  assert.equal(dup.status, 400);
});

test('new investigation sub-routes validate MongoDB ObjectIds', async () => {
  const pdf = await request(app).get('/api/investigations/bad-id/pdf');
  assert.equal(pdf.status, 400);

  const fbGet = await request(app).get('/api/investigations/bad-id/feedback');
  assert.equal(fbGet.status, 400);

  const fbPost = await request(app).post('/api/investigations/bad-id/feedback').send({ rating: 5, helpful: true });
  assert.equal(fbPost.status, 400);
});
