
const mongoose = require('mongoose');

const READY_STATE_LABELS = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

let listenersAttached = false;

function attachConnectionListeners() {
  if (listenersAttached) return;
  listenersAttached = true;

  mongoose.connection.on('connected', () => {
    console.log('[DB] MongoDB connected successfully.');
  });

  mongoose.connection.on('error', (err) => {
    console.error('[DB] MongoDB connection error:', err.name);
  });

  mongoose.connection.on('disconnected', () => {
    console.warn('[DB] MongoDB disconnected.');
  });
}

async function connectDB() {
  const uri = process.env.MONGODB_URI;

  if (!uri || !uri.trim()) {
    throw new Error(
      'MONGODB_URI environment variable is not defined.'
    );
  }

  attachConnectionListeners();

  console.log('[DB] Connecting to MongoDB...');

  try {
    await mongoose.connect(uri.trim(), {
      serverSelectionTimeoutMS: 30000,
      connectTimeoutMS: 30000,
    });

    return mongoose.connection;

  } catch (err) {
    const message = String(err.message || '')
      .replace(/mongodb(?:\+srv)?:\/\/[^\s]+/gi, '[REDACTED]');

    console.error('[DB] Error type:', err.name);
    console.error('[DB] Error message:', message);

    throw new Error('Failed to connect to MongoDB');
  }
}

function getDbStatus() {
  return READY_STATE_LABELS[mongoose.connection.readyState] || 'unknown';
}

function isDbConnected() {
  return mongoose.connection.readyState === 1;
}

module.exports = {
  connectDB,
  getDbStatus,
  isDbConnected,
};