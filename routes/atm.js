/**
 * routes/atm.js
 * Express router for external ATM status ingestion API.
 * Allows external systems to update ATM balance and malfunction errors.
 */

'use strict';

const express = require('express');
const router = express.Router();
const db = require('../database/db');

// ---------------------------------------------------------------------------
// POST /api/atm/status - Update ATM status from external monitoring tool
// Query: ?apiKey=xxxx
// Header: x-api-key: xxxx
// Body: { ip: '10.0.0.10', balance: 350000, status: 'Card Reader Error', is_online: true }
// ---------------------------------------------------------------------------
router.post('/api/atm/status', async (req, res) => {
  try {
    // 1. Verify API key
    const settings = await db.getSettings();
    const configuredApiKey = settings.atm_api_key || 'adc_atm_secret_key_2026';
    const requestApiKey = req.query.apiKey || req.headers['x-api-key'];

    if (!requestApiKey || requestApiKey !== configuredApiKey) {
      return res.status(401).json({ success: false, error: 'Unauthorized. Invalid API key.' });
    }

    // 2. Validate request body
    const { ip, name, balance, status, is_online } = req.body;
    if (!ip && !name) {
      return res.status(400).json({ success: false, error: 'Missing required field: ip or name' });
    }

    // 3. Find or auto-create the device
    const devices = await db.getDevices();
    let device = devices.find(d => 
      (ip && d.ip === ip) || 
      (name && d.name.toLowerCase() === name.toLowerCase())
    );

    if (!device) {
      const newName = name || `ATM-${ip.replace(/\./g, '-')}`;
      console.log(`[atm-api] Device '${newName}' not found. Auto-creating ATM device.`);
      device = await db.addDevice({
        name: newName,
        ip: ip || '0.0.0.0',
        type: 'ATM',
        location: 'Auto Registered',
        notes: 'Registered automatically via ATM status API',
      });
    } else if (device.type !== 'ATM') {
      return res.status(400).json({
        success: false,
        error: `Device at IP ${ip} is of type ${device.type}, not ATM.`,
      });
    }

    // 4. Update ATM balance and status
    const currentBalance = balance !== undefined ? Number(balance) : device.atm_balance;
    const currentStatus = status !== undefined ? String(status) : (device.atm_status || 'Normal');
    
    await db.updateAtmStatus(device.id, {
      balance: currentBalance,
      status: currentStatus,
    });

    // 5. Optionally update online/offline status
    let updatedIsOnline = device.is_online;
    let downSince = device.down_since;
    let consecutiveFailures = device.consecutive_failures;
    let emailAlertSent = device.email_alert_sent;
    let smsAlertSent = device.sms_alert_sent;

    if (is_online !== undefined) {
      const isOnlineBool = is_online === true || is_online === 1 || is_online === 'true';
      updatedIsOnline = isOnlineBool ? 1 : 0;
      
      if (isOnlineBool) {
        downSince = null;
        consecutiveFailures = 0;
        emailAlertSent = 0;
        smsAlertSent = 0;
      } else {
        if (!downSince) {
          downSince = new Date().toLocaleString();
        }
        consecutiveFailures = Math.max(1, consecutiveFailures + 1);
      }

      await db.updateDeviceStatus(device.id, {
        isOnline: updatedIsOnline,
        lastPingTime: new Date().toLocaleString(),
        lastLatency: isOnlineBool ? 5 : null, // dummy latency
        lastPacketLoss: isOnlineBool ? 0 : 100,
        consecutiveFailures,
        downSince,
        emailAlertSent,
        smsAlertSent,
      });
    }

    // Get the final updated device object
    const updatedDevice = await db.getDevice(device.id);

    // 6. Broadcast real-time update via Socket.IO
    const io = req.app.get('io');
    if (io) {
      io.emit('status_update');
      io.emit('device_update', updatedDevice);
    }

    res.json({
      success: true,
      message: 'ATM status updated successfully',
      data: updatedDevice,
    });
  } catch (err) {
    console.error('[atm-api] POST /api/atm/status error:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;
