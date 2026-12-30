const express = require('express');
const mongoose = require('mongoose');

const {
  Issue,
  CATEGORIES,
  STATUSES
} = require('../models/Issue');

const {
  isDbConnected
} = require('../config/db');

const {
  requireAdmin
} = require('./authRoutes');

const router = express.Router();

// Check admin authentication

function isAdmin(req) {
  if (!req.session) return false;

  const age = Date.now() - req.session.loginTime;

  return (
    req.session.isAdmin === true &&
    Number.isFinite(age) &&
    age >= 0 &&
    age < 60 * 60 * 1000
  );
}

// Protect student personal information

function publicIssue(issue) {
  return {
    _id: String(issue._id),
    studentName: 'Anonymous',
    title: issue.category + ' Complaint',
    description: 'Private complaint details',
    category: issue.category,
    status: issue.status,
    createdAt: issue.createdAt,
    updatedAt: issue.updatedAt
  };
}

// Escape search input

function escapeRegex(value) {
  return value.replace(
    /[.*+?^${}()|[\]\\]/g,
    '\\$&'
  );
}

// Validate MongoDB ID

function isValidObjectId(id) {
  return (
    typeof id === 'string' &&
    /^[a-fA-F0-9]{24}$/.test(id) &&
    mongoose.Types.ObjectId.isValid(id)
  );
}

// Validation errors

function extractValidationErrors(err) {
  if (err && err.name === 'ValidationError') {
    return Object.values(err.errors).map(
      e => e.message
    );
  }

  return null;
}

// Dashboard statistics

async function computeStats() {

  const [statusAgg, categoryAgg] =
    await Promise.all([

      Issue.aggregate([
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 }
          }
        }
      ]),

      Issue.aggregate([
        {
          $group: {
            _id: '$category',
            count: { $sum: 1 }
          }
        }
      ])

    ]);

  const countsByStatus = {
    Pending: 0,
    'In Progress': 0,
    Resolved: 0
  };

  for (const row of statusAgg) {

    if (
      Object.prototype.hasOwnProperty.call(
        countsByStatus,
        row._id
      )
    ) {
      countsByStatus[row._id] = row.count;
    }

  }

  const byCategory = {};

  for (const category of CATEGORIES) {
    byCategory[category] = 0;
  }

  for (const row of categoryAgg) {

    if (
      Object.prototype.hasOwnProperty.call(
        byCategory,
        row._id
      )
    ) {
      byCategory[row._id] = row.count;
    }

  }

  return {
    total:
      countsByStatus.Pending +
      countsByStatus['In Progress'] +
      countsByStatus.Resolved,

    pending: countsByStatus.Pending,

    inProgress:
      countsByStatus['In Progress'],

    resolved: countsByStatus.Resolved,

    byCategory
  };

}

// Real-time statistics

async function emitStatsUpdate(req) {

  const io = req.app.get('io');

  if (!io) return;

  try {

    const stats = await computeStats();

    io.emit('stats:updated', stats);

  } catch (err) {

    console.error(
      '[Socket.IO] Statistics update failed'
    );

  }

}

// Database availability

function ensureDatabaseAvailable(
  req,
  res,
  next
) {

  if (!isDbConnected()) {

    return res.status(503).json({
      error: 'Database temporarily unavailable.'
    });

  }

  return next();

}

// Health check

router.get('/health', (req, res) => {

  const healthy = isDbConnected();

  return res.status(
    healthy ? 200 : 503
  ).json({

    status: healthy ? 'ok' : 'degraded',

    timestamp: new Date().toISOString()

  });

});

// Dashboard statistics

router.get(
  '/stats',
  ensureDatabaseAvailable,

  async (req, res, next) => {

    try {

      const stats = await computeStats();

      return res.json(stats);

    } catch (err) {

      return next(err);

    }

  }
);

// STUDENT: Submit complaint

router.post(
  '/issues',
  ensureDatabaseAvailable,

  async (req, res, next) => {

    try {

      const {
        studentName,
        title,
        description,
        category
      } = req.body || {};

      const missingFields = [];

      if (
        typeof studentName !== 'string' ||
        !studentName.trim()
      ) {
        missingFields.push('studentName');
      }

      if (
        typeof title !== 'string' ||
        !title.trim()
      ) {
        missingFields.push('title');
      }

      if (
        typeof description !== 'string' ||
        !description.trim()
      ) {
        missingFields.push('description');
      }

      if (
        typeof category !== 'string' ||
        !category.trim()
      ) {
        missingFields.push('category');
      }

      if (missingFields.length > 0) {

        return res.status(400).json({

          error: 'Missing required fields.',

          missingFields,

          details: missingFields.map(
            field => `${field} is required.`
          )

        });

      }

      // Input length protection

      if (
        studentName.trim().length > 100 ||
        title.trim().length > 200 ||
        description.trim().length > 3000
      ) {

        return res.status(400).json({
          error: 'Input exceeds allowed length.'
        });

      }

      const trimmedCategory = category.trim();

      if (!CATEGORIES.includes(trimmedCategory)) {

        return res.status(400).json({

          error: 'Invalid category.',

          details: [
            `Category must be one of: ${CATEGORIES.join(', ')}.`
          ]

        });

      }

      const issue = await Issue.create({

        studentName: studentName.trim(),

        title: title.trim(),

        description: description.trim(),

        category: trimmedCategory,

        status: 'Pending'

      });

      const io = req.app.get('io');

      // Never broadcast private complaint data

      if (io) {

        io.emit(
          'issue:created',
          publicIssue(issue)
        );

      }

      await emitStatsUpdate(req);

      return res.status(201).json(
        publicIssue(issue)
      );

    } catch (err) {

      const details =
        extractValidationErrors(err);

      if (details) {

        return res.status(400).json({

          error: 'Validation failed.',

          details

        });

      }

      return next(err);

    }

  }
);

