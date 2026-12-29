require('dotenv').config();

// All configuration is read from environment variables in one place.
const num = (value, fallback) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};

module.exports = {
  port: num(process.env.PORT, 5000),
  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/smart-root-discovery',
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  match: {
    // Minimum similarity score (0-100) for an incident to count as a match.
    threshold: num(process.env.MATCH_THRESHOLD, 20),
    // Relevance tier thresholds (0-100).
    highRelevanceThreshold: num(process.env.MATCH_HIGH_THRESHOLD, 60),
    mediumRelevanceThreshold: num(process.env.MATCH_MEDIUM_THRESHOLD, 30),
    // Maximum number of matched incidents used in a report.
    limit: num(process.env.MATCH_LIMIT, 5),
  },
  ai: {
    // Leave GEMINI_API_KEY empty to run in template (demo) mode.
    apiKey: process.env.GEMINI_API_KEY || '',
    model: process.env.AI_MODEL || 'gemini-3.5-flash-lite',
    timeoutMs: num(process.env.AI_TIMEOUT_MS, 20000),
  },
  auth: {
    jwtSecret: process.env.JWT_SECRET || 'smart-root-discovery-dev-secret-change-in-production',
    tokenTtlSeconds: num(process.env.JWT_TTL_SECONDS, 7 * 24 * 60 * 60),
  },
};
