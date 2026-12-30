const express = require('express');
const mongoose = require('mongoose');

const { Issue, CATEGORIES, STATUSES } = require('../models/Issue');
const { getDbStatus, isDbConnected } = require('../config/db');

// Admin authentication
const { requireAdmin } = require('./authRoutes');

const router = express.Router();

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isValidObjectId(id) {
  return typeof id === 'string' &&
    /^[a-fA-F0-9]{24}$/.test(id) &&
    mongoose.Types.ObjectId.isValid(id);
}

function extractValidationErrors(err) {
  if (err && err.name === 'ValidationError') {
    return Object.values(err.errors).map((e) => e.message);
  }
  return null;
}

// Calculate Dashboard Statistics
async function computeStats() {
  const [statusAgg, categoryAgg] = await Promise.all([
    Issue.aggregate([
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
        },
      },
    ]),
    Issue.aggregate([
      {
        $group: {
          _id: '$category',
          count: { $sum: 1 },
        },
      },
    ]),
  ]);

  const countsByStatus = {
    Pending: 0,
    'In Progress': 0,
    Resolved: 0,
  };

  for (const row of statusAgg) {
    if (Object.prototype.hasOwnProperty.call(countsByStatus, row._id)) {
      countsByStatus[row._id] = row.count;
    }
  }

  const byCategory = {};

  for (const category of CATEGORIES) {
    byCategory[category] = 0;
  }

  for (const row of categoryAgg) {
    if (Object.prototype.hasOwnProperty.call(byCategory, row._id)) {
      byCategory[row._id] = row.count;
    }
  }

  const total =
    countsByStatus.Pending +
    countsByStatus['In Progress'] +
    countsByStatus.Resolved;

  return {
    total,
    pending: countsByStatus.Pending,
    inProgress: countsByStatus['In Progress'],
    resolved: countsByStatus.Resolved,
    byCategory,
  };
}

// Real-time Statistics Update
async function emitStatsUpdate(req) {
  const io = req.app.get('io');

  if (!io) return;

  try {
    const stats = await computeStats();
    io.emit('stats:updated', stats);
  } catch (err) {
    console.error(
      '[Socket.IO] Failed to broadcast stats update:',
      err.message
    );
  }
}

// Database Availability Check
function ensureDatabaseAvailable(req, res, next) {
  if (!isDbConnected()) {
    return res.status(503).json({
      error: 'Database is currently unavailable. Please try again shortly.',
    });
  }

  return next();
}

