require('dotenv').config();

const http = require('http');
const path = require('path');
const express = require('express');
const session = require('express-session');
const cors = require('cors');
const mongoose = require('mongoose');
const { Server } = require('socket.io');

const { connectDB } = require('./config/db');
const issueRoutes = require('./routes/issueRoutes');
const { router: authRoutes } = require('./routes/authRoutes');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const CORS_ORIGIN = process.env.CORS_ORIGIN || '*';

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: CORS_ORIGIN === '*' ? true : CORS_ORIGIN.split(',').map((o) => o.trim()),
    methods: ['GET', 'POST', 'PATCH', 'DELETE'],
  },
});

app.set('io', io);

// Core middleware
app.use(
  cors({
    origin: CORS_ORIGIN === '*' ? true : CORS_ORIGIN.split(',').map((o) => o.trim()),
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  })
);

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false }));

// Admin session configuration
if (!process.env.SESSION_SECRET) {
  throw new Error('SESSION_SECRET is required');
}

app.use(session({
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: false,
    sameSite: 'strict',
    maxAge: 60 * 60 * 1000,
  },
}));

// Handle malformed JSON payloads
app.use((err, req, res, next) => {
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({
      error: 'Invalid JSON payload in request body.',
    });
  }
  return next(err);
});

// Serve static frontend files
const publicDir = path.join(__dirname, 'public');
app.use(express.static(publicDir));

// Admin authentication routes
app.use('/api/auth', authRoutes);

// Campus issue API routes
app.use('/api', issueRoutes);

// 404 handler for unknown API routes
app.use('/api/*', (req, res) => {
  return res.status(404).json({
    error: `API endpoint not found: ${req.method} ${req.originalUrl}`,
  });
});

// Serve frontend SPA entry
app.get('*', (req, res) => {
  return res.sendFile(path.join(publicDir, 'index.html'));
});

// Centralized error handler
app.use((err, req, res, next) => {
  console.error('[Server] Unhandled error:', err);

  const statusCode =
    err.statusCode && Number.isInteger(err.statusCode)
      ? err.statusCode
      : 500;

  return res.status(statusCode).json({
    error: statusCode >= 500
      ? 'Internal server error.'
      : err.message,
  });
});

// Socket.IO connection lifecycle
io.on('connection', (socket) => {
  console.log(`[Socket.IO] Client connected: ${socket.id}`);

  socket.on('disconnect', (reason) => {
    console.log(
      `[Socket.IO] Client disconnected: ${socket.id} (${reason})`
    );
  });
});

let isShuttingDown = false;

async function gracefulShutdown(signal) {
  if (isShuttingDown) return;

  isShuttingDown = true;

  console.log(
    `[Server] Received ${signal}. Shutting down gracefully...`
  );

  io.close(() => {
    console.log('[Socket.IO] Socket server closed.');
  });

  server.close(async () => {
    console.log('[Server] HTTP server closed.');

    try {
      await mongoose.connection.close();
      console.log('[DB] MongoDB connection closed.');
      process.exit(0);

    } catch (err) {
      console.error(
        '[DB] Error while closing MongoDB connection:',
        err.message
      );

      process.exit(1);
    }
  });

  // Force exit if shutdown hangs
  setTimeout(() => {
    console.error('[Server] Forced shutdown after timeout.');
    process.exit(1);
  }, 10000).unref();
}

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));

async function startServer() {
  try {
    await connectDB();

    server.listen(PORT, HOST, () => {
      console.log(
        `[Server] Campus Issue Tracker running on http://${HOST}:${PORT}`
      );

      console.log('[Server] Admin authentication routes enabled.');
    });

  } catch (err) {
    console.error(`[Startup Error] ${err.message}`);
    process.exit(1);
  }
}

if (require.main === module) {
  startServer();
}

module.exports = { app, server, io, startServer };