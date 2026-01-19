const mongoose = require('mongoose');

const SearchHistorySchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    userName: {
        type: String,
        required: true
    },
    userEmail: {
        type: String,
        required: true
    },
    searchQuery: {
        type: String,
        required: true
    },
    result: {
        type: String,
        enum: ['Fake', 'Real'],
        required: true
    },
    confidence: {
        type: Number,
        required: true
    },
    timestamp: {
        type: Date,
        default: Date.now
    },
    feedback: {
        isAccurate: Boolean,
        detail: String,
        rating: Number,
        timestamp: Date
    },
    analysis: {
        type: Object
    },
    sourceUrl: {
        original: String,
        processed: String
    }
});

// Add indexes for better query performance
SearchHistorySchema.index({ userId: 1, timestamp: -1 });
SearchHistorySchema.index({ searchQuery: 'text' });
SearchHistorySchema.index({ result: 1 });

module.exports = mongoose.model('SearchHistory', SearchHistorySchema);