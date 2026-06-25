/**
 * routes/alerts.js
 * Express router for alert log retrieval and cleanup.
 */

'use strict';

const express = require('express');
const router = express.Router();
const db = require('../database/db');
const { requireRole } = require('../middleware/auth');

// ---------------------------------------------------------------------------
// GET /api/alerts?limit=50 - get recent alert logs
// ---------------------------------------------------------------------------
router.get('/api/alerts', async (req, res) => {
  try {
    const limit = Number(req.query.limit) || 50;
    const alerts = await db.getAlertLogs(limit);
    res.json({ success: true, data: alerts });
  } catch (err) {
    console.error('[alerts] GET /api/alerts error:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// ---------------------------------------------------------------------------
// DELETE /api/alerts - clear all alert logs
// ---------------------------------------------------------------------------
router.delete('/api/alerts', requireRole(['super_admin']), async (req, res) => {
  try {
    await db.clearAlertLogs();
    res.json({ success: true, message: 'All alerts cleared' });
  } catch (err) {
    console.error('[alerts] DELETE /api/alerts error:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;
