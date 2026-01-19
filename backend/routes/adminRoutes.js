// backend/routes/adminRoutes.js
const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const adminCtrl = require('../controllers/adminCtrl');
const authMiddleware = require('../middleware/auth');
const dashboardCtrl = require('../controllers/dashboardCtrl');

// Admin middleware to check if user is admin
const isAdmin = (req, res, next) => {
  if (!req.user || !req.user.isAdmin) {
    return res.status(403).json({ success: false, message: 'Unauthorized' });
  }
  next();
};

// All routes require authentication and admin privileges
router.use(authMiddleware.isAuthenticated, isAdmin);

// Admin dashboard routes
router.get('/pending-reviews', adminCtrl.getPendingReviews);
router.post('/submit-review', adminCtrl.submitReview);
router.get('/dataset-stats', dashboardCtrl.getDatasetStats);

// Model management routes
router.post('/trigger-retraining', async (req, res) => {
  try {
    const datasetService = require('../services/datasetService');
    const started = datasetService.triggerModelRetraining();
    
    if (started) {
      res.status(200).json({
        success: true,
        message: 'Model retraining started'
      });
    } else {
      res.status(500).json({
        success: false,
        message: 'Failed to start model retraining'
      });
    }
  } catch (error) {
    console.error('Error triggering retraining:', error);
    res.status(500).json({
      success: false,
      message: 'Error triggering retraining: ' + error.message
    });
  }
});

// Route to check model status (trained or not)
router.get('/model-status', async (req, res) => {
  try {
    const MODEL_DIR = path.join(__dirname, '../ml/model');
    const modelFiles = fs.readdirSync(MODEL_DIR).filter(file => file.endsWith('.pkl'));
    
    const status = {
      trained: modelFiles.length > 0,
      modelCount: modelFiles.length,
      modelFiles: modelFiles.slice(0, 5), // List up to 5 model files
      needsTraining: modelFiles.length === 0
    };
    
    res.status(200).json({
      success: true,
      status
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Error checking model status: ' + error.message
    });
  }
});

// Route to check dataset stats
router.get('/dataset-info', async (req, res) => {
  try {
    const MAIN_DATA_DIR = path.join(__dirname, '../data');
    const fakeCSVPath = path.join(MAIN_DATA_DIR, 'Fake.csv');
    const trueCSVPath = path.join(MAIN_DATA_DIR, 'True.csv');
    
    const fakeExists = fs.existsSync(fakeCSVPath);
    const trueExists = fs.existsSync(trueCSVPath);
    
    // Count lines in CSV files
    let fakeCount = 0;
    let trueCount = 0;
    
    if (fakeExists) {
      const content = fs.readFileSync(fakeCSVPath, 'utf8');
      fakeCount = content.split('\n').length - 1; // Subtract 1 for header row
    }
    
    if (trueExists) {
      const content = fs.readFileSync(trueCSVPath, 'utf8');
      trueCount = content.split('\n').length - 1; // Subtract 1 for header row
    }
    
    // Check feedback data
    const DATA_DIR = path.join(MAIN_DATA_DIR, 'active_learning');
    const fakeJSONPath = path.join(DATA_DIR, 'new_fake.json');
    const realJSONPath = path.join(DATA_DIR, 'new_real.json');
    
    let feedbackFakeCount = 0;
    let feedbackRealCount = 0;
    
    if (fs.existsSync(fakeJSONPath)) {
      try {
        const fakeItems = JSON.parse(fs.readFileSync(fakeJSONPath, 'utf8'));
        feedbackFakeCount = fakeItems.length;
      } catch (error) {
        console.error(`Error reading fake news JSON: ${error}`);
      }
    }
    
    if (fs.existsSync(realJSONPath)) {
      try {
        const realItems = JSON.parse(fs.readFileSync(realJSONPath, 'utf8'));
        feedbackRealCount = realItems.length;
      } catch (error) {
        console.error(`Error reading real news JSON: ${error}`);
      }
    }
    
    res.status(200).json({
      success: true,
      datasets: {
        original: {
          fakeExists,
          trueExists,
          fakeCount,
          trueCount,
          totalCount: fakeCount + trueCount
        },
        feedback: {
          fakeCount: feedbackFakeCount,
          realCount: feedbackRealCount,
          totalCount: feedbackFakeCount + feedbackRealCount
        },
        combined: {
          fakeCount: fakeCount + feedbackFakeCount,
          realCount: trueCount + feedbackRealCount,
          totalCount: fakeCount + trueCount + feedbackFakeCount + feedbackRealCount
        }
      }
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Error checking dataset info: ' + error.message
    });
  }
});

module.exports = router;