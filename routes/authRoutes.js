const express = require('express');
const crypto = require('crypto');

const router = express.Router();

const IS_PRODUCTION =
  process.env.NODE_ENV === 'production';

// Secure credential comparison

function secureCompare(input, expected) {
  if (
    typeof input !== 'string' ||
    typeof expected !== 'string'
  ) {
    return false;
  }

  const inputHash = crypto
    .createHash('sha256')
    .update(input)
    .digest();

  const expectedHash = crypto
    .createHash('sha256')
    .update(expected)
    .digest();

  return crypto.timingSafeEqual(
    inputHash,
    expectedHash
  );
}

// Admin Login

router.post('/login', (req, res) => {

  const { username, password } = req.body || {};

  // Input validation

  if (
    typeof username !== 'string' ||
    typeof password !== 'string' ||
    !username.trim() ||
    !password ||
    username.length > 100 ||
    password.length > 256
  ) {
    return res.status(400).json({
      error: 'Valid username and password are required'
    });
  }

  const validUsername = secureCompare(
    username,
    process.env.ADMIN_USERNAME
  );

  const validPassword = secureCompare(
    password,
    process.env.ADMIN_PASSWORD
  );

  if (!validUsername || !validPassword) {
    return res.status(401).json({
      error: 'Invalid username or password'
    });
  }

  // Prevent session fixation

  req.session.regenerate((err) => {

    if (err) {
      return res.status(500).json({
        error: 'Login failed'
      });
    }

    req.session.isAdmin = true;

    req.session.loginTime = Date.now();

    req.session.save((err) => {

      if (err) {
        return res.status(500).json({
          error: 'Session save failed'
        });
      }

      return res.json({
        success: true,
        message: 'Admin login successful'
      });

    });

  });

});

// Check valid admin session

function hasValidSession(req) {

  if (
    !req.session ||
    req.session.isAdmin !== true ||
    !Number.isFinite(req.session.loginTime)
  ) {
    return false;
  }

  const sessionAge =
    Date.now() - req.session.loginTime;

  const maxSessionAge = 60 * 60 * 1000;

  return (
    sessionAge >= 0 &&
    sessionAge < maxSessionAge
  );
}

// Check Admin Login

router.get('/check', (req, res) => {

  res.json({
    isAdmin: hasValidSession(req)
  });

});

// Admin Logout

router.post('/logout', (req, res) => {

  req.session.destroy((err) => {

    if (err) {
      return res.status(500).json({
        error: 'Logout failed'
      });
    }

    res.clearCookie('connect.sid', {
      httpOnly: true,
      secure: IS_PRODUCTION,
      sameSite: 'strict',
      path: '/'
    });

    return res.json({
      success: true,
      message: 'Logout successful'
    });

  });

});

// Protect Admin Operations

function requireAdmin(req, res, next) {

  if (hasValidSession(req)) {
    return next();
  }

  return res.status(401).json({
    error: 'Admin login required'
  });

}

module.exports = {
  router,
  requireAdmin
};