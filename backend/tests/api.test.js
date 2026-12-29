// These API tests need no running MongoDB: they check routing, validation and error handling.
const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const app = require('../app');

const validIssue = { title: 'Cannot connect to MongoDB', description: 'After deployment the application cannot connect to the database.', category: 'Database', technologies: ['MongoDB'] };

test('GET /api/health reports database status', async () => {
  const res = await request(app).get('/api/health');
  assert.equal(res.body.database, 'disconnected'); // no DB in this test run
  assert.equal(res.status, 503);
});

test('unknown routes return a JSON 404', async () => {
  const res = await request(app).get('/api/nope');
  assert.equal(res.status, 404);
  assert.equal(res.body.success, false);
});

test('invalid MongoDB IDs return 400', async () => {
  for (const [method, path] of [['get', '/api/incidents/abc'], ['put', '/api/incidents/abc'], ['delete', '/api/incidents/abc'], ['get', '/api/investigations/abc']]) {
    const res = await request(app)[method](path).send({});
    assert.equal(res.status, 400, `${method} ${path}`);
    assert.match(res.body.error.message, /Invalid ID/);
  }
});

test('POST /api/incidents validates input with readable messages', async () => {
  const res = await request(app).post('/api/incidents').send({ title: 'x', description: 'short', category: 'Nope' });
  assert.equal(res.status, 400);
  assert.ok(res.body.error.details.length >= 3);
});

test('resolved incidents require a root cause and resolution', async () => {
  const res = await request(app).post('/api/incidents').send({ ...validIssue, status: 'Resolved' });
  assert.equal(res.status, 400);
  assert.ok(res.body.error.details.some((d) => /root cause/.test(d)));
});

test('POST /api/incidents/analyze validates the submission', async () => {
  const res = await request(app).post('/api/incidents/analyze').send({ title: 'hi' });
  assert.equal(res.status, 400);
  const bad = await request(app).post('/api/incidents/analyze').send({ ...validIssue, threshold: 500 });
  assert.equal(bad.status, 400);
});

test('invalid JSON bodies return 400', async () => {
  const res = await request(app).post('/api/incidents/analyze').set('Content-Type', 'application/json').send('{bad json');
  assert.equal(res.status, 400);
});

test('database outages return a clear 503 instead of hanging', async () => {
  const res = await request(app).get('/api/incidents');
  assert.equal(res.status, 503);
  assert.match(res.body.error.message, /database is not reachable/i);
  const analyze = await request(app).post('/api/incidents/analyze').send(validIssue);
  assert.equal(analyze.status, 503);
});
