/**
 * Builds the consolidated, evidence-based investigation report.
 * Evidence (matched incidents, historical causes, corrective measures) always comes from the database.
 * AI mode only rewrites the summary, error analysis, causes and checks, and its output is validated against that evidence.
 * Template mode works without any API key.
 */
const ai = require('./ai.service');

const GENERAL_CHECKS = {
  Database: ['Confirm the database service is running and reachable from the application host.', 'Verify the connection string and credentials in the active environment.', 'Review database logs and recent configuration or access-rule changes.'],
  'Backend/API': ['Read the server logs around the time of the failure and find the first error.', 'Check recent dependency upgrades or configuration changes.', 'Reproduce the request with a tool such as curl/Postman and compare status codes and responses.'],
  Frontend: ['Open the browser console and network tab and note the first failing request or error.', 'Compare the build configuration and environment variables with the working environment.', 'Check whether the issue appears in other browsers or after a hard refresh.'],
  Deployment: ['Compare the failing environment with a working one (variables, versions, ports).', 'Read the container, CI or process-manager logs from the start of the failed run.', 'Check what changed in the most recent release.'],
  Networking: ['Test connectivity step by step (DNS, port, TLS) from the affected host.', 'Review recent firewall, security group or DNS changes.', 'Check certificates, timeouts and load balancer settings.'],
  Performance: ['Measure first: capture CPU, memory and request timing before changing anything.', 'Find the slowest endpoint or query using logs or profiling.', 'Compare behaviour under low and high load.'],
  Other: ['Collect the exact error text, time of the first failure, and what changed just before it.', 'Reproduce the problem in the simplest way you can.'],
};

const ERROR_SIGNAL_RULES = [
  {
    pattern: /\b(ECONNREFUSED|connection refused)\b/i,
    signal: 'Connection Refused (ECONNREFUSED)',
    check: 'Verify the target service is listening on the expected host/port and check firewall or network bind rules.',
  },
  {
    pattern: /\b(ETIMEDOUT|timed out|504|gateway timeout)\b/i,
    signal: 'Timeout / Gateway Timeout',
    check: 'Measure upstream response latency, check timeout thresholds, and inspect network/security-group egress rules.',
  },
  {
    pattern: /\b(502|bad gateway|upstream prematurely closed)\b/i,
    signal: 'Bad Gateway / Upstream Closed (502)',
    check: 'Inspect reverse proxy (Nginx/ALB) error logs alongside upstream process health and keep-alive timeout settings.',
  },
  {
    pattern: /\b(OOMKilled|out of memory|heap limit|exit code 137|allocation failed)\b/i,
    signal: 'Memory Exhaustion / OOM',
    check: 'Inspect container/process memory limits, heap usage, and recent memory-allocation spikes.',
  },
  {
    pattern: /\b(401|403|unauthorized|forbidden|invalid token|jwt|token expired)\b/i,
    signal: 'Authentication / Authorization Failure (401/403)',
    check: 'Verify token signing keys, expiration clocks, and role/permission middleware on the failing route.',
  },
  {
    pattern: /\b(CORS|access-control-allow-origin|preflight)\b/i,
    signal: 'CORS / Origin Policy Block',
    check: 'Inspect Access-Control-Allow-Origin headers and preflight OPTIONS responses from the backend.',
  },
  {
    pattern: /\b(ENOTFOUND|getaddrinfo|dns)\b/i,
    signal: 'DNS Resolution Failure',
    check: 'Test DNS resolution from the affected host (nslookup/dig) and verify service hostname configuration.',
  },
  {
    pattern: /\b(429|too many requests|rate limit|quota)\b/i,
    signal: 'Rate Limit / Quota Exceeded (429)',
    check: 'Check API rate-limiter thresholds, client retry bursts, and upstream quota consumption.',
  },
  {
    pattern: /\b(SSL|TLS|certificate|ERR_TLS|self signed)\b/i,
    signal: 'TLS / Certificate Error',
    check: 'Check certificate expiration, SAN/hostname match, and trusted CA chain on the client and server.',
  },
  {
    pattern: /\b(ENOSPC|no space left|disk full)\b/i,
    signal: 'Disk Space Exhaustion (ENOSPC)',
    check: 'Check disk/volume usage (df -h) and clear or rotate oversized log/temp files.',
  },
  {
    pattern: /\b(E11000|duplicate key|deadlock|lock timeout)\b/i,
    signal: 'Database Constraint / Lock Error',
    check: 'Inspect unique indexes, conflicting write operations, and long-running database transactions.',
  },
];

