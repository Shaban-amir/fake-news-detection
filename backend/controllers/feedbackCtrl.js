// backend/controllers/feedbackCtrl.js
const UserFeedback = require('../models/userFeedback');
const activeLearningService = require('../services/activeLearningService');
const datasetService = require('../services/datasetService');

exports.submitFeedback = async (req, res) => {
  try {
    const { newsContent, modelVerdict, userVerdict, confidence, explanation, sourceUrls } = req.body;
    const userId = req.user ? req.user.id : null;
    
    // Create new feedback entry
    const feedback = new UserFeedback({
      userId,
      newsContent,
      modelVerdict,
      userVerdict: userVerdict || "Unsure", // Default to "Unsure" if not provided
      confidence,
      explanation,
      sourceUrls,
      metadata: {
        browser: req.headers['user-agent'],
        platform: req.headers['sec-ch-ua-platform'],
        timestamp: new Date()
      }
    });
    
    await feedback.save();
    
    // If model and user disagree, flag for review
    if (modelVerdict !== userVerdict && userVerdict !== 'Unsure') {
      feedback.status = 'Pending'; // Mark for review
      await feedback.save();
      console.log(`Flagging item ${feedback._id} for review: model said ${modelVerdict}, user said ${userVerdict}`);
    }
    
    res.status(201).json({
      success: true,
      message: 'Feedback submitted successfully. Thank you for helping improve our system!',
      feedbackId: feedback._id
    });
  } catch (error) {
    console.error('Error submitting feedback:', error);
    res.status(500).json({
      success: false,
      message: 'Error submitting feedback'
    });
  }
};

exports.getSuggestion = async (req, res) => {
  try {
    // Try to get an uncertain item that needs validation
    const uncertainItems = await activeLearningService.selectUncertainSamples(1);
    
    if (uncertainItems && uncertainItems.length > 0) {
      // Found an uncertain item
      const feedback = await UserFeedback.findById(uncertainItems[0].feedbackId);
      
      if (feedback) {
        console.log(`Returning active learning item: ${feedback._id}`);
        return res.status(200).json({
          success: true,
          item: feedback
        });
      }
    }
    
    // If no uncertain items, try to get a random item from the database
    // that the user hasn't given feedback on
    const userId = req.user ? req.user.id : null;
    
    const randomItem = await UserFeedback.aggregate([
      { $match: { 
        $or: [
          { userId: { $ne: userId } },
          { userId: null }
        ]
      }},
      { $sample: { size: 1 } }
    ]);
    
    if (randomItem && randomItem.length > 0) {
      console.log(`Returning random item: ${randomItem[0]._id}`);
      return res.status(200).json({
        success: true,
        item: randomItem[0]
      });
    }
    
    // As a fallback, get any feedback item
    const anyItem = await UserFeedback.findOne({}).sort({ 'metadata.timestamp': -1 });
    if (anyItem) {
      console.log(`Returning any available item: ${anyItem._id}`);
      return res.status(200).json({
        success: true,
        item: anyItem
      });
    }
    
    // No items available, but return 200 with an empty state rather than 404
    console.log('No items available for review');
    return res.status(200).json({
      success: false,
      message: 'No items available for review at this time',
      emptyState: true
    });
    
  } catch (error) {
    console.error('Error getting suggestion:', error);
    res.status(500).json({
      success: false,
      message: 'Error getting suggestion'
    });
  }
};

exports.submitLearningFeedback = async (req, res) => {
  try {
    const { itemId, userVerdict } = req.body;
    const userId = req.user ? req.user.id : null;
    
    if (!itemId || !userVerdict) {
      return res.status(400).json({
        success: false,
        message: 'Item ID and verdict are required'
      });
    }
    
    const feedbackItem = await UserFeedback.findById(itemId);
    
    if (!feedbackItem) {
      return res.status(404).json({
        success: false,
        message: 'Feedback item not found'
      });
    }
    
    // Save this as a new feedback entry
    const newFeedback = new UserFeedback({
      userId,
      newsContent: feedbackItem.newsContent,
      modelVerdict: feedbackItem.modelVerdict,
      userVerdict,
      metadata: {
        browser: req.headers['user-agent'],
        platform: req.headers['sec-ch-ua-platform'],
        timestamp: new Date(),
        sourceItemId: itemId
      }
    });
    
    await newFeedback.save();
    
    // If model and user disagree, flag for review
    if (feedbackItem.modelVerdict !== userVerdict && userVerdict !== 'Unsure') {
      newFeedback.status = 'Pending';
      await newFeedback.save();
      console.log(`Flagging new item ${newFeedback._id} for review: model said ${feedbackItem.modelVerdict}, user said ${userVerdict}`);
    }
    
    res.status(200).json({
      success: true,
      message: 'Feedback recorded successfully'
    });
    
  } catch (error) {
    console.error('Error submitting learning feedback:', error);
    res.status(500).json({
      success: false,
      message: 'Error submitting feedback'
    });
  }
};

// Get a specific feedback item by ID
exports.getItemById = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user ? req.user.id : null;
    
    if (!id) {
      return res.status(400).json({
        success: false,
        message: 'Feedback ID is required'
      });
    }
    
    const feedback = await UserFeedback.findById(id);
    
    if (!feedback) {
      return res.status(404).json({
        success: false,
        message: 'Feedback item not found'
      });
    }
    
    res.status(200).json({
      success: true,
      item: feedback
    });
    
  } catch (error) {
    console.error('Error fetching feedback item:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching feedback item'
    });
  }
};

// Get user's feedback history
exports.getUserHistory = async (req, res) => {
  try {
    const userId = req.user ? req.user.id : null;
    
    if (!userId) {
      return res.status(401).json({
        success: false,
        message: 'User ID required'
      });
    }
    
    // Get user's search history IDs
    const SearchHistory = require('../models/searchHistory');
    const searchIds = await SearchHistory.find({ userId }).distinct('_id');
    
    // Find feedback items created by this user or referencing their search history
    const feedbackItems = await UserFeedback.find({
      $or: [
        { userId },
        { 'metadata.sourceItemId': { $in: searchIds } }
      ]
    }).sort({ 'metadata.timestamp': -1 }).limit(20);
    
    res.status(200).json({
      success: true,
      feedbackHistory: feedbackItems
    });
    
  } catch (error) {
    console.error('Error getting user feedback history:', error);
    res.status(500).json({
      success: false,
      message: 'Error retrieving feedback history'
    });
  }
};