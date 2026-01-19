/**
 * Search History Routes
 * 
 * This module defines routes for managing user search history.
 */
const express = require('express');
const router = express.Router();
const searchHistoryCtrl = require('../controllers/searchHisCtrl');
const authMiddleware = require('../middleware/auth');

// All routes require authentication
router.use(authMiddleware.isAuthenticated);

// Get search history for the authenticated user
router.get('/', (req, res) => {
  return searchHistoryCtrl.getSearchHistory(req, res);
});

// Add a new search to history
router.post('/', (req, res) => {
  return searchHistoryCtrl.addSearchHistory(req, res);
});

// Delete a specific search entry
router.delete('/:id', (req, res) => {
  return searchHistoryCtrl.deleteSearchHistory(req, res);
});

// Clear all search history for a user
router.delete('/', (req, res) => {
  return searchHistoryCtrl.clearSearchHistory(req, res);
});

module.exports = router;