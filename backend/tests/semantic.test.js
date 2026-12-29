const test = require('node:test');
const assert = require('node:assert/strict');
const { semanticSimilarity } = require('../services/semantic.service');
const { findSimilarIncidents } = require('../services/similarity.service');

test('semantic similarity identifies OOMKilled and out-of-memory as related', () => {
  const historical = {
    incidentId: 'INC-PERF-001',
    title: 'Container OOMKilled due to memory exhaustion',
    description: 'Pod restarted with exit code 137 after heap limit reached.',
    category: 'Performance',
    technologies: ['Docker', 'Kubernetes'],
  };
  const query = {
    title: 'Node.js process ran out of memory',
    description: 'Service crashed because allocation failed in production.',
    category: 'Backend',
    technologies: ['Node.js'],
  };

  const score = semanticSimilarity(query, historical);
  assert.ok(score > 0.7, `Expected high semantic similarity, got ${score}`);
});

test('hybrid matching ranks semantically related memory incident above unrelated ones', () => {
  const corpus = [
    {
      incidentId: 'INC-MEM-1',
      title: 'Container OOMKilled due to memory exhaustion',
      description: 'Container killed with exit code 137.',
      category: 'Performance',
      technologies: ['Docker'],
    },
    {
      incidentId: 'INC-CSS-1',
      title: 'Button alignment broken on mobile',
      description: 'Navbar overlaps hero section on small screens.',
      category: 'Frontend',
      technologies: ['CSS', 'React'],
    },
  ];

  const query = {
    title: 'Node.js process ran out of memory',
    description: 'Application crashed with heap limit allocation failed.',
    category: 'Backend',
    technologies: ['Node.js'],
  };

  const result = findSimilarIncidents(query, corpus);
  assert.equal(result.status, 'matches_found');
  assert.equal(result.matches[0].incident.incidentId, 'INC-MEM-1');
  assert.ok(result.matches[0].semanticScore > 0);
  assert.ok(result.matches[0].score <= 100);
});

test('hybrid matching does not inflate unrelated incidents', () => {
  const corpus = [
    {
      incidentId: 'INC-DNS-1',
      title: 'DNS resolution failed for external API',
      description: 'getaddrinfo ENOTFOUND api.example.com',
      category: 'Networking',
      technologies: ['DNS'],
    },
  ];

  const query = {
    title: 'Button color contrast issue in dark mode',
    description: 'Primary button text is hard to read on dark background.',
    category: 'Frontend',
    technologies: ['CSS'],
  };

  const result = findSimilarIncidents(query, corpus);
  assert.equal(result.status, 'no_useful_matches');
  assert.equal(result.matches.length, 0);
});
