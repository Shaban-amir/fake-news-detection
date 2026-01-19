// backend/routes/enhancedRoutes.js
const express = require('express');
const router = express.Router();
const enhancedDetectorCtrl = require('../controllers/enhancedDetectorCtrl');
const authMiddleware = require('../middleware/auth');

// Public route with optional authentication
router.post('/analyze', authMiddleware.optionalAuth, (req, res) => {
  return enhancedDetectorCtrl.analyzeNewsEnhanced(req, res);
});

// Reuse other routes from ensemble detector
router.post('/feedback', authMiddleware.isAuthenticated, (req, res) => {
  return enhancedDetectorCtrl.saveFeedback(req, res);
});

router.get('/statistics', authMiddleware.isAuthenticated, (req, res) => {
  return enhancedDetectorCtrl.getStatistics(req, res);
});

router.get('/patterns', authMiddleware.optionalAuth, (req, res) => {
  return enhancedDetectorCtrl.getPatterns(req, res);
});

router.get('/check/:id', authMiddleware.isAuthenticated, (req, res) => {
  return enhancedDetectorCtrl.getCheckById(req, res);
});

module.exports = router;