const LIMITATIONS = [
  'Similarity scores are text and semantic similarity estimates. They do not prove that an earlier root cause applies to this problem.',
  'Possible causes come only from historical repository records. A human engineer must verify the actual cause before acting.',
];

const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();

/** Extract factual symptoms strictly from submitted fields without inventing details. */
function extractActualSymptoms(submission) {
  const symptoms = [];
  if (submission.title) symptoms.push(`Reported issue: ${submission.title}`);
  if (submission.description) symptoms.push(`Observed behaviour: ${submission.description}`);
  if (submission.category) symptoms.push(`Affected area: ${submission.category}`);
  if (submission.severity || submission.priority) {
    symptoms.push(`Classification: ${submission.severity || 'Medium'} severity, ${submission.priority || 'P3'} priority`);
  }
  if (submission.technologies?.length) {
    symptoms.push(`Affected technologies: ${submission.technologies.join(', ')}`);
  }
  return symptoms;
}

/** Analyze only the error message text actually submitted by the user. */
function analyzeError(submission) {
  const raw = String(submission.errorMessage || '').trim();
  if (!raw) {
    return {
      hasError: false,
      errorMessage: '',
      detectedSignals: [],
      summary: 'No error message or log excerpt was provided in the submission.',
    };
  }
  const matchedRules = ERROR_SIGNAL_RULES.filter((r) => r.pattern.test(raw));
  const detectedSignals = matchedRules.map((r) => r.signal);
  const summary = detectedSignals.length > 0
    ? `Submitted error text contains ${detectedSignals.length} technical signal(s): ${detectedSignals.join(', ')}.`
    : 'An error message was submitted, though it did not match a predefined error code pattern; exact text is preserved for matching.';

  return {
    hasError: true,
    errorMessage: raw.slice(0, 600),
    detectedSignals,
    summary,
    signalChecks: matchedRules.map((r) => r.check),
  };
}

/** Group historical causes and corrective measures, each linked to the incidents that support it. */
function buildEvidence(matches) {
  const causeMap = new Map();
  const measureMap = new Map();
  for (const { incident, score, relevance } of matches) {
    const id = incident.incidentId;
    if (incident.rootCause) {
      const key = norm(incident.rootCause);
      const entry = causeMap.get(key) || { cause: incident.rootCause, supportingIncidentIds: [], topScore: 0, relevance: relevance || 'Low' };
      entry.supportingIncidentIds.push(id);
      if (score > entry.topScore) {
        entry.topScore = score;
        entry.relevance = relevance || entry.relevance;
      }
      causeMap.set(key, entry);
    }
    for (const measure of incident.correctiveMeasures || []) {
      const key = norm(measure);
      const entry = measureMap.get(key) || { text: measure, incidentIds: [] };
      if (!entry.incidentIds.includes(id)) entry.incidentIds.push(id);
      measureMap.set(key, entry);
    }
  }
  return {
    causes: [...causeMap.values()].sort((a, b) => b.topScore - a.topScore),
    measures: [...measureMap.values()],
  };
}

function buildConfidenceAssessment(analysis) {
  const { status, matches, corpusSize, threshold } = analysis;
  if (status !== 'matches_found' || !matches.length) {
    return {
      level: 'Insufficient',
      highCount: 0,
      mediumCount: 0,
      lowCount: 0,
      topScore: 0,
      summary: status === 'empty_repository'
        ? 'Insufficient historical evidence: the repository currently contains no resolved incidents.'
        : `Insufficient historical evidence: none of the ${corpusSize} resolved incidents reached the similarity threshold of ${threshold}.`,
    };
  }
  const highCount = matches.filter((m) => m.relevance === 'High').length;
  const mediumCount = matches.filter((m) => m.relevance === 'Medium').length;
  const lowCount = matches.filter((m) => m.relevance === 'Low').length;
  const topScore = matches[0].score;
  const level = highCount > 0 ? 'High' : mediumCount > 0 ? 'Medium' : 'Low';
  const summary = level === 'High'
    ? `High confidence in historical relevance: ${highCount} High-relevance match(es) found (top score ${topScore}/100). Verify suspected causes before applying fixes.`
    : level === 'Medium'
      ? `Moderate confidence: ${mediumCount} Medium-relevance match(es) found (top score ${topScore}/100). Use matched incidents as investigative leads only.`
      : `Low confidence: matches scored below 30/100 (top score ${topScore}/100). Treat historical causes as weak leads and prioritize direct diagnostics.`;

  return { level, highCount, mediumCount, lowCount, topScore, summary };
}

