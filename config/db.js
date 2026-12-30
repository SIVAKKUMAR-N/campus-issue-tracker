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
    console.error('[DB] MongoDB connection error:', err.message);
  });

  mongoose.connection.on('disconnected', () => {
    console.warn('[DB] MongoDB disconnected.');
  });
}

async function connectDB() {
  const uri = process.env.MONGODB_URI;

  if (!uri || !uri.trim()) {
    throw new Error('MONGODB_URI environment variable is not defined. Check your .env file.');
  }

  attachConnectionListeners();

  try {
    await mongoose.connect(uri.trim(), {
      serverSelectionTimeoutMS: 5000,
    });
    return mongoose.connection;
  } catch (err) {
    // Throw a clean error without exposing credentials in the URI
    throw new Error(`Failed to connect to MongoDB: ${err.message}`);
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
