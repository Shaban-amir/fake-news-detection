// backend/controllers/dashboardCtrl.js
const fs = require('fs');
const path = require('path');
const UserFeedback = require('../models/userFeedback');

exports.getDatasetStats = async (req, res) => {
  try {
    // Check authorization
    if (!req.user || (!req.user.isAdmin && !req.user.isResearcher)) {
      return res.status(403).json({ success: false, message: 'Unauthorized' });
    }
    
    // Get feedback statistics
    const feedbackStats = await UserFeedback.aggregate([
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 }
        }
      }
    ]);
    
    // Get model metrics
    const metricsPath = path.join(__dirname, '../ml/model/models/training_metrics.json');
    let modelMetrics = {};
    
    if (fs.existsSync(metricsPath)) {
      try {
        const metricsData = fs.readFileSync(metricsPath, 'utf8');
        modelMetrics = JSON.parse(metricsData);
      } catch (error) {
        console.error('Error reading metrics file:', error);
        modelMetrics = { error: 'Failed to read metrics' };
      }
    } else {
      modelMetrics = { message: 'No metrics available yet' };
    }
    
    // Get dataset size
    const datasetSize = {
      original: 0,
      activeLearning: 0
    };
    
    // Count active learning samples
    const activeLearningDir = path.join(__dirname, '../data/active_learning');
    if (fs.existsSync(activeLearningDir)) {
      try {
        const files = fs.readdirSync(activeLearningDir).filter(file => file.endsWith('.json'));
        for (const file of files) {
          const fileContent = fs.readFileSync(path.join(activeLearningDir, file), 'utf8');
          datasetSize.activeLearning += JSON.parse(fileContent).length;
        }
      } catch (error) {
        console.error('Error counting active learning samples:', error);
      }
    }
    
    // Get disagreement statistics (where user and model differ)
    const disagreementStats = await UserFeedback.countDocuments({
      $expr: { $ne: ['$modelVerdict', '$userVerdict'] }
    });
    
    res.status(200).json({
      success: true,
      statistics: {
        feedback: feedbackStats,
        dataset: datasetSize,
        model: modelMetrics,
        disagreements: disagreementStats
      }
    });
  } catch (error) {
    console.error('Error fetching dataset stats:', error);
    res.status(500).json({ success: false, message: 'Error fetching statistics' });
  }
};