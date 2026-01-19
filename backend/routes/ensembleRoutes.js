/**
 * Ensemble Detector Routes
 * 
 * This module defines routes for the enhanced ensemble fake news detection system.
 */
const express = require('express');
const router = express.Router();
const ensembleDetectorCtrl = require('../controllers/ensembleDetectorCtrl');
const authMiddleware = require('../middleware/auth');

// Public route with optional authentication 
// This allows both logged-in and anonymous users to analyze news
// But logged-in users will have their history saved
router.post('/analyze', authMiddleware.optionalAuth, (req, res) => {
  return ensembleDetectorCtrl.analyzeNews(req, res);
});

// Protected routes - requires authentication
router.post('/feedback', authMiddleware.isAuthenticated, (req, res) => {
  return ensembleDetectorCtrl.saveFeedback(req, res);
});

router.get('/statistics', authMiddleware.isAuthenticated, (req, res) => {
  return ensembleDetectorCtrl.getStatistics(req, res);
});

// Get common patterns in fake and real news
router.get('/patterns', authMiddleware.optionalAuth, (req, res) => {
  return ensembleDetectorCtrl.getPatterns(req, res);
});

// Get specific check by ID
router.get('/check/:id', authMiddleware.isAuthenticated, (req, res) => {
  return ensembleDetectorCtrl.getCheckById(req, res);
});

module.exports = router;