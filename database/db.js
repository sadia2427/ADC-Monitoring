/**
 * database/db.js
 * Pure JSON-based storage layer to completely avoid native SQLite compilation issues.
 * All API functions are asynchronous (returning Promises) to match the route expectations.
 */

'use strict';

const fs = require('fs').promises;
const path = require('path');
const crypto = require('crypto');

const DB_PATH = path.join(__dirname, 'monitor-data.json');

// In-memory data store
let store = {
  devices: [],
  ping_results: [],
  nvr_status: [],
  atm_status: [],
  alert_log: [],
  settings: {},
  users: []
};

// Password Hashing helper
function hashPassword(password) {
  const salt = 'adc_monitor_salt'; 
  return crypto.pbkdf2Sync(password, salt, 1000, 64, 'sha512').toString('hex');
}

// ---------------------------------------------------------------------------
// Database initialisation
// ---------------------------------------------------------------------------
async function initDB() {
  try {
    const data = await fs.readFile(DB_PATH, 'utf8');
    store = JSON.parse(data);
    // Clear stale NVR status on startup — will be repopulated by hikvisionService within 10 seconds
    store.nvr_status = [];
  } catch (err) {
    if (err.code !== 'ENOENT') {
      console.error('[db] CRITICAL ERROR reading JSON DB:', err);
      // Exit process to prevent wiping data with default store
      process.exit(1);
    }
  }

  // Seed default settings if missing
  const DEFAULT_SETTINGS = {
    smtp_host: '',
    smtp_port: '587',
    smtp_user: '',
    smtp_pass: '',
    smtp_from: '',
    smtp_secure: 'false',
    email_recipients: '',
    sms_api_url: '',
    sms_api_method: 'POST',
    sms_api_headers: '{"Content-Type": "application/json"}',
    sms_api_body_template: '{}',
    sms_recipients: '',
    ping_interval_minutes: '5',
    nvr_check_interval_minutes: '15',
    email_alert_after_minutes: '60',
    sms_alert_after_minutes: '120',
    atm_api_key: 'adc_atm_secret_key_2026',
  };

  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    if (store.settings[key] === undefined) {
      store.settings[key] = value;
    }
  }

  // Seed default users if empty
  if (store.users.length === 0) {
    store.users.push(
      { id: 1, username: 'admin', password_hash: hashPassword('admin123'), role: 'super_admin', created_at: new Date().toLocaleString() },
      { id: 2, username: 'nvr', password_hash: hashPassword('nvr123'), role: 'nvr_admin', created_at: new Date().toLocaleString() },
      { id: 3, username: 'atm', password_hash: hashPassword('atm123'), role: 'atm_admin', created_at: new Date().toLocaleString() }
    );
  }

  await saveDB();
}

async function saveDB() {
  try {
    await fs.writeFile(DB_PATH, JSON.stringify(store, null, 2), 'utf8');
  } catch (err) {
    console.error('[db] Error saving JSON DB:', err);
  }
}

// ---------------------------------------------------------------------------
// Exported helper functions (All Async)
// ---------------------------------------------------------------------------

function enrichDevice(d) {
  if (!d) return null;
  const clone = { ...d };

  // Join ATM status
  const atm = store.atm_status.find(a => a.device_id === d.id);
  if (atm) {
    clone.atm_balance = atm.balance;
    clone.atm_status = atm.status;
    clone.atm_last_updated = atm.last_updated;
  } else {
    clone.atm_balance = null;
    clone.atm_status = null;
    clone.atm_last_updated = null;
  }

  // Join NVR recording status (most recent entry)
  if (d.type === 'NVR') {
    const nvrStatuses = store.nvr_status
      .filter(n => n.device_id === d.id)
      .sort((a, b) => {
        // Use numeric id as tiebreaker — highest id = most recent insert
        const aId = a.id || 0;
        const bId = b.id || 0;
        return bId - aId;
      });
    const latestNvr = nvrStatuses[0];
    clone.nvr_recording = latestNvr ? (latestNvr.is_recording === 1 || latestNvr.is_recording === true ? 1 : 0) : 0;
    clone.nvr_last_recording = latestNvr ? latestNvr.last_recording_date : null;
    clone.nvr_last_checked = latestNvr ? latestNvr.checked_at : null;
  }

  return clone;
}