function matchingSummary(analysis) {
  const { status, threshold, matches, corpusSize } = analysis;
  if (status === 'insufficient_input') return 'The description was too short to compare. Add more detail, such as what failed, where, and any error text.';
  if (status === 'empty_repository') return 'There are no resolved incidents in the repository to compare against. Add resolved incident records first.';
  if (status === 'no_useful_matches') {
    return `Compared against ${corpusSize} resolved incidents using hybrid TF-IDF and semantic similarity. None scored at or above the minimum threshold of ${threshold}.`;
  }
  const best = matches[0];
  return `Compared against ${corpusSize} resolved incidents using hybrid TF-IDF and semantic similarity. ${matches.length} scored at or above ${threshold}. Top match: ${best.incident.incidentId} (${best.score}/100, ${best.relevance || 'Low'} relevance).`;
}

function problemSummary(submission) {
  const tech = submission.technologies?.length ? ` Affected technologies: ${submission.technologies.join(', ')}.` : '';
  const severity = submission.severity || 'Medium';
  const priority = submission.priority || 'P3';
  const err = submission.errorMessage
    ? ` Reported error: "${submission.errorMessage.slice(0, 220)}".`
    : ' No error message was provided.';
  return `${submission.title} (${submission.category}, ${severity}/${priority}).${tech}${err}`;
}

function templateChecks(submission, errorAnalysis, evidence, hasMatches) {
  const checks = [];
  const seen = new Set();
  const pushUnique = (item) => {
    const k = norm(item.text);
    if (!seen.has(k)) {
      seen.add(k);
      checks.push(item);
    }
  };

  for (const text of errorAnalysis.signalChecks || []) {
    pushUnique({ text, basis: 'error_signal', incidentIds: [] });
  }
  if (hasMatches) {
    for (const m of evidence.measures.slice(0, 5)) {
      pushUnique({ text: `Verify whether this earlier corrective measure applies: ${m.text}`, basis: 'historical', incidentIds: m.incidentIds });
    }
  }
  if (checks.length < 3 || !hasMatches) {
    for (const text of GENERAL_CHECKS[submission.category] || GENERAL_CHECKS.Other) {
      pushUnique({ text, basis: 'general', incidentIds: [] });
    }
  }
  if (!hasMatches) {
    pushUnique({ text: 'Investigate manually, then record the verified root cause and resolution as a new incident.', basis: 'general', incidentIds: [] });
  }
  return checks.slice(0, 8);
}

function buildTemplateReport(submission, analysis, investigationId) {
  const hasMatches = analysis.matches.length > 0;
  const evidence = buildEvidence(analysis.matches);
  const actualSymptoms = extractActualSymptoms(submission);
  const errorAnalysis = analyzeError(submission);
  const confidenceAssessment = buildConfidenceAssessment(analysis);

  return {
    investigationId,
    mode: 'Template',
    matchingStatus: analysis.status,
    problemSummary: problemSummary(submission),
    actualSymptoms,
    errorAnalysis,
    matchingSummary: matchingSummary(analysis),
    relatedIncidents: analysis.matches.map(({ incident, score, relevance, matchedTerms }) => ({
      incidentId: incident.incidentId,
      title: incident.title,
      score,
      relevance: relevance || 'Low',
      resolution: incident.resolution,
      matchedTerms,
    })),
    possibleRootCauses: evidence.causes.map((c) => ({
      ...c,
      note: 'Possible cause from historical records (unconfirmed). Requires engineer verification.',
    })),
    correctiveMeasures: evidence.measures,
    recommendedChecks: templateChecks(submission, errorAnalysis, evidence, hasMatches),
    confidenceAssessment,
    limitations: hasMatches
      ? LIMITATIONS
      : ['The repository did not provide enough evidence for this problem. No cause is suggested.', ...LIMITATIONS],
  };
}

