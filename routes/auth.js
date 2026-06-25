/**
 * routes/auth.js
 * Express router for login, logout, and self user endpoints.
 */

'use strict';

const express = require('express');
const router = express.Router();
const db = require('../database/db');
const { generateToken, requireLogin } = require('../middleware/auth');

// ---------------------------------------------------------------------------
// POST /api/auth/login - Admin user login
// ---------------------------------------------------------------------------
router.post('/api/auth/login', async (req, res) => {
  try {
    const { username, password } = req.body;

    if (!username || !password) {
      return res.status(400).json({ success: false, error: 'Username and password are required' });
    }

    const isValid = await db.validateUserPassword(username, password);
    if (!isValid) {
      return res.status(401).json({ success: false, error: 'Invalid username or password' });
    }

    const user = await db.getUserByUsername(username);
    const token = generateToken(user.username, user.role);

    // Set cookie: HttpOnly, Secure if HTTPS (not strictly required for local LAN but good practice),
    // and Max-Age of 24 hours.
    res.setHeader('Set-Cookie', `token=${token}; Path=/; HttpOnly; Max-Age=86400; SameSite=Lax`);

    res.json({
      success: true,
      data: {
        username: user.username,
        role: user.role,
      },
    });
  } catch (err) {
    console.error('[auth] Login error:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// ---------------------------------------------------------------------------
// POST /api/auth/logout - Clear session cookie
// ---------------------------------------------------------------------------
router.post('/api/auth/logout', (req, res) => {
  try {
    res.setHeader('Set-Cookie', 'token=; Path=/; HttpOnly; Max-Age=0; SameSite=Lax');
    res.json({ success: true, message: 'Logged out successfully' });
  } catch (err) {
    console.error('[auth] Logout error:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// ---------------------------------------------------------------------------
// GET /api/auth/me - Retrieve current logged-in user profile
// ---------------------------------------------------------------------------
router.get('/api/auth/me', requireLogin, (req, res) => {
  res.json({
    success: true,
    data: req.user,
  });
});

module.exports = router;
