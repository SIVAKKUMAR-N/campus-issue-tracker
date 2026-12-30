const mongoose = require('mongoose');

const CATEGORIES = [
  'Electrical',
  'Plumbing',
  'Network',
  'Classroom',
  'Maintenance',
  'Other',
];

const STATUSES = ['Pending', 'In Progress', 'Resolved'];

const issueSchema = new mongoose.Schema(
  {
    studentName: {
      type: String,
      required: [true, 'Student name is required.'],
      trim: true,
      minlength: [2, 'Student name must be at least 2 characters long.'],
      maxlength: [100, 'Student name cannot exceed 100 characters.'],
    },
    title: {
      type: String,
      required: [true, 'Issue title is required.'],
      trim: true,
      minlength: [3, 'Issue title must be at least 3 characters long.'],
      maxlength: [150, 'Issue title cannot exceed 150 characters.'],
    },
    description: {
      type: String,
      required: [true, 'Issue description is required.'],
      trim: true,
      minlength: [5, 'Issue description must be at least 5 characters long.'],
      maxlength: [2000, 'Issue description cannot exceed 2000 characters.'],
    },
    category: {
      type: String,
      required: [true, 'Category is required.'],
      enum: {
        values: CATEGORIES,
        message: `Category must be one of: ${CATEGORIES.join(', ')}.`,
      },
    },
    status: {
      type: String,
      required: true,
      enum: {
        values: STATUSES,
        message: `Status must be one of: ${STATUSES.join(', ')}.`,
      },
      default: 'Pending',
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

issueSchema.index({ createdAt: -1 });
issueSchema.index({ status: 1, category: 1 });

const Issue = mongoose.model('Issue', issueSchema);

module.exports = {
  Issue,
  CATEGORIES,
  STATUSES,
};
