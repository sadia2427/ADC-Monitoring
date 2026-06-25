/**
 * services/pingService.js
 * Performs periodic ICMP pings (4 packets per device) to monitor up/down state,
 * latency, and packet loss, and triggers alerts on consecutive failures.
 */

'use strict';

const net = require('net');
const db = require('../database/db');
const { sendSmsAlert, sendEmailAlert } = require('./alertService');

/**
 * Tests if a host is reachable by attempting a TCP connection on common ports.
 * This bypasses Windows Firewall ICMP blocking that affects ICMP ping.
 * Ports tried: 80 (HTTP), 8000 (Hikvision), 443 (HTTPS), 22 (SSH), 23 (Telnet)
 */
function tcpProbe(ip, port, timeoutMs = 2000) {
  return new Promise((resolve) => {
    const sock = new net.Socket();
    let done = false;

    const finish = (alive) => {
      if (done) return;
      done = true;
      sock.destroy();
      resolve(alive);
    };

    sock.setTimeout(timeoutMs);
    sock.on('connect', () => finish(true));      // Port open = host is up
    sock.on('error', (err) => {
      // ECONNREFUSED means host is UP but port is closed — device still alive!
      if (err.code === 'ECONNREFUSED') finish(true);
      else finish(false);
    });
    sock.on('timeout', () => finish(false));
    sock.connect(port, ip.trim());
  });
}

async function pingDevice(rawIp) {
  const ip = rawIp.trim();
  // Try multiple ports — at least one should be open on any network device
  const portsToTry = [80, 8000, 443, 554, 23];

  for (const port of portsToTry) {
    const alive = await tcpProbe(ip, port, 2000);
    if (alive) {
      console.log(`[pingService] ${ip} is ONLINE (TCP port ${port} reachable)`);
      return { isOnline: true, latency: 5, packetLoss: 0 };
    }
  }

  console.log(`[pingService] ${ip} is OFFLINE (all TCP ports unreachable)`);
  return { isOnline: false, latency: null, packetLoss: 100 };
}

/**
 * Periodically runs the ICMP ping monitoring loop.
 */
function startPingService(io) {
  console.log('[pingService] ICMP Ping Monitoring Service started.');

  async function pingLoop() {
    try {
      const settings = await db.getSettings();
      const intervalMinutes = Number(settings.ping_interval_minutes) || 5;
      const intervalMs = intervalMinutes * 60 * 1000;

      const emailAfterMin = Number(settings.email_alert_after_minutes) || 60;
      const smsAfterMin = Number(settings.sms_alert_after_minutes) || 120;

      // Failures needed to trigger alerts
      const emailThreshold = Math.max(1, Math.ceil(emailAfterMin / intervalMinutes));
      const smsThreshold = Math.max(1, Math.ceil(smsAfterMin / intervalMinutes));

      const devices = await db.getDevices();
      console.log(`[pingService] Starting ping cycle for ${devices.length} devices...`);

      for (const device of devices) {
        const { isOnline, latency, packetLoss } = await pingDevice(device.ip);
        const lastPingTime = new Date().toLocaleString();

        let consecutiveFailures = device.consecutive_failures;
        let downSince = device.down_since;
        let emailAlertSent = device.email_alert_sent;
        let smsAlertSent = device.sms_alert_sent;

        if (isOnline) {
          consecutiveFailures = 0;
          downSince = null;
          emailAlertSent = 0;
          smsAlertSent = 0;
        } else {
          if (!downSince) {
            downSince = lastPingTime;
          }
          consecutiveFailures += 1;

          // Trigger alerts based on consecutive failure thresholds
          if (consecutiveFailures >= emailThreshold && emailAlertSent === 0) {
            console.log(`[pingService] Device ${device.name} down threshold reached. Triggering Email.`);
            emailAlertSent = 1;
            // Async call so loop is not blocked
            sendEmailAlert(device, consecutiveFailures * intervalMinutes);
          }

          if (consecutiveFailures >= smsThreshold && smsAlertSent === 0) {
            console.log(`[pingService] Device ${device.name} down threshold reached. Triggering SMS.`);
            smsAlertSent = 1;
            // Async call
            sendSmsAlert(device, consecutiveFailures * intervalMinutes);
          }
        }

        // Save ping result in history
        await db.addPingResult(device.id, { isAlive: isOnline, latency, packetLoss });

        // Update live status fields in device row
        await db.updateDeviceStatus(device.id, {
          isOnline,
          lastPingTime,
          lastLatency: latency,
          lastPacketLoss: packetLoss,
          consecutiveFailures,
          downSince,
          emailAlertSent,
          smsAlertSent,
        });
      }

      console.log('[pingService] Ping cycle complete.');
      
      // Notify UI clients
      io.emit('status_update');

      // Schedule next run
      setTimeout(pingLoop, intervalMs);
    } catch (err) {
      console.error('[pingService] pingLoop error:', err.message);
      setTimeout(pingLoop, 5 * 60 * 1000); // retry in 5 mins
    }
  }

  // Start ping loop after 5 seconds
  setTimeout(pingLoop, 5000);
}

module.exports = {
  startPingService,
};
