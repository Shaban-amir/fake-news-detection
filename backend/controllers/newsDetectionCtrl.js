const { detectFakeNews } = require('../ml/detector');
const SearchHistory = require('../models/searchHistory');
const User = require('../models/user');
const mongoose = require('mongoose');

// Process news content and detect if it's fake
exports.analyzeNews = async (req, res) => {
    try {
        const { newsContent } = req.body;
        
        if (!newsContent) {
            return res.status(400).json({ 
                success: false,
                message: 'News content is required' 
            });
        }
        
        // Get user ID if authenticated
        const userId = req.user ? req.user.id : null;
        
        // Analyze the news content
        const result = await detectFakeNews(newsContent);
        
        // Create search history entry object
        let searchHistory = null;
        
        // Save to search history if user is authenticated
        if (userId) {
            try {
                // Get the user's name and email for storing with the history
                const user = await User.findById(userId).select('name email');
                if (!user) {
                    return res.status(401).json({ success: false, message: 'User not found' });
                }
                
                searchHistory = new SearchHistory({
                    userId, // Still keep userId for database queries
                    userName: user.name, // Add user name
                    userEmail: user.email, // Add user email
                    searchQuery: newsContent.substring(0, 200), // Store first 200 chars
                    result: result.isFake ? 'Fake' : 'Real',
                    confidence: result.confidence,
                    timestamp: new Date()
                });
                
                await searchHistory.save();
                console.log(`Search history saved for: ${user.name}`);
            } catch (dbError) {
                console.error('Error saving to search history');
                // Continue even if saving history fails
            }
        }
        
        // Return result to client
        res.status(200).json({
            success: true,
            searchId: searchHistory ? searchHistory._id : null,
            result: {
                isFake: result.isFake,
                confidence: result.confidence,
                message: result.isFake 
                    ? 'Our algorithm has identified potential misinformation in this content.'
                    : 'Our algorithm did not detect significant signs of misinformation.'
            }
        });
    } catch (error) {
        console.error('Error analyzing news');
        res.status(500).json({ 
            success: false,
            message: 'Error analyzing news content: ' + error.message
        });
    }
};

// Save user feedback on detection accuracy
exports.saveFeedback = async (req, res) => {
    try {
        const { searchId, isAccurate, feedbackDetail, rating } = req.body;
        const userId = req.user ? req.user.id : null;
        
        if (!userId) {
            return res.status(401).json({ success: false, message: 'Unauthorized' });
        }
        
        if (!searchId) {
            return res.status(400).json({ success: false, message: 'Search ID is required' });
        }
        
        // Validate that the searchId is a valid ObjectId
        if (!mongoose.Types.ObjectId.isValid(searchId)) {
            return res.status(400).json({ success: false, message: 'Invalid search ID format' });
        }
        
        // Get user info for logging
        const user = await User.findById(userId).select('name email');
        if (!user) {
            return res.status(404).json({ success: false, message: 'User not found' });
        }
        
        // Find the search history entry
        const searchEntry = await SearchHistory.findOne({ 
            _id: searchId,
            userId: userId
        });
        
        if (!searchEntry) {
            return res.status(404).json({ success: false, message: 'Search history not found' });
        }
        
        // Update with feedback
        searchEntry.feedback = {
            isAccurate: isAccurate,
            detail: feedbackDetail || '',
            rating: rating || 0,
            timestamp: new Date()
        };
        
        await searchEntry.save();
        console.log(`Feedback saved for: ${user.name}`);
        
        res.status(200).json({ 
            success: true,
            message: 'Feedback saved successfully' 
        });
    } catch (error) {
        console.error('Error saving feedback');
        res.status(500).json({ 
            success: false,
            message: 'Error saving feedback: ' + error.message
        });
    }
};

// Get analysis statistics for the user
exports.getStatistics = async (req, res) => {
    try {
        const userId = req.user ? req.user.id : null;
        
        if (!userId) {
            return res.status(401).json({ success: false, message: 'Unauthorized' });
        }
        
        // Get user info for logging
        const user = await User.findById(userId).select('name email');
        if (!user) {
            return res.status(404).json({ success: false, message: 'User not found' });
        }
        
        // Get total verifications
        const totalVerified = await SearchHistory.countDocuments({ userId });
        
        // Get fake news count
        const fakeNewsCount = await SearchHistory.countDocuments({ 
            userId,
            result: 'Fake'
        });
        
        // Get feedback count
        const feedbackCount = await SearchHistory.countDocuments({ 
            userId,
            'feedback.isAccurate': { $exists: true }
        });
        
        // Get recent checks - adding proper sort and limit
        const recentChecks = await SearchHistory.find({ userId })
            .sort({ timestamp: -1 })
            .limit(5)
            .select('searchQuery result confidence timestamp');
        
        res.status(200).json({
            success: true,
            statistics: {
                totalVerified,
                fakeNewsCount,
                feedbackCount,
                recentChecks
            }
        });
    } catch (error) {
        console.error('Error fetching statistics');
        res.status(500).json({ 
            success: false,
            message: 'Error fetching statistics: ' + error.message
        });
    }
};