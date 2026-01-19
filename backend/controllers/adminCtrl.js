// backend/controllers/adminCtrl.js
const UserFeedback = require('../models/userFeedback');
const activeLearningService = require('../services/activeLearningService');
const datasetService = require('../services/datasetService');

exports.getPendingReviews = async (req, res) => {
  try {
    // Check if user is admin
    if (!req.user || !req.user.isAdmin) {
      return res.status(403).json({ success: false, message: 'Unauthorized' });
    }
    
    // Get all pending items that need review, excluding already reviewed items
    const allPendingItems = await UserFeedback.find({
      $or: [
        // Get items with explicit disagreement
        { $and: [
          { $expr: { $ne: ['$modelVerdict', '$userVerdict'] } },
          { userVerdict: { $ne: 'Unsure' } },
          { status: 'Pending' } // Only get Pending items
        ]},
        // Also get items marked as Pending
        { status: 'Pending' }
      ],
      // Exclude items that have already been reviewed
      verifiedBy: { $exists: false },
      reviewedBy: { $exists: false },
      expertVerdict: { $exists: false }
    })
    .sort({ 'metadata.timestamp': -1 });
    
    console.log(`Found ${allPendingItems.length} pending review items in the database`);
    
    // Filter out duplicates by content similarity
    const uniqueItems = [];
    const contentSet = new Set();
    
    for (const item of allPendingItems) {
      // Use first 100 chars as content fingerprint
      const contentFingerprint = item.newsContent.substring(0, 100);
      
      // If we have a user verdict that's not 'Unsure', prioritize it
      if (item.userVerdict !== 'Unsure') {
        // If we've seen this content before, check if we should replace it
        if (contentSet.has(contentFingerprint)) {
          // Find the existing item
          const existingIndex = uniqueItems.findIndex(ui => 
            ui.newsContent.substring(0, 100) === contentFingerprint);
          
          if (existingIndex >= 0) {
            const existingItem = uniqueItems[existingIndex];
            // If existing item has 'Unsure' verdict, replace it
            if (existingItem.userVerdict === 'Unsure') {
              uniqueItems[existingIndex] = item; // Update if exists
              console.log(`Updated existing pending item with ID ${item._id}`);
            }
          }
        } else {
          // New content, add to our list
          contentSet.add(contentFingerprint);
          uniqueItems.push(item);
          console.log(`Added new pending item with ID ${item._id}`);
        }
      } else if (!contentSet.has(contentFingerprint)) {
        // This is an 'Unsure' item we haven't seen before
        contentSet.add(contentFingerprint);
        uniqueItems.push(item);
        console.log(`Added 'Unsure' pending item with ID ${item._id}`);
      }
      // Skip 'Unsure' items with content we've seen before
    }
    
    // Get the first 20 items
    const pendingItems = uniqueItems.slice(0, 20);
    
    console.log(`Retrieved ${pendingItems.length} unique pending items for display`);
    
    res.status(200).json({
      success: true,
      pendingReviews: pendingItems,
      pendingCount: allPendingItems.length // Send the total count
    });
  } catch (error) {
    console.error('Error getting pending reviews:', error);
    res.status(500).json({ success: false, message: 'Error fetching reviews' });
  }
};

exports.submitReview = async (req, res) => {
  try {
    // Check if user is admin
    if (!req.user || !req.user.isAdmin) {
      return res.status(403).json({ success: false, message: 'Unauthorized' });
    }
    
    const { feedbackId, expertVerdict, notes } = req.body;
    
    if (!feedbackId || !expertVerdict) {
      return res.status(400).json({ success: false, message: 'Missing required fields' });
    }
    
    // Skip if verdict is "Skip"
    if (expertVerdict === 'Skip') {
      // Mark as skipped rather than just returning
      await UserFeedback.findByIdAndUpdate(
        feedbackId,
        {
          $set: {
            status: 'Verified', // Change status so it doesn't reappear
            reviewedBy: req.user.id,
            reviewedAt: new Date(),
            skipped: true // Add a flag to indicate this was skipped
          }
        }
      );
      
      return res.status(200).json({
        success: true,
        message: 'Review skipped',
        review: null
      });
    }
    
    // Validate verdict
    if (expertVerdict !== 'Fake' && expertVerdict !== 'Real') {
      return res.status(400).json({ success: false, message: 'Invalid verdict' });
    }
    
    // Update the feedback entry with expert verdict
    const updatedFeedback = await UserFeedback.findByIdAndUpdate(
      feedbackId,
      {
        $set: {
          status: 'Verified',
          expertVerdict: expertVerdict,
          expertNotes: notes,
          verifiedBy: req.user.id,
          verifiedAt: new Date(),
          reviewedBy: req.user.id,
          reviewedAt: new Date()
        }
      },
      { new: true }
    );
    
    if (!updatedFeedback) {
      return res.status(404).json({ success: false, message: 'Feedback not found' });
    }
    
    // Queue item for addition to training dataset and log the result
    const queueResult = await datasetService.queueForTrainingDataset(updatedFeedback);
    console.log(`Queued for training dataset: ${queueResult ? 'Success' : 'Failed'}`);
    
    res.status(200).json({
      success: true,
      message: 'Review submitted successfully',
      review: updatedFeedback
    });
  } catch (error) {
    console.error('Error submitting review:', error);
    res.status(500).json({ success: false, message: 'Error submitting review' });
  }
};

// Get dataset statistics for admin dashboard
exports.getDatasetStats = async (req, res) => {
  try {
    // Check if user is admin
    if (!req.user || !req.user.isAdmin) {
      return res.status(403).json({ success: false, message: 'Unauthorized' });
    }
    
    // Get counts by status
    const statusCounts = await UserFeedback.aggregate([
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 }
        }
      }
    ]);
    
    // Count items needing review (both status=Pending and disagreements)
    const pendingCount = await UserFeedback.countDocuments({
      $or: [
        // Get items with explicit disagreement
        { $and: [
          { $expr: { $ne: ['$modelVerdict', '$userVerdict'] } },
          { userVerdict: { $ne: 'Unsure' } }
        ]},
        // Also get items marked as Pending
        { status: 'Pending' }
      ]
    });
    
    // Get counts by verdict
    const verdictCounts = await UserFeedback.aggregate([
      {
        $group: {
          _id: '$modelVerdict',
          count: { $sum: 1 }
        }
      }
    ]);
    
    // Get counts where model and user disagree
    const disagreementCount = await UserFeedback.countDocuments({
      $expr: { $ne: ['$modelVerdict', '$userVerdict'] },
      userVerdict: { $ne: 'Unsure' }
    });
    
    // Format for frontend
    const pendingStatus = statusCounts.find(item => item._id === 'Pending')?.count || 0;
    const verifiedCount = statusCounts.find(item => item._id === 'Verified')?.count || 0;
    const fakeCount = verdictCounts.find(item => item._id === 'Fake')?.count || 0;
    const realCount = verdictCounts.find(item => item._id === 'Real')?.count || 0;
    
    console.log(`Dataset stats: pendingCount=${pendingCount}, disagreements=${disagreementCount}`);
    
    res.status(200).json({
      success: true,
      statistics: {
        pendingCount: pendingCount, // Use our direct count instead of status count
        verifiedCount,
        fakeCount,
        realCount,
        disagreementCount,
        totalCount: pendingStatus + verifiedCount,
        activeLearningCount: disagreementCount // For active learning display
      }
    });
  } catch (error) {
    console.error('Error getting dataset stats:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching statistics'
    });
  }
};