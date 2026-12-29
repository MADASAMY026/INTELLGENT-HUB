const test = require('node:test');
const assert = require('node:assert/strict');
const { findSimilarIncidents } = require('../services/similarity.service');
const { generateReport, buildEvidence } = require('../services/report.service');
const { validateNarrative } = require('../services/ai.service');
const seed = require('../seed/incidents');

const corpus = seed.filter((i) => i.status === 'Resolved');
const submission = { title: 'Cannot connect to MongoDB after deployment', description: 'After deployment the application cannot connect to the MongoDB database.', category: 'Database', technologies: ['MongoDB'], errorMessage: '' };

test('template report links every cause to matched incident IDs', async () => {
  const analysis = findSimilarIncidents(submission, corpus);
  const ids = new Set(analysis.matches.map((m) => m.incident.incidentId));
  const { reportData, reportMode } = await generateReport(submission, analysis, 'INV-TEST');
  assert.equal(reportMode, 'Template');
  assert.ok(reportData.possibleRootCauses.length > 0);
  for (const cause of reportData.possibleRootCauses) {
    assert.ok(cause.supportingIncidentIds.length > 0);
    for (const id of cause.supportingIncidentIds) assert.ok(ids.has(id));
  }
});

test('report never states a cause is confirmed and includes limitations', async () => {
  const analysis = findSimilarIncidents(submission, corpus);
  const { generatedReport } = await generateReport(submission, analysis, 'INV-TEST');
  assert.match(generatedReport, /not confirmed/i);
  assert.match(generatedReport, /human engineer must verify/i);
});

test('no-match report invents no causes and recommends manual investigation', async () => {
  const issue = { title: 'Quantum flux capacitor misaligned', description: 'The zebra spreadsheet orchestra plays violins backwards.', category: 'Other', technologies: [], errorMessage: '' };
  const analysis = findSimilarIncidents(issue, corpus, { threshold: 30 });
  const { reportData } = await generateReport(issue, analysis, 'INV-TEST');
  assert.deepEqual(reportData.possibleRootCauses, []);
  assert.match(reportData.limitations[0], /did not provide enough evidence/i);
  assert.ok(reportData.recommendedChecks.some((c) => /manually/i.test(c.text)));
});

test('identical historical causes are grouped under several incident IDs', () => {
  const same = { rootCause: 'Same cause', correctiveMeasures: ['Fix it'] };
  const evidence = buildEvidence([{ incident: { incidentId: 'A', ...same }, score: 40 }, { incident: { incidentId: 'B', ...same }, score: 30 }]);
  assert.equal(evidence.causes.length, 1);
  assert.deepEqual(evidence.causes[0].supportingIncidentIds, ['A', 'B']);
});

test('AI output is rejected when it cites incident IDs that were not retrieved', () => {
  const bad = JSON.stringify({ summary: 'x', possibleRootCauses: [{ cause: 'Made up', supportingIncidentIds: ['INC-FAKE-999'] }], recommendedChecks: [] });
  assert.throws(() => validateNarrative(bad, ['INC-DB-004']), /no evidence-linked causes/);
});

test('AI output keeps only valid IDs and tolerates surrounding text', () => {
  const text = `Here you go: ${JSON.stringify({ summary: 's', possibleRootCauses: [{ cause: 'Possible config issue', supportingIncidentIds: ['INC-DB-004', 'INC-FAKE-1'] }], recommendedChecks: [{ text: 'Check env', basedOnIncidentIds: ['INC-DB-004'] }] })}`;
  const out = validateNarrative(text, ['INC-DB-004']);
  assert.deepEqual(out.possibleRootCauses[0].supportingIncidentIds, ['INC-DB-004']);
});
