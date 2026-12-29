const app = require('./app');
const config = require('./config/env');
const { connectDB } = require('./config/db');
const ai = require('./services/ai.service');

(async () => {
  try {
    await connectDB();
  } catch {
    process.exit(1); // connectDB already printed a clear message
  }
  app.listen(config.port, () => {
    console.log(`Smart Root Discovery API running on http://localhost:${config.port}`);
    console.log(`Report mode: ${ai.isConfigured() ? 'AI (template fallback on failure)' : 'Template (no AI_API_KEY set)'}`);
  });
})();
