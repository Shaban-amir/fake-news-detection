// backend/services/schedulerService.js
const cron = require('node-cron');
const datasetService = require('./datasetService');
const UserFeedback = require('../models/userFeedback');
const fs = require('fs');
const path = require('path');

// Initialize the scheduler
function initializeScheduler() {
  console.log('Initializing task scheduler...');
  
  // Only proceed if active learning is enabled
  if (process.env.ACTIVE_LEARNING_ENABLED !== 'true') {
    console.log('Active learning disabled, scheduler not initialized');
    return;
  }
  
  // Schedule weekly model retraining (Sunday at 2 AM)
  cron.schedule('0 2 * * 0', async () => {
    console.log('Running scheduled model retraining...');
    
    try {
      // Check if we have enough new data to justify retraining
      const datasetFolder = path.join(__dirname, '../data/active_learning');
      if (!fs.existsSync(datasetFolder)) {
        console.log('No active learning dataset folder found, skipping retraining');
        return;
      }
      
      // Count new entries since last training
      let newEntries = 0;
      try {
        newEntries = fs.readdirSync(datasetFolder)
          .filter(file => file.endsWith('.json'))
          .reduce((count, file) => {
            const content = fs.readFileSync(path.join(datasetFolder, file), 'utf8');
            return count + JSON.parse(content).length;
          }, 0);
      } catch (error) {
        console.error('Error counting new entries:', error);
      }
      
      console.log(`Found ${newEntries} new entries for training`);
      
      // Only retrain if we have at least 50 new entries
      if (newEntries >= 50) {
        datasetService.triggerModelRetraining();
        console.log('Model retraining triggered');
      } else {
        console.log('Not enough new data for retraining, skipping');
      }
    } catch (error) {
      console.error('Error in scheduled retraining:', error);
    }
  });
  
  // Schedule daily processing of pending feedback (Every day at 1 AM)
  cron.schedule('0 1 * * *', async () => {
    console.log('Processing pending feedback...');
    
    try {
      // Check for entries where multiple users agree but disagree with model
      const userConsensusItems = await UserFeedback.aggregate([
        // Group by news content
        { $group: {
          _id: '$newsContent',
          modelVerdict: { $first: '$modelVerdict' },
          userVerdicts: { $push: '$userVerdict' },
          ids: { $push: '$_id' },
          count: { $sum: 1 }
        }},
        // Filter where we have multiple entries
        { $match: { count: { $gte: 3 } }},
        // Calculate consensus
        { $project: {
          modelVerdict: 1,
          ids: 1,
          userVerdicts: 1,
          fakeCounts: {
            $size: {
              $filter: {
                input: '$userVerdicts',
                as: 'verdict',
                cond: { $eq: ['$$verdict', 'Fake'] }
              }
            }
          },
          realCounts: {
            $size: {
              $filter: {
                input: '$userVerdicts',
                as: 'verdict',
                cond: { $eq: ['$$verdict', 'Real'] }
              }
            }
          },
          total: { $size: '$userVerdicts' }
        }},
        // Only include items with strong consensus
        { $match: {
          $or: [
            // 75% or more agree it's fake
            { fakeCounts: { $gte: { $multiply: ['$total', 0.75] } } },
            // 75% or more agree it's real
            { realCounts: { $gte: { $multiply: ['$total', 0.75] } } }
          ]
        }},
        // Add consensus verdict
        { $project: {
          modelVerdict: 1,
          ids: 1,
          consensusVerdict: {
            $cond: {
              if: { $gte: ['$fakeCounts', '$realCounts'] },
              then: 'Fake',
              else: 'Real'
            }
          },
          consensusStrength: {
            $max: [
              { $divide: ['$fakeCounts', '$total'] },
              { $divide: ['$realCounts', '$total'] }
            ]
          }
        }},
        // Only include where consensus disagrees with model
        { $match: {
          $expr: { $ne: ['$modelVerdict', '$consensusVerdict'] }
        }}
      ]);
      
      console.log(`Found ${userConsensusItems.length} items with user consensus that disagrees with model`);
      
      // Process these items and add to training dataset
      for (const item of userConsensusItems) {
        // Get the first feedback item with this content
        const feedback = await UserFeedback.findById(item.ids[0]);
        
        if (feedback) {
          // Mark it as verified by consensus
          feedback.status = 'Verified';
          feedback.consensusVerdict = item.consensusVerdict;
          feedback.consensusStrength = item.consensusStrength;
          await feedback.save();
          
          // Add to training dataset
          await datasetService.queueForTrainingDataset({
            _id: feedback._id,
            newsContent: feedback.newsContent,
            expertVerdict: item.consensusVerdict,
            source: 'user_consensus',
            consensusStrength: item.consensusStrength
          });
          
          console.log(`Added consensus item to training dataset: ${feedback._id}`);
        }
      }
      
    } catch (error) {
      console.error('Error processing pending feedback:', error);
    }
  });
  
  console.log('Task scheduler initialized');
}

module.exports = { initializeScheduler };