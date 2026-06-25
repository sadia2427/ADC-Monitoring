/**
 * services/alertService.js
 * Sends SMS and Email notifications based on system settings,
 * and logs all attempts to the alert_log table.
 */

'use strict';

const db = require('../database/db');

/**
 * Send an SMS alert via configured HTTP API.
 * Replaces placeholders in the body template and calls fetch.
 */
async function sendSmsAlert(device, durationMinutes) {
  try {
    const settings = await db.getSettings();
    if (!settings.sms_api_url || !settings.sms_recipients) {
      console.log(`[alertService] SMS not configured. Skipping alert for ${device.name}.`);
      return;
    }

    const message = `[ADC Monitor] Node Down: ${device.name} (${device.ip}) is offline for ${durationMinutes} minutes!`;
    const recipients = settings.sms_recipients.split(',');

    for (const rawPhone of recipients) {
      const phone = rawPhone.trim();
      if (!phone) continue;

      let bodyStr = (settings.sms_api_body_template || '{}')
        .replace(/\{\{message\}\}/g, message)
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

      if (method !== 'GET' && method !== 'HEAD') {
        fetchOptions.body = bodyStr;
      }

      console.log(`[alertService] Sending SMS alert to ${phone} for ${device.name}...`);
      
      let success = true;
      try {
        const response = await fetch(settings.sms_api_url, fetchOptions);
        if (!response.ok) {
          success = false;
          console.error(`[alertService] SMS API returned status ${response.status}`);
        }
      } catch (err) {
        success = false;
        console.error(`[alertService] SMS API fetch error:`, err.message);
      }

      // Log the alert
      await db.addAlertLog({
        deviceId: device.id,
        alertType: 'sms',
        message: message,
        recipients: phone,
        success: success,
      });
    }
  } catch (err) {
    console.error(`[alertService] sendSmsAlert critical error:`, err.message);
  }
}

/**
 * Send an Email alert (SMTP).
 * Postponed as per user feedback, but we keep the structure and log a mock email.
 */
async function sendEmailAlert(device, durationMinutes) {
  try {
    const settings = await db.getSettings();
    const message = `[ADC Monitor] Node Down: ${device.name} (${device.ip}) is offline for ${durationMinutes} minutes!`;
    const recipients = settings.email_recipients || 'admin@localhost';

    console.log(`[alertService] [SMTP Postponed] Logged mock Email to ${recipients} for ${device.name}`);

    // Still record it in alert_log for auditing and visibility
    await db.addAlertLog({
      deviceId: device.id,
      alertType: 'email',
      message: message + ' (SMTP Postponed)',
      recipients: recipients,
      success: 1, // Mock success
    });
  } catch (err) {
    console.error(`[alertService] sendEmailAlert error:`, err.message);
  }
}

module.exports = {
  sendSmsAlert,
  sendEmailAlert,
};
