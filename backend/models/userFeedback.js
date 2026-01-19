// backend/models/userFeedback.js
const mongoose = require('mongoose');
const Schema = mongoose.Schema;

const UserFeedbackSchema = new Schema({
  userId: {
    type: Schema.Types.ObjectId,
    ref: 'User'
  },
  newsContent: {
    type: String,
    required: true
  },
  modelVerdict: {
    type: String,
    enum: ['Fake', 'Real'],
    required: true
  },
  userVerdict: {
    type: String,
    enum: ['Fake', 'Real', 'Unsure'],
    required: true
  },
  confidence: {
    type: Number,
    min: 0,
    max: 100
  },
  explanation: String,
  sourceUrls: [String],
  metadata: {
    browser: String,
    platform: String,
    timestamp: {
      type: Date,
      default: Date.now
    },
    sourceItemId: Schema.Types.ObjectId
  },
  status: {
    type: String,
    enum: ['Pending', 'Approved', 'Rejected', 'Verified'],
    default: 'Pending'
  },
  expertVerdict: {
    type: String,
    enum: ['Fake', 'Real']
  },
  expertNotes: String,
  verifiedBy: {
    type: Schema.Types.ObjectId,
    ref: 'User'
  },
  verifiedAt: Date,
  consensusVerdict: {
    type: String,
    enum: ['Fake', 'Real']
  },
  consensusStrength: Number,
  reviewedBy: {
    type: Schema.Types.ObjectId,
    ref: 'User'
  },
  reviewedAt: Date
});

// Add indexes for better query performance
UserFeedbackSchema.index({ 'newsContent': 'text' });
UserFeedbackSchema.index({ status: 1, modelVerdict: 1, userVerdict: 1 });
UserFeedbackSchema.index({ 'metadata.timestamp': -1 });

module.exports = mongoose.model('UserFeedback', UserFeedbackSchema);