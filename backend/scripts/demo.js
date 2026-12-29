// Runs the matching engine and template report on the seed data WITHOUT needing MongoDB.
// Usage: npm run demo
const incidents = require('../seed/incidents');
const { findSimilarIncidents } = require('../services/similarity.service');
const { generateReport } = require('../services/report.service');

const submission = {
  title: 'Cannot connect to MongoDB after deployment',
  description: 'After deployment, the application cannot connect to the MongoDB database.',
  category: 'Database',
  technologies: ['MongoDB', 'Node.js'],
  errorMessage: '',
};

(async () => {
  const corpus = incidents.filter((i) => i.status === 'Resolved');
  const analysis = findSimilarIncidents(submission, corpus);
  console.log(`Status: ${analysis.status} | threshold ${analysis.threshold} | corpus ${analysis.corpusSize}\n`);
  for (const m of analysis.matches) console.log(`${String(m.score).padStart(5)}  ${m.incident.incidentId}  ${m.incident.title}   [${m.matchedTerms.join(', ')}]`);
  const { generatedReport, reportMode, reportNote } = await generateReport(submission, analysis, 'INV-DEMO');
  console.log(`\n--- ${reportMode} report ${reportNote ? `(${reportNote})` : ''} ---\n`);
  console.log(generatedReport);
})();
