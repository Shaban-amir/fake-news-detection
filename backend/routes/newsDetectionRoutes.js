const express = require('express');
const router = express.Router();
const newsDetectionCtrl = require('../controllers/newsDetectionCtrl');
const authMiddleware = require('../middleware/auth');

// Public route with optional authentication 
// This allows both logged-in and anonymous users to analyze news
// But logged-in users will have their history saved
router.post('/analyze', authMiddleware.optionalAuth, (req, res) => {
  return newsDetectionCtrl.analyzeNews(req, res);
});

// Protected routes - requires authentication
router.post('/feedback', authMiddleware.isAuthenticated, (req, res) => {
  return newsDetectionCtrl.saveFeedback(req, res);
});

router.get('/statistics', authMiddleware.isAuthenticated, (req, res) => {
  return newsDetectionCtrl.getStatistics(req, res);
});

module.exports = router;