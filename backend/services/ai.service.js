/**
 * Optional Google Gemini AI narrative generation. Runs on the server only; the API key never reaches the browser.
 * The AI is given the submitted issue and the retrieved historical evidence, and must answer with JSON.
 * Everything it returns is validated: causes must cite incident IDs that were actually retrieved.
 * If GEMINI_API_KEY is missing or the Gemini API fails (e.g. rate limit / quota), report.service.js falls back to Template mode.
 */
const { GoogleGenAI } = require('@google/genai');
const config = require('../config/env');

const SYSTEM_PROMPT = `You help engineers investigate technical incidents using ONLY the submitted incident and the historical evidence provided.
Rules:
- Summarize the submitted incident strictly from the provided fields. Never invent missing symptoms, environments, or error messages.
- Possible causes must come ONLY from the provided historical incidents and cite their exact incident IDs.
- Never state that a cause is confirmed. Always use tentative wording such as "possible", "may", or "could indicate".
- Do not invent incidents, IDs, or facts that are not in the evidence.
- Recommended checks must be specific to the submitted error and matched historical causes, prioritized to verify or eliminate the suspected root causes. Cite historical incident IDs when based on history.
Respond with JSON only, no markdown, in exactly this shape:
{"summary": string,
 "errorAnalysis": string,
 "possibleRootCauses": [{"cause": string, "supportingIncidentIds": [string]}],
 "recommendedChecks": [{"text": string, "basedOnIncidentIds": [string]}]}`;

function isConfigured() {
  return Boolean(config.ai.apiKey && config.ai.apiKey !== 'your_google_gemini_api_key');
}

const MAX_RETRIES = 3;
const BASE_DELAY_MS = 800;

function isTransientError(err) {
  const msg = String(err?.message || err || '');
  const status = err?.status || err?.code;
  if (status === 400 || status === 401 || status === 403 || status === 404) return false;
  return (
    status === 429 ||
    status === 503 ||
    /\b(429|503|UNAVAILABLE|RESOURCE_EXHAUSTED|high demand|timed out)\b/i.test(msg)
  );
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function callModel(userContent) {
  const ai = new GoogleGenAI({ apiKey: config.ai.apiKey });

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    const timeoutPromise = new Promise((_, reject) => {
      setTimeout(() => reject(new Error('Gemini API timed out')), config.ai.timeoutMs);
    });

    try {
      const apiPromise = ai.models.generateContent({
        model: config.ai.model,
        contents: `${SYSTEM_PROMPT}\n\nIncident data:\n${userContent}`,
        config: {
          responseMimeType: 'application/json',
          temperature: 0.2,
        },
      });

      const response = await Promise.race([apiPromise, timeoutPromise]);
      if (!response || !response.text) {
        throw new Error('Gemini API returned an empty response');
      }
      return response.text;
    } catch (err) {
      const canRetry = attempt < MAX_RETRIES && isTransientError(err);
      console.warn(`[ai.service] Gemini attempt ${attempt}/${MAX_RETRIES} failed: ${err?.message || 'Unknown error'}`);
      if (!canRetry) throw err;
      await sleep(BASE_DELAY_MS * Math.pow(2, attempt - 1));
    }
  }
}

const clip = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

const CONFIRMED_CLAIM_RE = /\b(is confirmed|confirmed root cause|definitely caused by|proven cause)\b/i;

/** Validate the model output against the retrieved incident IDs. Throws if nothing usable remains. */
function validateNarrative(rawText, allowedIds) {
  const start = rawText.indexOf('{');
  const end = rawText.lastIndexOf('}');
  if (start === -1 || end === -1) throw new Error('AI response was not JSON');
  const parsed = JSON.parse(rawText.slice(start, end + 1));
  const allowed = new Set(allowedIds);

  const causes = (Array.isArray(parsed.possibleRootCauses) ? parsed.possibleRootCauses : [])
    .map((c) => ({
      cause: clip(c?.cause, 500),
      supportingIncidentIds: (Array.isArray(c?.supportingIncidentIds) ? c.supportingIncidentIds : []).filter((id) => allowed.has(id)),
    }))
    .filter((c) => c.cause && c.supportingIncidentIds.length > 0 && !CONFIRMED_CLAIM_RE.test(c.cause)); // evidence & non-confirmed rule

  if (causes.length === 0) throw new Error('AI response contained no evidence-linked causes');

  const checks = (Array.isArray(parsed.recommendedChecks) ? parsed.recommendedChecks : [])
    .map((c) => ({
      text: clip(c?.text, 400),
      incidentIds: (Array.isArray(c?.basedOnIncidentIds) ? c.basedOnIncidentIds : []).filter((id) => allowed.has(id)),
    }))
    .filter((c) => c.text)
    .slice(0, 8);

  return {
    summary: clip(parsed.summary, 600),
    errorAnalysis: clip(parsed.errorAnalysis, 600),
    possibleRootCauses: causes.slice(0, 6),
    recommendedChecks: checks,
  };
}

/**
 * @param {object} submission the new issue
 * @param {object[]} evidenceIncidents matched incidents (id, title, score, rootCause, measures, resolution)
 */
async function generateNarrative(submission, evidenceIncidents) {
  const payload = {
    newIssue: {
      title: submission.title,
      description: submission.description,
      category: submission.category,
      technologies: submission.technologies,
      errorMessage: submission.errorMessage || '',
    },
    historicalEvidence: evidenceIncidents,
  };
  const text = await callModel(JSON.stringify(payload));
  return validateNarrative(text, evidenceIncidents.map((e) => e.incidentId));
}

module.exports = { isConfigured, generateNarrative, validateNarrative };
