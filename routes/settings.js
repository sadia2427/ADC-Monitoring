/**
 * routes/settings.js
 * Express router for reading / writing application settings,
 * and for sending test email & SMS notifications.
 */

'use strict';

const express = require('express');
const router = express.Router();
const nodemailer = require('nodemailer');
const db = require('../database/db');
const { requireRole } = require('../middleware/auth');

// ---------------------------------------------------------------------------
// GET /api/settings - return all settings as { key: value }
// ---------------------------------------------------------------------------
router.get('/api/settings', async (req, res) => {
  try {
    const settings = await db.getSettings();
    res.json({ success: true, data: settings });
  } catch (err) {
    console.error('[settings] GET /api/settings error:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// ---------------------------------------------------------------------------
// PUT /api/settings - bulk-update settings
// Body: { key1: value1, key2: value2, ... }
// ---------------------------------------------------------------------------
router.put('/api/settings', requireRole(['super_admin']), async (req, res) => {
  try {
    const updates = req.body;
    if (!updates || typeof updates !== 'object') {
      return res.status(400).json({ success: false, error: 'Request body must be a JSON object' });
    }

    for (const [key, value] of Object.entries(updates)) {
      await db.updateSetting(key, value);
    }

    const settings = await db.getSettings();
    res.json({ success: true, data: settings });
  } catch (err) {
    console.error('[settings] PUT /api/settings error:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// ---------------------------------------------------------------------------
// POST /api/settings/test-email - send a test email
// Body: { to: 'recipient@example.com' }
// ---------------------------------------------------------------------------
router.post('/api/settings/test-email', requireRole(['super_admin']), async (req, res) => {
  try {
    const { to } = req.body;
    if (!to) {
      return res.status(400).json({ success: false, error: '"to" email address is required' });
    }

    const settings = await db.getSettings();

    if (!settings.smtp_host) {
      return res.status(400).json({ success: false, error: 'SMTP host is not configured' });
    }

    const transportOptions = {
      host: settings.smtp_host,
      port: Number(settings.smtp_port) || 587,
      secure: settings.smtp_secure === 'true',
    };

    // Only set auth if credentials are provided
    if (settings.smtp_user) {
      transportOptions.auth = {
        user: settings.smtp_user,
        pass: settings.smtp_pass || '',
      };
    }

    const transporter = nodemailer.createTransport(transportOptions);

    const info = await transporter.sendMail({
      from: settings.smtp_from || settings.smtp_user || 'adc-monitor@localhost',
      to,
      subject: '[ADC Monitor] Test Email',
      text: 'This is a test email from the ADC NVR & Camera Monitoring Dashboard. If you received this, your SMTP settings are configured correctly.',
      html: `
        <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
          <h2 style="color:#2563eb;">ADC Monitor – Test Email</h2>
          <p>This is a test email from the <strong>ADC NVR &amp; Camera Monitoring Dashboard</strong>.</p>
          <p>If you received this, your SMTP settings are configured correctly.</p>
          <hr style="border:none;border-top:1px solid #e5e7eb;margin:20px 0;">
          <p style="color:#6b7280;font-size:12px;">Sent at ${new Date().toLocaleString()}</p>
        </div>
      `,
    });

    res.json({ success: true, message: `Test email sent to ${to}`, messageId: info.messageId });
  } catch (err) {
    console.error('[settings] POST /test-email error:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// ---------------------------------------------------------------------------
// POST /api/settings/test-sms - send a test SMS via HTTP API
// Body: { phone: '1234567890', message: 'test message' }
// ---------------------------------------------------------------------------
router.post('/api/settings/test-sms', requireRole(['super_admin']), async (req, res) => {
  try {
    const { phone, message } = req.body;
    if (!phone) {
      return res.status(400).json({ success: false, error: '"phone" number is required' });
    }

    const settings = await db.getSettings();

    if (!settings.sms_api_url) {
      return res.status(400).json({ success: false, error: 'SMS API URL is not configured' });
    }

    const smsMessage = message || 'ADC Monitor test SMS';

    // Build the request body by replacing placeholders in the template
    let bodyStr = (settings.sms_api_body_template || '{}')
      .replace(/\{\{message\}\}/g, smsMessage)
      .replace(/\{\{phone\}\}/g, phone);

    let headers = {};
    try {
      headers = JSON.parse(settings.sms_api_headers || '{}');
    } catch (_) {
      headers = { 'Content-Type': 'application/json' };
    }

    const method = (settings.sms_api_method || 'POST').toUpperCase();

    const fetchOptions = {
      method,
      headers,
    };

    // Only attach body for methods that support it
    if (method !== 'GET' && method !== 'HEAD') {
      fetchOptions.body = bodyStr;
    }

    const response = await fetch(settings.sms_api_url, fetchOptions);
    const responseText = await response.text();

    if (!response.ok) {
      return res.status(502).json({
        success: false,
        error: `SMS API returned HTTP ${response.status}`,
        detail: responseText,
      });
    }

    res.json({ success: true, message: `Test SMS sent to ${phone}`, apiResponse: responseText });
  } catch (err) {
    console.error('[settings] POST /test-sms error:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;
