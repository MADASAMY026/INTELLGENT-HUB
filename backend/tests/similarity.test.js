const test = require('node:test');
const assert = require('node:assert/strict');
const { findSimilarIncidents } = require('../services/similarity.service');
const seed = require('../seed/incidents');

const corpus = seed.filter((i) => i.status === 'Resolved');
const mongoIssue = {
  title: 'Cannot connect to MongoDB after deployment',
  description: 'After deployment the application cannot connect to the MongoDB database.',
  category: 'Database',
  technologies: ['MongoDB', 'Node.js'],
  errorMessage: '',
};

test('similar wording ranks database connection incidents above unrelated ones', () => {
  const { matches, status } = findSimilarIncidents(mongoIssue, corpus);
  assert.equal(status, 'matches_found');
  const top3 = matches.slice(0, 3).map((m) => m.incident.incidentId);
  for (const id of ['INC-DB-004', 'INC-DB-011', 'INC-DB-018']) assert.ok(top3.includes(id), `${id} should be in the top 3`);
});

test('scores are between 0 and 100 and sorted from highest to lowest', () => {
  const { matches } = findSimilarIncidents(mongoIssue, corpus, { threshold: 0, limit: 30 });
  assert.ok(matches.length > 1);
  for (const m of matches) assert.ok(m.score >= 0 && m.score <= 100);
  for (let i = 1; i < matches.length; i += 1) assert.ok(matches[i - 1].score >= matches[i].score);
});

test('an incident compared with itself scores close to 100', () => {
  const target = corpus[0];
  const { matches } = findSimilarIncidents(target, corpus, { threshold: 0 });
  assert.equal(matches[0].incident.incidentId, target.incidentId);
  assert.ok(matches[0].score > 99);
});

test('error message text improves the match', () => {
  const issue = { title: 'Requests failing with proxy errors', description: 'Users see errors from the website sometimes and it recovers.', category: 'Backend/API', technologies: ['Nginx'], errorMessage: '502 Bad Gateway upstream prematurely closed connection' };
  const { matches } = findSimilarIncidents(issue, corpus);
  assert.equal(matches[0].incident.incidentId, 'INC-API-019');
});

test('no-match input returns a safe no_useful_matches result', () => {
  const issue = { title: 'Quantum flux capacitor misaligned', description: 'The zebra spreadsheet orchestra plays violins backwards.', category: 'Other', technologies: [], errorMessage: '' };
  const result = findSimilarIncidents(issue, corpus, { threshold: 30 });
  assert.equal(result.status, 'no_useful_matches');
  assert.deepEqual(result.matches, []);
});

test('empty or very short input returns insufficient_input without throwing', () => {
  assert.equal(findSimilarIncidents({}, corpus).status, 'insufficient_input');
  assert.equal(findSimilarIncidents({ title: 'bug' }, corpus).status, 'insufficient_input');
  assert.equal(findSimilarIncidents(undefined, corpus).status, 'insufficient_input');
});

test('empty repository is reported clearly', () => {
  assert.equal(findSimilarIncidents(mongoIssue, []).status, 'empty_repository');
});

test('threshold and limit are configurable', () => {
  const strict = findSimilarIncidents(mongoIssue, corpus, { threshold: 40 });
  assert.ok(strict.matches.every((m) => m.score >= 40));
  const limited = findSimilarIncidents(mongoIssue, corpus, { threshold: 0, limit: 2 });
  assert.equal(limited.matches.length, 2);
});

test('scoring is reproducible', () => {
  const a = findSimilarIncidents(mongoIssue, corpus);
  const b = findSimilarIncidents(mongoIssue, corpus);
  assert.deepEqual(a.matches.map((m) => [m.incident.incidentId, m.score]), b.matches.map((m) => [m.incident.incidentId, m.score]));
});
