/**
 * services/hikvisionService.js
 * Periodically connects to Hikvision NVRs via ISAPI, checks recording status,
 * and updates database and dashboard.
 */

'use strict';

const crypto = require('crypto');
const db = require('../database/db');

function md5(str) {
  return crypto.createHash('md5').update(str).digest('hex');
}

/**
 * Perform a Digest Auth HTTP request.
 */
async function digestRequest(url, method, username, password, body = null) {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 6000); // 6s timeout

    // 1. Initial request to get the 401 challenge
    const res1 = await fetch(url, { method, body, signal: controller.signal });
    clearTimeout(timeoutId);

    if (res1.status !== 401) {
      return res1;
    }

    const authHeader = res1.headers.get('www-authenticate');
    if (!authHeader || !authHeader.startsWith('Digest')) {
      return res1;
    }

    // 2. Parse challenge parameters
    const params = {};
    const matches = authHeader.matchAll(/(\w+)="?([^",]+)"?/g);
    for (const match of matches) {
      params[match[1]] = match[2];
    }

    const parsedUrl = new URL(url);
    const uri = parsedUrl.pathname + parsedUrl.search;
    const realm = params.realm;
    const nonce = params.nonce;
    const qop = params.qop;

    // 3. Compute digests
    const HA1 = md5(`${username}:${realm}:${password}`);
    const HA2 = md5(`${method}:${uri}`);

    let authResponseHeader = '';
    if (qop === 'auth') {
      const cnonce = crypto.randomBytes(8).toString('hex');
      const nc = '00000001';
      const response = md5(`${HA1}:${nonce}:${nc}:${cnonce}:${qop}:${HA2}`);
      authResponseHeader = `Digest username="${username}", realm="${realm}", nonce="${nonce}", uri="${uri}", qop=${qop}, nc=${nc}, cnonce="${cnonce}", response="${response}"`;
      if (params.opaque) {
        authResponseHeader += `, opaque="${params.opaque}"`;
      }
    } else {
      const response = md5(`${HA1}:${nonce}:${HA2}`);
      authResponseHeader = `Digest username="${username}", realm="${realm}", nonce="${nonce}", uri="${uri}", response="${response}"`;
      if (params.opaque) {
        authResponseHeader += `, opaque="${params.opaque}"`;
      }
    }

    // 4. Perform second request with Authorization header
    const controller2 = new AbortController();
    const timeoutId2 = setTimeout(() => controller2.abort(), 6000);
    
    const headers = {
      'Authorization': authResponseHeader,
    };
    if (body) {
      headers['Content-Type'] = 'application/xml';
    }

    const res2 = await fetch(url, {
      method,
      headers,
      body,
      signal: controller2.signal,
    });
    clearTimeout(timeoutId2);
    return res2;
  } catch (err) {
    console.error(`[hikvision] digestRequest exception for ${url}:`, err.message);
    throw err;
  }
}

/**
 * Check recording status of a single NVR device.
 */
async function checkSingleNvr(deviceId) {
  const device = await db.getDevice(deviceId);
  if (!device || device.type !== 'NVR') {
    return { success: false, error: 'Device not found or not NVR' };
  }

  const username = device.hik_username || 'admin';
  const password = device.hik_password || '';
  const ip = device.ip.trim();

  // Use the InputProxy channel status endpoint - confirmed working for this NVR firmware
  const urlChannels = `http://${ip}/ISAPI/ContentMgmt/InputProxy/channels/status`;

  try {
    console.log(`[hikvision] Checking NVR ${device.name} at ${ip}...`);

    const res = await digestRequest(urlChannels, 'GET', username, password);
    if (!res.ok) {
      console.error(`[hikvision] NVR ${device.name} responded with HTTP ${res.status}`);
      return { success: false, error: `NVR responded with HTTP ${res.status}` };
    }

    const xml = await res.text();
    console.log(`[hikvision] Full XML from ${device.name}:\n${xml}`);

    // Match any of these patterns - covers all known Hikvision firmware variants
    const isRecording = /<isRecording>true<\/isRecording>/i.test(xml) ||
                        /<recordingStatus>recording<\/recordingStatus>/i.test(xml) ||
                        /<recording>true<\/recording>/i.test(xml) ||
                        /<online>true<\/online>/i.test(xml);

    console.log(`[hikvision] NVR ${device.name}: isRecording result = ${isRecording}`);

    // Only update lastRecordingDate when actually recording
    await db.updateNvrStatus(device.id, {
      channelId: 1,
      isRecording: isRecording ? 1 : 0,
      lastRecordingDate: isRecording ? new Date().toLocaleString() : (device.nvr_last_recording || null),
    });

    console.log(`[hikvision] NVR ${device.name} status saved: Recording = ${isRecording}`);
    return { success: true, isRecording };
  } catch (err) {
    console.error(`[hikvision] Check failed for NVR ${device.name} (${ip}):`, err.message);
    await db.updateNvrStatus(device.id, {
      channelId: 1,
      isRecording: 0,
      lastRecordingDate: null,
    });
    return { success: false, error: err.message };
  }
}


/**
 * Periodically run the NVR status checking service.
 */
function startNvrCheckService(io) {
  console.log('[hikvision] NVR Recording Check Service started.');

  async function checkLoop() {
    try {
      const settings = await db.getSettings();
      const intervalMinutes = Number(settings.nvr_check_interval_minutes) || 15;
      const intervalMs = intervalMinutes * 60 * 1000;

      const devices = await db.getDevices('NVR');
      for (const nvr of devices) {
        await checkSingleNvr(nvr.id);
      }

      // Notify clients to refresh NVR status on UI
      io.emit('status_update');

      // Schedule next check
      setTimeout(checkLoop, intervalMs);
    } catch (err) {
      console.error('[hikvision] checkLoop error:', err.message);
      setTimeout(checkLoop, 15 * 60 * 1000); // retry in 15 mins
    }
  }

  // Run first check after a brief delay
  setTimeout(checkLoop, 10000);
}

module.exports = {
  checkSingleNvr,
  startNvrCheckService,
};
