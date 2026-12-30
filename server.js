require('dotenv').config();

const http = require('http');
const path = require('path');
const express = require('express');
const session = require('express-session');
const cors = require('cors');
const helmet = require('helmet');
const mongoose = require('mongoose');

const { rateLimit } = require('express-rate-limit');
const { Server } = require('socket.io');

const mongoModule = require('connect-mongo');
const MongoStore =
  mongoModule.MongoStore ||
  mongoModule.default ||
  mongoModule;

const { connectDB } = require('./config/db');
const issueRoutes = require('./routes/issueRoutes');
const { router: authRoutes } = require('./routes/authRoutes');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';

const IS_PRODUCTION =
  process.env.NODE_ENV === 'production';

const CORS_ORIGIN =
  process.env.CORS_ORIGIN || '';

const allowedOrigins = CORS_ORIGIN
  .split(',')
  .map(origin => origin.trim())
  .filter(Boolean);

const app = express();
const server = http.createServer(app);

// Validate environment variables

const requiredVariables = [
  'MONGODB_URI',
  'SESSION_SECRET',
  'ADMIN_USERNAME',
  'ADMIN_PASSWORD'
];

for (const variable of requiredVariables) {
  if (!process.env[variable]) {
    throw new Error(`${variable} is required`);
  }
}

if (IS_PRODUCTION) {
  if (process.env.SESSION_SECRET.length < 32) {
    throw new Error('SESSION_SECRET must contain at least 32 characters');
  }

  if (process.env.ADMIN_PASSWORD.length < 12) {
    throw new Error('Admin password must contain at least 12 characters');
  }

  app.set('trust proxy', 1);
}

app.disable('x-powered-by');

// CORS configuration

function checkOrigin(origin, callback) {
  if (!origin || allowedOrigins.includes(origin)) {
    return callback(null, true);
  }

  if (!IS_PRODUCTION && allowedOrigins.includes('*')) {
    return callback(null, true);
  }

  return callback(null, false);
}

// Socket.IO configuration

const io = new Server(server, {
  cors: {
    origin: checkOrigin,
    methods: ['GET', 'POST'],
    credentials: true
  },

  allowRequest: (req, callback) => {
    const origin = req.headers.origin;

    if (!IS_PRODUCTION) {
      return callback(null, true);
    }

    callback(
      null,
      !origin || allowedOrigins.includes(origin)
    );
  }
});

app.set('io', io);

// HTTP security headers

app.use(
  helmet({
    contentSecurityPolicy: false,

    strictTransportSecurity: IS_PRODUCTION
      ? {
          maxAge: 31536000,
          includeSubDomains: true
        }
      : false
  })
);

// Core middleware

app.use(
  cors({
    origin: checkOrigin,
    credentials: true,

    methods: [
      'GET',
      'POST',
      'PATCH',
      'DELETE',
      'OPTIONS'
    ]
  })
);

app.use(express.json({ limit: '1mb' }));

app.use(
  express.urlencoded({
    extended: false,
    limit: '1mb'
  })
);

// General API rate limiter

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,

  standardHeaders: true,
  legacyHeaders: false,

  message: {
    error: 'Too many requests. Please try again later.'
  }
});

// Admin login rate limiter

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,

  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,

  message: {
    error: 'Too many login attempts. Try again after 15 minutes.'
  }
});

// Complaint submission rate limiter

const complaintLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,

  standardHeaders: true,
  legacyHeaders: false,

  message: {
    error: 'Too many complaints submitted. Please try again later.'
  }
});

// MongoDB session storage

const sessionStore = MongoStore.create({
  mongoUrl: process.env.MONGODB_URI,
  collectionName: 'admin_sessions',
  ttl: 60 * 60
});

sessionStore.on('error', () => {
  console.error('[Session] MongoDB session store error.');
});

// Admin session configuration

app.use(
  session({
    name: 'connect.sid',

    secret: process.env.SESSION_SECRET,

    store: sessionStore,

    resave: false,
    saveUninitialized: false,

    cookie: {
      httpOnly: true,
      secure: IS_PRODUCTION,
      sameSite: 'strict',
      maxAge: 60 * 60 * 1000,
      path: '/'
    }
  })
);

// Prevent caching sensitive API responses

app.use('/api', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});

// Handle malformed JSON

app.use((err, req, res, next) => {
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({
      error: 'Invalid JSON payload.'
    });
  }

  return next(err);
});

// Serve frontend files

const publicDir = path.join(__dirname, 'public');

app.use(express.static(publicDir));

// Apply rate limits

app.use('/api', apiLimiter);

app.post('/api/auth/login', loginLimiter);

app.post('/api/issues', complaintLimiter);

// Admin authentication routes

app.use('/api/auth', authRoutes);

// Campus issue routes

app.use('/api', issueRoutes);

// Unknown API endpoints

app.use('/api', (req, res) => {
  return res.status(404).json({
    error: 'API endpoint not found.'
  });
});

// Frontend entry

app.get('*', (req, res) => {
  return res.sendFile(
    path.join(publicDir, 'index.html')
  );
});

// Centralized error handler

app.use((err, req, res, next) => {
  console.error(
    '[Server] Unhandled error:',
    err.name || 'Error'
  );

  if (res.headersSent) {
    return next(err);
  }

  const statusCode =
    Number.isInteger(err.statusCode)
      ? err.statusCode
      : Number.isInteger(err.status)
        ? err.status
        : 500;

  return res.status(statusCode).json({
    error:
      statusCode >= 500
        ? 'Internal server error.'
        : err.message
  });
});

// Socket.IO connection lifecycle

io.on('connection', socket => {
  console.log('[Socket.IO] Client connected.');

  socket.on('disconnect', () => {
    console.log('[Socket.IO] Client disconnected.');
  });
});

// Graceful shutdown

let isShuttingDown = false;

async function gracefulShutdown(signal) {
  if (isShuttingDown) return;

  isShuttingDown = true;

  console.log(
    `[Server] Received ${signal}. Shutting down...`
  );

  const timeout = setTimeout(() => {
    process.exit(1);
  }, 10000);

  timeout.unref();

  try {
    await new Promise(resolve => {
      io.close(resolve);
    });

    if (server.listening) {
      await new Promise(resolve => {
        server.close(resolve);
      });
    }

    await sessionStore.close();

    await mongoose.connection.close();

    console.log('[Server] Shutdown completed.');

    clearTimeout(timeout);

    process.exit(0);

  } catch (err) {
    console.error('[Server] Shutdown failed.');

    process.exit(1);
  }
}

process.on('SIGINT', () => {
  gracefulShutdown('SIGINT');
});

process.on('SIGTERM', () => {
  gracefulShutdown('SIGTERM');
});

// Start server

async function startServer() {
  try {
    await connectDB();

    server.listen(PORT, HOST, () => {
      console.log(
        `[Server] Campus Issue Tracker running on port ${PORT}`
      );

      console.log(
        `[Server] Mode: ${
          IS_PRODUCTION ? 'Production' : 'Development'
        }`
      );

      console.log('[Security] Security headers enabled.');

      console.log('[Security] Rate limiting enabled.');

      console.log('[Security] MongoDB session storage enabled.');

      console.log('[Security] Admin authentication enabled.');
    });

  } catch (err) {
    console.error(
      '[Startup Error] Server startup failed:',
      err.name
    );

    process.exit(1);
  }
}

if (require.main === module) {
  startServer();
}

module.exports = {
  app,
  server,
  io,
  startServer
};