async function getDevices(type) {
  let list = store.devices;
  if (type) {
    list = list.filter(d => d.type === type);
  }
  return list.map(enrichDevice).sort((a, b) => {
    if (a.type !== b.type) return a.type.localeCompare(b.type);
    return a.name.localeCompare(b.name);
  });
}

async function getDevice(id) {
  const d = store.devices.find(d => d.id === id);
  return enrichDevice(d);
}

async function addDevice({ name, ip, type, location = '', notes = '', hik_username = 'admin', hik_password = '', parent_nvr_id = null }) {
  const maxId = store.devices.reduce((max, d) => Math.max(max, d.id), 0);
  const newId = maxId + 1;
  
  const newDevice = {
    id: newId,
    name, ip, type, location, notes, hik_username, hik_password, parent_nvr_id,
    is_online: 0,
    last_ping_time: null,
    last_latency: null,
    last_packet_loss: null,
    consecutive_failures: 0,
    down_since: null,
    email_alert_sent: 0,
    sms_alert_sent: 0,
    created_at: new Date().toLocaleString(),
    updated_at: new Date().toLocaleString()
  };
  
  store.devices.push(newDevice);

  if (type === 'ATM') {
    store.atm_status.push({
      device_id: newId,
      balance: 500000,
      status: 'Normal',
      last_updated: new Date().toLocaleString()
    });
  }

  await saveDB();
  return enrichDevice(newDevice);
}

async function updateDevice(id, { name, ip, type, location = '', notes = '', hik_username = 'admin', hik_password = '', parent_nvr_id = null }) {
  const idx = store.devices.findIndex(d => d.id === id);
  if (idx !== -1) {
    store.devices[idx] = {
      ...store.devices[idx],
      name, ip, type, location, notes, hik_username, hik_password, parent_nvr_id,
      updated_at: new Date().toLocaleString()
    };
    await saveDB();
  }
  return enrichDevice(store.devices[idx]);
}

async function deleteDevice(id) {
  const initialLength = store.devices.length;
  store.devices = store.devices.filter(d => d.id !== id);
  store.atm_status = store.atm_status.filter(a => a.device_id !== id);
  store.nvr_status = store.nvr_status.filter(n => n.device_id !== id);
  store.ping_results = store.ping_results.filter(p => p.device_id !== id);
  await saveDB();
  return initialLength - store.devices.length;
}

async function getSettings() {
  return { ...store.settings };
}

async function updateSetting(key, value) {
  store.settings[key] = String(value);
  await saveDB();
}

async function addPingResult(deviceId, { isAlive, latency, packetLoss }) {
  const maxId = store.ping_results.reduce((max, p) => Math.max(max, p.id || 0), 0);
  store.ping_results.push({
    id: maxId + 1,
    device_id: deviceId,
    timestamp: new Date().toLocaleString(),
    is_alive: isAlive ? 1 : 0,
    latency: latency !== null && latency !== undefined ? latency : null,
    packet_loss: packetLoss !== null && packetLoss !== undefined ? packetLoss : 100
  });
  
  // Keep ping history lightweight (keep last 1000 per device, approx)
  if (store.ping_results.length > 5000) {
    // Only save the most recent 2000
    store.ping_results = store.ping_results.slice(-2000);
  }
  await saveDB();
}

async function getDevicePingHistory(deviceId, hours = 24) {
  // A simplistic filter for history
  const cutoff = new Date(Date.now() - hours * 60 * 60 * 1000).getTime();
  return store.ping_results
    .filter(p => p.device_id === deviceId && new Date(p.timestamp).getTime() >= cutoff)
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
}

async function addAlertLog({ deviceId, alertType, message, recipients, success }) {
  const maxId = store.alert_log.reduce((max, a) => Math.max(max, a.id || 0), 0);
  store.alert_log.push({
    id: maxId + 1,
    device_id: deviceId,
    alert_type: alertType,
    message,
    recipients: recipients || '',
    sent_at: new Date().toLocaleString(),
    success: success ? 1 : 0
  });
  
  // Prune old alerts
  if (store.alert_log.length > 1000) {
    store.alert_log = store.alert_log.slice(-500);
  }
  await saveDB();
}

