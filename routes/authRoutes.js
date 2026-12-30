const express = require('express');
const router = express.Router();

// Admin Login
router.post('/login', (req, res) => {
  const { username, password } = req.body || {};

  if (
    process.env.ADMIN_USERNAME &&
    process.env.ADMIN_PASSWORD &&
    username === process.env.ADMIN_USERNAME &&
    password === process.env.ADMIN_PASSWORD
  ) {
    return req.session.regenerate((err) => {
      if (err) {
        return res.status(500).json({
          error: 'Login failed'
        });
      }

      req.session.isAdmin = true;

      req.session.save((err) => {
        if (err) {
          return res.status(500).json({
            error: 'Session save failed'
          });
        }

        res.json({
          success: true,
          message: 'Admin login successful'
        });
      });
    });
  }

  res.status(401).json({
    error: 'Invalid username or password'
  });
});

// Check Admin Login
router.get('/check', (req, res) => {
  res.json({
    isAdmin: req.session.isAdmin === true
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

    res.clearCookie('connect.sid');

    res.json({
      message: 'Logout successful'
    });
  });
});

// Protect Admin Operations
function requireAdmin(req, res, next) {
  if (req.session && req.session.isAdmin === true) {
    return next();
  }

  return res.status(401).json({
    error: 'Admin login required'
  });
}

module.exports = { router, requireAdmin };