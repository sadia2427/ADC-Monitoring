/**
 * middleware/auth.js
 * Session verification and role-based access control middleware.
 * Uses native Node.js crypto to verify custom signed session cookies.
 */

'use strict';

const crypto = require('crypto');
const db = require('../database/db');

const SESSION_SECRET = 'adc_monitor_session_secret_2026';

/**
 * Generate a signed session token.
 * Token structure: username.role.expires.signature
 */
function generateToken(username, role) {
  const expires = Date.now() + 24 * 60 * 60 * 1000; // 24 hours from now
  const payload = `${username}.${role}.${expires}`;
  const signature = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('hex');
  return `${payload}.${signature}`;
}

/**
 * Verify a signed session token.
 * Returns { username, role } if valid, otherwise null.
 */
function verifyToken(token) {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 4) return null;

  const [username, role, expiresStr, signature] = parts;
  const expires = Number(expiresStr);

  if (isNaN(expires) || expires < Date.now()) {
    return null; // Expired
  }

  const payload = `${username}.${role}.${expiresStr}`;
  const expectedSignature = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('hex');

  if (signature !== expectedSignature) {
    return null; // Invalid signature
  }

  return { username, role };
}

/**
 * Authentication middleware.
 * Verifies cookie, injects req.user, redirects page requests to /login.html on failure,
 * or sends 401 for API requests.
 */
function requireLogin(req, res, next) {
  // Simple cookie parser helper in case express-session/cookie-parser is not used
  const cookies = {};
  if (req.headers.cookie) {
    req.headers.cookie.split(';').forEach(c => {
      const parts = c.trim().split('=');
      if (parts.length >= 2) {
        cookies[parts[0]] = decodeURIComponent(parts.slice(1).join('='));
      }
    });
  }

  const token = cookies.token;
  const user = verifyToken(token);

  if (!user) {
    // If it is an API request, return 401
    if (req.path.startsWith('/api/')) {
      return res.status(401).json({ success: false, error: 'Unauthorized. Please login.' });
    }
    // For browser views, redirect to login
    return res.redirect('/login.html');
  }

  req.user = user;
  next();
}

/**
 * Role checking middleware.
 * Verifies that the user role matches one of the allowed roles.
 */
function requireRole(allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, error: 'Unauthorized.' });
    }

    // super_admin bypasses all role restrictions
    if (req.user.role === 'super_admin') {
      return next();
    }

    if (allowedRoles.includes(req.user.role)) {
      return next();
    }

    return res.status(403).json({ success: false, error: 'Forbidden. Insufficient permissions.' });
  };
}

module.exports = {
  generateToken,
  verifyToken,
  requireLogin,
  requireRole,
};