async function getAlertLogs(limit = 50) {
  return [...store.alert_log]
    .sort((a, b) => new Date(b.sent_at).getTime() - new Date(a.sent_at).getTime())
    .slice(0, limit);
}

async function updateDeviceStatus(id, {
  isOnline, lastPingTime, lastLatency, lastPacketLoss, consecutiveFailures, downSince, emailAlertSent, smsAlertSent
}) {
  const idx = store.devices.findIndex(d => d.id === id);
  if (idx !== -1) {
    store.devices[idx] = {
      ...store.devices[idx],
      is_online: isOnline ? 1 : 0,
      last_ping_time: lastPingTime || null,
      last_latency: lastLatency !== null && lastLatency !== undefined ? lastLatency : null,
      last_packet_loss: lastPacketLoss !== null && lastPacketLoss !== undefined ? lastPacketLoss : null,
      consecutive_failures: consecutiveFailures || 0,
      down_since: downSince || null,
      email_alert_sent: emailAlertSent ? 1 : 0,
      sms_alert_sent: smsAlertSent ? 1 : 0,
      updated_at: new Date().toLocaleString()
    };
    await saveDB();
  }
}

async function getNvrStatus(deviceId) {
  const statuses = store.nvr_status
    .filter(n => n.device_id === deviceId)
    .sort((a, b) => new Date(b.checked_at).getTime() - new Date(a.checked_at).getTime());
  return statuses[0] || null;
}

async function updateNvrStatus(deviceId, { channelId = 1, isRecording, lastRecordingDate }) {
  const maxId = store.nvr_status.reduce((max, n) => Math.max(max, n.id || 0), 0);
  store.nvr_status.push({
    id: maxId + 1,
    device_id: deviceId,
    channel_id: channelId,
    is_recording: isRecording ? 1 : 0,
    last_recording_date: lastRecordingDate || null,
    checked_at: new Date().toLocaleString()
  });
  
  if (store.nvr_status.length > 2000) {
    store.nvr_status = store.nvr_status.slice(-1000);
  }
  await saveDB();
}

async function getUserByUsername(username) {
  return store.users.find(u => u.username === username) || null;
}

async function validateUserPassword(username, password) {
  const user = await getUserByUsername(username);
  if (!user) return false;
  return user.password_hash === hashPassword(password);
}

async function updateAtmStatus(deviceId, { balance, status }) {
  const idx = store.atm_status.findIndex(a => a.device_id === deviceId);
  const data = {
    device_id: deviceId,
    balance: balance !== undefined ? Number(balance) : 0,
    status: status || 'Normal',
    last_updated: new Date().toLocaleString()
  };
  
  if (idx !== -1) {
    store.atm_status[idx] = data;
  } else {
    store.atm_status.push(data);
  }
  await saveDB();
  return data;
}

async function getAtmStatus(deviceId) {
  return store.atm_status.find(a => a.device_id === deviceId) || null;
}

async function countDevices() {
  return store.devices.length;
}

async function countOnline() {
  return store.devices.filter(d => d.is_online === 1).length;
}

async function countOffline() {
  return store.devices.filter(d => d.is_online === 0).length;
}

async function countByType(type) {
  return store.devices.filter(d => d.type === type).length;
}

async function getCriticalDevices() {
  const enriched = store.devices.map(enrichDevice);
  return enriched
    .filter(d => d.is_online === 0 || (d.type === 'ATM' && (d.atm_balance < 500000 || d.atm_status !== 'Normal')))
    .sort((a, b) => {
      if (a.is_online !== b.is_online) return a.is_online - b.is_online; // 0 first
      return new Date(a.down_since || 0).getTime() - new Date(b.down_since || 0).getTime();
    });
}

async function clearAlertLogs() {
  store.alert_log = [];
  await saveDB();
}

module.exports = {
  initDB,
  getDevices,
  getDevice,
  addDevice,
  updateDevice,
  deleteDevice,
  getSettings,
  updateSetting,
  addPingResult,
  getDevicePingHistory,
  addAlertLog,
  getAlertLogs,
  updateDeviceStatus,
  getNvrStatus,
  updateNvrStatus,
  getUserByUsername,
  validateUserPassword,
  updateAtmStatus,
  getAtmStatus,
  countDevices,
  countOnline,
  countOffline,
  countByType,
  getCriticalDevices,
  clearAlertLogs,
};