/** Plain-text/markdown rendering, stored with the investigation and usable for copy/export. */
function renderReportText(data, submission) {
  const L = [];
  L.push('# Smart Root Discovery: Investigation Report', '');
  L.push(`Investigation ID: ${data.investigationId}`, `Report mode: ${data.mode}`, `Submitted problem: ${submission.title}`, '');
  L.push('## 1. Problem summary', data.problemSummary, '');
  L.push('## 2. Actual symptoms (confirmed from submission)');
  for (const s of data.actualSymptoms || []) L.push(`- ${s}`);
  L.push('', '## 3. Error analysis');
  L.push(data.errorAnalysis?.summary || 'No error analysis available.');
  if (data.errorAnalysis?.errorMessage) L.push(`Error excerpt: ${data.errorAnalysis.errorMessage}`);
  L.push('', '## 4. Matching historical incidents & similarity scores', data.matchingSummary);
  if (!data.relatedIncidents.length) L.push('No related historical incidents met the similarity threshold.');
  for (const i of data.relatedIncidents) L.push(`- ${i.incidentId} (${i.score}/100, ${i.relevance || 'Low'} relevance): ${i.title}`);
  L.push('', '## 5. Evidence-based possible root causes (not confirmed)');
  if (!data.possibleRootCauses.length) L.push('None. Insufficient historical evidence to suggest a root cause.');
  for (const c of data.possibleRootCauses) L.push(`- ${c.cause} [Evidence: ${c.supportingIncidentIds.join(', ')}]`);
  L.push('', '## 6. Recommended investigation steps');
  for (const c of data.recommendedChecks) L.push(`- ${c.text}${c.incidentIds?.length ? ` [Based on ${c.incidentIds.join(', ')}]` : ''}`);
  L.push('', '## 7. Previously successful solutions');
  if (!data.correctiveMeasures.length) L.push('None recorded for the matched incidents.');
  for (const m of data.correctiveMeasures) L.push(`- ${m.text} [${m.incidentIds.join(', ')}]`);
  L.push('', '## 8. Confidence and evidence assessment');
  L.push(`Level: ${data.confidenceAssessment?.level || 'Insufficient'} — ${data.confidenceAssessment?.summary || ''}`);
  L.push('', '## 9. Limitations');
  for (const l of data.limitations) L.push(`- ${l}`);
  return L.join('\n');
}

/**
 * Create the report. Tries AI mode when a key is configured and there is evidence; otherwise (or on any
 * AI failure) falls back to the template so the user always gets a report.
 */
async function generateReport(submission, analysis, investigationId) {
  const base = buildTemplateReport(submission, analysis, investigationId);
  let data = base;
  let note = ai.isConfigured() ? '' : 'Template report: no AI API key is configured.';

  if (ai.isConfigured() && analysis.matches.length > 0) {
    try {
      const evidenceIncidents = analysis.matches.map(({ incident, score, relevance }) => ({
        incidentId: incident.incidentId,
        title: incident.title,
        score,
        relevance: relevance || 'Low',
        rootCause: incident.rootCause,
        correctiveMeasures: incident.correctiveMeasures,
        resolution: incident.resolution,
      }));
      const narrative = await ai.generateNarrative(submission, evidenceIncidents);
      data = {
        ...base,
        mode: 'AI',
        problemSummary: narrative.summary || base.problemSummary,
        errorAnalysis: {
          ...base.errorAnalysis,
          summary: narrative.errorAnalysis || base.errorAnalysis.summary,
        },
        possibleRootCauses: narrative.possibleRootCauses.map((c) => ({
          ...c,
          note: 'AI-worded from historical records (unconfirmed). Requires engineer verification.',
        })),
        recommendedChecks: narrative.recommendedChecks.map((c) => ({
          text: c.text,
          basis: c.incidentIds.length ? 'historical' : 'general',
          incidentIds: c.incidentIds,
        })),
      };
      if (data.recommendedChecks.length === 0) data.recommendedChecks = base.recommendedChecks;
    } catch (err) {
      note = `AI generation failed (${err.message}). Showing the template report instead.`;
    }
  } else if (ai.isConfigured()) {
    note = 'Template report: there were no matched incidents to send to the AI.';
  }

  return { reportData: data, generatedReport: renderReportText(data, submission), reportMode: data.mode, reportNote: note };
}

module.exports = {
  buildEvidence, buildTemplateReport, renderReportText, generateReport,
  extractActualSymptoms, analyzeError, buildConfidenceAssessment,
};
