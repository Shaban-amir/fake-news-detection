// backend/services/activeLearningService.js
const UserFeedback = require('../models/userFeedback');
const { detect } = require('../ml/ensemble');

// This function helps convert a UserFeedback document to the standardized format
function standardizeFormat(feedback) {
  return {
    feedbackId: feedback._id,
    newsContent: feedback.newsContent,
    modelVerdict: feedback.modelVerdict,
    userVerdict: feedback.userVerdict,
    confidence: feedback.confidence,
    uncertainty: 0.5, // Default value
    status: feedback.status,
    metadata: feedback.metadata
  };
}

// Uncertainty sampling - select cases where the model is most uncertain
async function selectUncertainSamples(limit = 20) {
  try {
    // Look for both explicit disagreements and items marked as 'Unsure'
    const feedbackItems = await UserFeedback.find({
      $or: [
        // Where model and user disagree
        { $expr: { $ne: ['$modelVerdict', '$userVerdict'] } },
        // Items with low confidence
        { confidence: { $lt: 70 } },
        // Items that are still unsure
        { userVerdict: 'Unsure' },
        // Items marked as pending
        { status: 'Pending' }
      ]
    }).sort({ 'metadata.timestamp': -1 }).limit(limit);
    
    if (!feedbackItems || feedbackItems.length === 0) {
      console.log('No uncertain samples found');
      return [];
    }
    
    // Format them for the front-end
    return feedbackItems.map(feedback => ({
      feedbackId: feedback._id,
      newsContent: feedback.newsContent,
      modelVerdict: feedback.modelVerdict,
      userVerdict: feedback.userVerdict,
      confidence: feedback.confidence,
      uncertainty: 0.5,  // Default uncertainty value
      status: feedback.status
    }));
  } catch (error) {
    console.error('Error selecting uncertain samples:', error);
    return [];
  }
}

// Diversity sampling - ensure diverse samples for training
async function selectDiverseSamples(limit = 10) {
  try {
    // Simple implementation: Get a random sample of feedback entries
    const randomSamples = await UserFeedback.aggregate([
      { $match: { status: 'Pending' } },
      { $sample: { size: limit } }
    ]);
    
    // Convert to the same format as uncertain samples
    return randomSamples.map(sample => ({
      feedbackId: sample._id,
      newsContent: sample.newsContent.substring(0, 300),
      uncertainty: 0.5, // Default uncertainty
      modelVerdict: sample.modelVerdict,
      userVerdict: sample.userVerdict
    }));
  } catch (error) {
    console.error('Error selecting diverse samples:', error);
    return [];
  }
}

// A function to create some sample items if none exist
async function ensureSampleItems() {
  try {
    // Check if we have any feedback items
    const count = await UserFeedback.countDocuments({});
    
    // If we have items, no need to create samples
    if (count > 0) {
      return;
    }
    
    // Create a few sample items for testing - set userVerdict to "Unsure" instead of null
    const sampleItems = [
      
    ];
    
    for (const item of sampleItems) {
      const feedback = new UserFeedback(item);
      await feedback.save();
      console.log(`Created sample item with ID: ${feedback._id}`);
    }
    
    console.log('Created sample items for active learning');
  } catch (error) {
    console.error('Error creating sample items:', error);
  }
}

// Export the function
module.exports = {
  selectUncertainSamples,
  selectDiverseSamples,
  ensureSampleItems
};