// Health Check
router.get('/health', (req, res) => {
  const dbStatus = getDbStatus();
  const healthy = isDbConnected();

  return res.status(healthy ? 200 : 503).json({
    status: healthy ? 'ok' : 'degraded',
    database: dbStatus,
    uptime: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

// Dashboard Statistics
router.get('/stats', ensureDatabaseAvailable, async (req, res, next) => {
  try {
    const stats = await computeStats();

    return res.status(200).json(stats);
  } catch (err) {
    return next(err);
  }
});

// STUDENT: Create New Complaint
router.post('/issues', ensureDatabaseAvailable, async (req, res, next) => {
  try {
    const {
      studentName,
      title,
      description,
      category
    } = req.body || {};

    const missingFields = [];

    if (typeof studentName !== 'string' || !studentName.trim()) {
      missingFields.push('studentName');
    }

    if (typeof title !== 'string' || !title.trim()) {
      missingFields.push('title');
    }

    if (typeof description !== 'string' || !description.trim()) {
      missingFields.push('description');
    }

    if (typeof category !== 'string' || !category.trim()) {
      missingFields.push('category');
    }

    if (missingFields.length > 0) {
      return res.status(400).json({
        error: 'Missing required fields.',
        details: missingFields.map(
          (field) => `${field} is required.`
        ),
        missingFields,
      });
    }

    const trimmedCategory = category.trim();

    if (!CATEGORIES.includes(trimmedCategory)) {
      return res.status(400).json({
        error: 'Invalid category.',
        details: [
          `Category must be one of: ${CATEGORIES.join(', ')}.`
        ],
      });
    }

    const issue = await Issue.create({
      studentName: studentName.trim(),
      title: title.trim(),
      description: description.trim(),
      category: trimmedCategory,
      status: 'Pending',
    });

    const io = req.app.get('io');

    if (io) {
      io.emit('issue:created', issue);
    }

    await emitStatsUpdate(req);

    return res.status(201).json(issue);

  } catch (err) {
    const validationDetails = extractValidationErrors(err);

    if (validationDetails) {
      return res.status(400).json({
        error: 'Validation failed.',
        details: validationDetails,
      });
    }

    return next(err);
  }
});

// STUDENT & ADMIN: View All Complaints
router.get('/issues', ensureDatabaseAvailable, async (req, res, next) => {
  try {
    const { category, status, search } = req.query;

    const filter = {};

    if (
      typeof category === 'string' &&
      category.trim() &&
      category !== 'All'
    ) {
      const normalizedCategory = category.trim();

      if (!CATEGORIES.includes(normalizedCategory)) {
        return res.status(400).json({
          error: 'Invalid category filter.',
          details: [
            `Category must be one of: ${CATEGORIES.join(', ')}.`
          ],
        });
      }

      filter.category = normalizedCategory;
    }

    if (
      typeof status === 'string' &&
      status.trim() &&
      status !== 'All'
    ) {
      const normalizedStatus = status.trim();

      if (!STATUSES.includes(normalizedStatus)) {
        return res.status(400).json({
          error: 'Invalid status filter.',
          details: [
            `Status must be one of: ${STATUSES.join(', ')}.`
          ],
        });
      }

      filter.status = normalizedStatus;
    }

    if (typeof search === 'string' && search.trim()) {
      const safePattern = escapeRegex(search.trim());
      const regex = new RegExp(safePattern, 'i');

      filter.$or = [
        { title: regex },
        { description: regex },
        { studentName: regex },
      ];
    }

    const issues = await Issue.find(filter)
      .sort({ createdAt: -1 })
      .lean();

    return res.status(200).json({
      count: issues.length,
      issues,
    });

  } catch (err) {
    return next(err);
  }
});

// STUDENT & ADMIN: View Individual Complaint
router.get('/issues/:id', ensureDatabaseAvailable, async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!isValidObjectId(id)) {
      return res.status(400).json({
        error: 'Invalid issue ID format.',
      });
    }

    const issue = await Issue.findById(id).lean();

    if (!issue) {
      return res.status(404).json({
        error: 'Issue not found.',
      });
    }

    return res.status(200).json(issue);

  } catch (err) {
    return next(err);
  }
});

// ADMIN ONLY: Update Complaint Status
router.patch(
  '/issues/:id/status',
  requireAdmin,
  ensureDatabaseAvailable,
  async (req, res, next) => {
    try {
      const { id } = req.params;
      const { status } = req.body || {};

      if (!isValidObjectId(id)) {
        return res.status(400).json({
          error: 'Invalid issue ID format.',
        });
      }

      if (
        typeof status !== 'string' ||
        !STATUSES.includes(status.trim())
      ) {
        return res.status(400).json({
          error: 'Invalid status value.',
          details: [
            `Status must be one of: ${STATUSES.join(', ')}.`
          ],
        });
      }

      const normalizedStatus = status.trim();

      const updatedIssue = await Issue.findByIdAndUpdate(
        id,
        { status: normalizedStatus },
        { new: true, runValidators: true }
      ).lean();

      if (!updatedIssue) {
        return res.status(404).json({
          error: 'Issue not found.',
        });
      }

      const io = req.app.get('io');

      if (io) {
        io.emit('issue:updated', updatedIssue);
      }

      await emitStatsUpdate(req);

      return res.status(200).json(updatedIssue);

    } catch (err) {
      const validationDetails = extractValidationErrors(err);

      if (validationDetails) {
        return res.status(400).json({
          error: 'Validation failed.',
          details: validationDetails,
        });
      }

      return next(err);
    }
  }
);

// ADMIN ONLY: Delete Complaint
router.delete(
  '/issues/:id',
  requireAdmin,
  ensureDatabaseAvailable,
  async (req, res, next) => {
    try {
      const { id } = req.params;

      if (!isValidObjectId(id)) {
        return res.status(400).json({
          error: 'Invalid issue ID format.',
        });
      }

      const deletedIssue = await Issue.findByIdAndDelete(id).lean();

      if (!deletedIssue) {
        return res.status(404).json({
          error: 'Issue not found.',
        });
      }

      const io = req.app.get('io');

      if (io) {
        io.emit('issue:deleted', {
          id: String(deletedIssue._id)
        });
      }

      await emitStatsUpdate(req);

      return res.status(200).json({
        message: 'Issue deleted successfully.',
        id: String(deletedIssue._id),
      });

    } catch (err) {
      return next(err);
    }
  }
);

module.exports = router;
module.exports.computeStats = computeStats;