// STUDENT & ADMIN: View complaints

router.get(
  '/issues',
  ensureDatabaseAvailable,

  async (req, res, next) => {

    try {

      const {
        category,
        status,
        search
      } = req.query;

      const filter = {};

      const admin = isAdmin(req);

      // Category filter

      if (
        typeof category === 'string' &&
        category.trim() &&
        category !== 'All'
      ) {

        const value = category.trim();

        if (!CATEGORIES.includes(value)) {

          return res.status(400).json({
            error: 'Invalid category filter.'
          });

        }

        filter.category = value;

      }

      // Status filter

      if (
        typeof status === 'string' &&
        status.trim() &&
        status !== 'All'
      ) {

        const value = status.trim();

        if (!STATUSES.includes(value)) {

          return res.status(400).json({
            error: 'Invalid status filter.'
          });

        }

        filter.status = value;

      }

      // Search protection

      if (
        typeof search === 'string' &&
        search.trim()
      ) {

        if (search.trim().length > 100) {

          return res.status(400).json({
            error: 'Search text is too long.'
          });

        }

        const regex = new RegExp(
          escapeRegex(search.trim()),
          'i'
        );

        if (admin) {

          filter.$or = [

            { title: regex },

            { description: regex },

            { studentName: regex },

            { category: regex },

            { status: regex }

          ];

        } else {

          // Students cannot search private fields

          filter.$or = [

            { category: regex },

            { status: regex }

          ];

        }

        if (isValidObjectId(search.trim())) {

          filter.$or.push({

            _id: search.trim()

          });

        }

      }

      const issues = await Issue.find(filter)
        .sort({ createdAt: -1 })
        .limit(500)
        .lean();

      const result = admin
        ? issues
        : issues.map(publicIssue);

      return res.status(200).json({

        count: result.length,

        issues: result

      });

    } catch (err) {

      return next(err);

    }

  }
);

// View individual complaint

router.get(
  '/issues/:id',
  ensureDatabaseAvailable,

  async (req, res, next) => {

    try {

      const { id } = req.params;

      if (!isValidObjectId(id)) {

        return res.status(400).json({
          error: 'Invalid issue ID format.'
        });

      }

      const issue = await Issue
        .findById(id)
        .lean();

      if (!issue) {

        return res.status(404).json({
          error: 'Issue not found.'
        });

      }

      return res.status(200).json(

        isAdmin(req)
          ? issue
          : publicIssue(issue)

      );

    } catch (err) {

      return next(err);

    }

  }
);

// ADMIN ONLY: Update status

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
          error: 'Invalid issue ID format.'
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
          ]

        });

      }

      const updatedIssue =
        await Issue.findByIdAndUpdate(

          id,

          {
            status: status.trim()
          },

          {
            returnDocument: 'after',
            runValidators: true
          }

        ).lean();

      if (!updatedIssue) {

        return res.status(404).json({
          error: 'Issue not found.'
        });

      }

      const io = req.app.get('io');

      if (io) {

        io.emit(
          'issue:updated',
          publicIssue(updatedIssue)
        );

      }

      await emitStatsUpdate(req);

      return res.status(200).json(
        updatedIssue
      );

    } catch (err) {

      const details =
        extractValidationErrors(err);

      if (details) {

        return res.status(400).json({

          error: 'Validation failed.',

          details

        });

      }

      return next(err);

    }

  }
);

// ADMIN ONLY: Delete complaint

router.delete(
  '/issues/:id',

  requireAdmin,

  ensureDatabaseAvailable,

  async (req, res, next) => {

    try {

      const { id } = req.params;

      if (!isValidObjectId(id)) {

        return res.status(400).json({
          error: 'Invalid issue ID format.'
        });

      }

      const deletedIssue =
        await Issue.findByIdAndDelete(id)
          .lean();

      if (!deletedIssue) {

        return res.status(404).json({
          error: 'Issue not found.'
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

        id: String(deletedIssue._id)

      });

    } catch (err) {

      return next(err);

    }

  }
);

module.exports = router;

module.exports.computeStats = computeStats;