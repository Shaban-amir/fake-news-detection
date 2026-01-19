// backend/routes/feedbackRoutes.js
const express = require('express');
const router = express.Router();
const feedbackCtrl = require('../controllers/feedbackCtrl');
const authMiddleware = require('../middleware/auth');

// Submit feedback route - optional auth to allow anonymous feedback
router.post('/submit', authMiddleware.optionalAuth, feedbackCtrl.submitFeedback);

// User feedback history - requires authentication
router.get('/history', authMiddleware.isAuthenticated, async (req, res) => {
  try {
    const UserFeedback = require('../models/userFeedback');
    
    const feedbackHistory = await UserFeedback.find({ userId: req.user.id })
      .sort({ 'metadata.timestamp': -1 })
      .select('-newsContent');
      
    res.status(200).json({
      success: true,
      feedbackHistory
    });
  } catch (error) {
    console.error('Error fetching feedback history:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching feedback history'
    });
  }
});

// Add this endpoint to your feedbackRoutes.js file
router.get('/user-history', authMiddleware.isAuthenticated, async (req, res) => {
  try {
    const UserFeedback = require('../models/userFeedback');
    
    const feedbackHistory = await UserFeedback.find({ 
      $or: [
        { userId: req.user.id },
        { metadata: { sourceItemId: { $in: await getUserSearchIds(req.user.id) } } }
      ]
    })
    .sort({ 'metadata.timestamp': -1 })
    .limit(20);
      
    res.status(200).json({
      success: true,
      feedbackHistory
    });
  } catch (error) {
    console.error('Error fetching user feedback history:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching feedback history'
    });
  }
});

// Add the following endpoint to get a specific feedback item
router.get('/get-item/:id', authMiddleware.isAuthenticated, async (req, res) => {
  try {
    const UserFeedback = require('../models/userFeedback');
    
    const item = await UserFeedback.findById(req.params.id);
    
    if (!item) {
      return res.status(404).json({
        success: false,
        message: 'Item not found'
      });
    }
    
    res.status(200).json({
      success: true,
      item
    });
  } catch (error) {
    console.error('Error fetching feedback item:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching feedback item'
    });
  }
});
// Add these routes to your feedbackRoutes.js file
router.get('/user-history', authMiddleware.isAuthenticated, feedbackCtrl.getUserHistory);
router.get('/get-item/:id', authMiddleware.isAuthenticated, feedbackCtrl.getItemById);

// Active learning routes
router.get('/get-suggestion', authMiddleware.isAuthenticated, feedbackCtrl.getSuggestion);
router.post('/submit-learning', authMiddleware.isAuthenticated, feedbackCtrl.submitLearningFeedback);

// Helper function to get user's search history IDs
async function getUserSearchIds(userId) {
  try {
    const SearchHistory = require('../models/searchHistory');
    const searches = await SearchHistory.find({ userId }).select('_id');
    return searches.map(s => s._id);
  } catch (error) {
    console.error('Error fetching user search IDs:', error);
    return [];
  }
}

module.exports = router;