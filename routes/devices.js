/**
 * routes/devices.js
 * Express router for device CRUD, ping history, dashboard summary,
 * and manual NVR recording checks.
 */

'use strict';

const express = require('express');
const router = express.Router();
const db = require('../database/db');

// Helper to check role permission for device type
function hasPermission(user, type) {
  if (!user) return false;
  if (user.role === 'super_admin') return true;
  if (type === 'NVR' || type === 'CAM') {
    return user.role === 'nvr_admin';
  }
  if (type === 'ATM' || type === 'CRM') {
    return user.role === 'atm_admin';
  }
  return false;
}

// ---------------------------------------------------------------------------
// GET /api/devices - list all devices (optional ?type=NVR|CAM|ATM|CRM)
// ---------------------------------------------------------------------------
router.get('/api/devices', async (req, res) => {
  try {
    const { type } = req.query;
    if (type && !['NVR', 'CAM', 'ATM', 'CRM'].includes(type)) {
      return res.status(400).json({ success: false, error: 'Invalid device type' });
    }
    const devices = await db.getDevices(type);
    res.json({ success: true, data: devices });
  } catch (err) {
    console.error('[devices] GET /api/devices error:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// ---------------------------------------------------------------------------
// GET /api/dashboard - summary stats for the dashboard
// ---------------------------------------------------------------------------
router.get('/api/dashboard', async (req, res) => {
  try {
    const [total, online, offline, nvrCount, camCount, atmCount, crmCount, criticalAlerts] = await Promise.all([
      db.countDevices(),
      db.countOnline(),
      db.countOffline(),
      db.countByType('NVR'),
      db.countByType('CAM'),
      db.countByType('ATM'),
      db.countByType('CRM'),
      db.getCriticalDevices()
    ]);

    res.json({
      success: true,
      data: { total, online, offline, nvrCount, camCount, atmCount, crmCount, criticalAlerts },
    });
  } catch (err) {
    console.error('[devices] GET /api/dashboard error:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// ---------------------------------------------------------------------------
// GET /api/devices/:id - get single device
// ---------------------------------------------------------------------------
router.get('/api/devices/:id', async (req, res) => {
  try {
    const device = await db.getDevice(Number(req.params.id));
    if (!device) {
      return res.status(404).json({ success: false, error: 'Device not found' });
    }
    res.json({ success: true, data: device });
  } catch (err) {
    console.error('[devices] GET /api/devices/:id error:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// ---------------------------------------------------------------------------
// POST /api/devices - add a new device
// ---------------------------------------------------------------------------
router.post('/api/devices', async (req, res) => {
  try {
    const { name, ip, type, location, notes, hik_username, hik_password, parent_nvr_id } = req.body;

    if (!name || !ip || !type) {
      return res.status(400).json({ success: false, error: 'name, ip, and type are required' });
    }
    if (!['NVR', 'CAM', 'ATM', 'CRM'].includes(type)) {
      return res.status(400).json({ success: false, error: 'type must be NVR, CAM, ATM, or CRM' });
    }

    // Role validation
    if (!hasPermission(req.user, type)) {
      return res.status(403).json({ success: false, error: `Forbidden. You do not have permission to manage ${type} devices.` });
    }

    const device = await db.addDevice({
      name,
      ip,
      type,
      location: location || '',
      notes: notes || '',
      hik_username: hik_username || 'admin',
      hik_password: hik_password || '',
      parent_nvr_id: parent_nvr_id || null,
    });

    res.status(201).json({ success: true, data: device });
  } catch (err) {
    console.error('[devices] POST /api/devices error:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// ---------------------------------------------------------------------------
// PUT /api/devices/:id - update a device
// ---------------------------------------------------------------------------
router.put('/api/devices/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const existing = await db.getDevice(id);
    if (!existing) {
      return res.status(404).json({ success: false, error: 'Device not found' });
    }

    const { name, ip, type, location, notes, hik_username, hik_password, parent_nvr_id } = req.body;

    const newType = type !== undefined ? type : existing.type;
    if (!['NVR', 'CAM', 'ATM', 'CRM'].includes(newType)) {
      return res.status(400).json({ success: false, error: 'type must be NVR, CAM, ATM, or CRM' });
    }

    // Role validation (must have permission for BOTH existing and new type!)
    if (!hasPermission(req.user, existing.type) || !hasPermission(req.user, newType)) {
      return res.status(403).json({ success: false, error: `Forbidden. You do not have permission to manage this device.` });
    }

    const device = await db.updateDevice(id, {
      name: name !== undefined ? name : existing.name,
      ip: ip !== undefined ? ip : existing.ip,
      type: newType,
      location: location !== undefined ? location : existing.location,
      notes: notes !== undefined ? notes : existing.notes,
      hik_username: hik_username !== undefined ? hik_username : existing.hik_username,
      hik_password: hik_password !== undefined ? hik_password : existing.hik_password,
      parent_nvr_id: parent_nvr_id !== undefined ? parent_nvr_id : existing.parent_nvr_id,
    });

    res.json({ success: true, data: device });
  } catch (err) {
    console.error('[devices] PUT /api/devices/:id error:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// ---------------------------------------------------------------------------
// DELETE /api/devices/:id - delete a device
// ---------------------------------------------------------------------------
router.delete('/api/devices/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const existing = await db.getDevice(id);
    if (!existing) {
      return res.status(404).json({ success: false, error: 'Device not found' });
    }

    // Role validation
    if (!hasPermission(req.user, existing.type)) {
      return res.status(403).json({ success: false, error: `Forbidden. You do not have permission to delete ${existing.type} devices.` });
    }

    await db.deleteDevice(id);
    res.json({ success: true, message: 'Device deleted' });
  } catch (err) {
    console.error('[devices] DELETE /api/devices/:id error:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// ---------------------------------------------------------------------------
// GET /api/devices/:id/ping-history?hours=24
// ---------------------------------------------------------------------------
router.get('/api/devices/:id/ping-history', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const hours = Number(req.query.hours) || 24;
    const device = await db.getDevice(id);
    if (!device) {
      return res.status(404).json({ success: false, error: 'Device not found' });
    }
    const history = await db.getDevicePingHistory(id, hours);
    res.json({ success: true, data: history });
  } catch (err) {
    console.error('[devices] GET /ping-history error:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// ---------------------------------------------------------------------------
// POST /api/devices/:id/check-nvr - trigger manual NVR recording check
// ---------------------------------------------------------------------------
router.post('/api/devices/:id/check-nvr', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const device = await db.getDevice(id);
    if (!device) {
      return res.status(404).json({ success: false, error: 'Device not found' });
    }
    if (device.type !== 'NVR') {
      return res.status(400).json({ success: false, error: 'Device is not an NVR' });
    }

    // Lazy-load hikvision service to avoid circular deps at module parse time
    const { checkSingleNvr } = require('../services/hikvisionService');
    const result = await checkSingleNvr(id);
    res.json({ success: true, data: result });
  } catch (err) {
    console.error('[devices] POST /check-nvr error:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;
