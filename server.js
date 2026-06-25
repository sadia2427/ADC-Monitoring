/**
 * server.js
 * Main entry point for the ADC NVR & Camera Monitoring Dashboard.
 * Sets up Express, Socket.IO, routes, and background services.
 */

'use strict';

const path = require('path');
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

// ---------------------------------------------------------------------------
// Express & Socket.IO setup
// ---------------------------------------------------------------------------

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' },
});

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: false }));

// ---------------------------------------------------------------------------
// Route imports
// ---------------------------------------------------------------------------
const { requireLogin } = require('./middleware/auth');
const authRouter = require('./routes/auth');
const atmRouter = require('./routes/atm');
const devicesRouter = require('./routes/devices');
const settingsRouter = require('./routes/settings');
const alertsRouter = require('./routes/alerts');
const db = require('./database/db');

// Serve public static assets
app.use('/css', express.static(path.join(__dirname, 'public/css')));
app.use('/js/login.js', express.static(path.join(__dirname, 'public/js/login.js')));
app.use('/login.html', express.static(path.join(__dirname, 'public/login.html')));

// Public endpoints
app.use(authRouter);
app.use(atmRouter);

// Protect all /api endpoints
app.use('/api', requireLogin);

// Protected page routing
app.get('/', requireLogin, (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});
app.get('/index.html', requireLogin, (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Protect remaining private API routes and serve public folder assets
app.use(devicesRouter);
app.use(settingsRouter);
app.use(alertsRouter);
app.use(requireLogin, express.static(path.join(__dirname, 'public')));

// ---------------------------------------------------------------------------
// Socket.IO connections
// ---------------------------------------------------------------------------

io.on('connection', (socket) => {
  console.log(`[socket.io] Client connected: ${socket.id}`);
  socket.on('disconnect', () => {
    console.log(`[socket.io] Client disconnected: ${socket.id}`);
  });
});

// Make io accessible to services
app.set('io', io);

// ---------------------------------------------------------------------------
// Start background services
// ---------------------------------------------------------------------------

const { startPingService } = require('./services/pingService');
const { startNvrCheckService } = require('./services/hikvisionService');

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------

const PORT = process.env.PORT || 3000;

async function boot() {
  try {
    console.log('[system] Initializing database...');
    await db.initDB();
    console.log('[system] Database initialized successfully.');

    server.listen(PORT, '0.0.0.0', () => {
      console.log('');
      console.log('  ╔══════════════════════════════════════════════╗');
      console.log('  ║   ADC NVR & Camera Monitoring Dashboard      ║');
      console.log('  ╠══════════════════════════════════════════════╣');
      console.log(`  ║   Local:   http://localhost:${PORT}              ║`);
      console.log(`  ║   Network: http://0.0.0.0:${PORT}               ║`);
      console.log('  ╚══════════════════════════════════════════════╝');
      console.log('');

      // Start monitoring services after server is up
      startPingService(io);
      startNvrCheckService(io);
    });
  } catch (err) {
    console.error('[system] Fatal error during boot:', err);
    process.exit(1);
  }
}

boot();
