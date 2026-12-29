const express = require('express');
const mongoose = require('mongoose');
const ai = require('../services/ai.service');
const validateObjectId = require('../middleware/validateObjectId');
const { optionalAuth, requireAuth, requireRole } = require('../middleware/auth');
const incidents = require('../controllers/incident.controller');
const investigations = require('../controllers/investigation.controller');
const dashboard = require('../controllers/dashboard.controller');
const feedback = require('../controllers/feedback.controller');
const auth = require('../controllers/auth.controller');

const router = express.Router();

router.get('/health', (req, res) => {
  const connected = mongoose.connection.readyState === 1;
  res.status(connected ? 200 : 503).json({
    success: connected,
    status: connected ? 'ok' : 'degraded',
    database: connected ? 'connected' : 'disconnected',
    reportMode: ai.isConfigured() ? 'AI (with template fallback)' : 'Template',
    uptimeSeconds: Math.round(process.uptime()),
  });
});

// Authentication & User Management
router.post('/auth/register', auth.register);
router.post('/auth/login', auth.login);
router.get('/auth/me', requireAuth, auth.me);
router.get('/auth/users', requireAuth, requireRole('Admin'), auth.listUsers);
router.patch('/auth/users/:id/role', validateObjectId, requireAuth, requireRole('Admin'), auth.updateUserRole);

// Incident repository
router.get('/incidents', incidents.list);
router.post('/incidents', optionalAuth, incidents.create);
// "analyze" and "check-duplicates" must be declared before "/incidents/:id" so they are not read as IDs.
router.post('/incidents/analyze', optionalAuth, investigations.analyze);
router.post('/incidents/check-duplicates', incidents.checkDuplicates);
router.get('/incidents/:id', validateObjectId, incidents.getOne);
router.put('/incidents/:id', validateObjectId, optionalAuth, incidents.update);
router.delete('/incidents/:id', validateObjectId, requireAuth, requireRole('Admin'), incidents.remove);

// Investigations and dashboard
router.get('/investigations', investigations.list);
router.get('/investigations/:id', validateObjectId, investigations.getOne);
router.get('/investigations/:id/pdf', validateObjectId, investigations.downloadPdf);
router.get('/investigations/:id/feedback', validateObjectId, feedback.listForInvestigation);
router.post('/investigations/:id/feedback', validateObjectId, optionalAuth, feedback.createForInvestigation);
router.get('/dashboard/stats', dashboard.stats);

module.exports = router;
