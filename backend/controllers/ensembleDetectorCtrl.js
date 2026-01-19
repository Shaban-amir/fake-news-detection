/**
 * Ensemble Detector Controller
 * 
 * This controller handles fake news detection using multiple models and
 * integrates with Google News for verification.
 */
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');
const SearchHistory = require('../models/searchHistory');
const User = require('../models/user');
const googleNewsService = require('../services/googleNewsService');
const { detect, extractRealUrl } = require('../ml/ensemble');
const { extractTextFromUrl } = require('../ml/preprocess');
const mongoose = require('mongoose');

// Paths to Python scripts
const ENSEMBLE_SCRIPT_PATH = path.join(__dirname, '../ml/model/ensemble_predict.py');
const DATASET_SCRIPT_PATH = path.join(__dirname, '../ml/model/save_to_dataset.py');

// Initialize model status
let modelReady = false;

// Check if ensemble model is ready
async function checkModelStatus() {
    if (modelReady) return true;
    
    try {
        // Test the ensemble with a simple message
        const result = await detect("Test message");
        modelReady = true;
        console.log('Ensemble fake news detection model ready');
        return true;
    } catch (error) {
        console.error('Ensemble model not ready:', error);
        return false;
    }
}

// Add the search history to active learning pool after analysis
async function addToActiveLearning(searchHistory) {
  try {
    // Import datasetService here to avoid circular dependency
    const datasetService = require('../services/datasetService');
    await datasetService.addNewsToActiveLearning(searchHistory);
  } catch (error) {
    console.error('Error adding to active learning:', error);
  }
}

/**
 * Analyze news content using multiple methods
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 */
exports.analyzeNews = async (req, res) => {
    try {
        const { newsContent, url } = req.body;
        let textToAnalyze = newsContent;
        let extractedUrl = null;
        
        // Check if content or URL is provided
        if (!textToAnalyze && !url) {
            return res.status(400).json({ 
                success: false,
                message: 'News content or URL is required' 
            });
        }
        
        // If URL is provided, extract text from the URL
        if (url && !textToAnalyze) {
            try {
                // Extract the actual URL from Google redirect if needed
                extractedUrl = url.includes('google.com/url') 
                    ? new URL(url).searchParams.get('q') || url
                    : url;
                
                console.log(`Extracting text from URL: ${extractedUrl}`);
                textToAnalyze = await extractTextFromUrl(extractedUrl);
                
                if (!textToAnalyze || textToAnalyze.length < 100) {
                    return res.status(400).json({
                        success: false,
                        message: 'Failed to extract sufficient content from URL',
                        urlInfo: {
                            originalUrl: url,
                            processedUrl: extractedUrl
                        }
                    });
                }
            } catch (error) {
                console.error('Error extracting text from URL:', error);
                return res.status(400).json({
                    success: false,
                    message: `Failed to extract content from URL: ${error.message}`
                });
            }
        }
        
        // Get user ID if authenticated
        const userId = req.user ? req.user.id : null;
        
        // Ensure model is ready
        if (!await checkModelStatus()) {
            return res.status(503).json({
                success: false,
                message: 'Fake news detection model not ready. Please try again later.'
            });
        }
        
        // Start multiple analysis methods in parallel
        console.log('Starting ensemble analysis');
        const ensemblePromise = detect(textToAnalyze);
        
        console.log('Starting Google News verification');
        const googlePromise = googleNewsService.verifyNewsWithGoogle(textToAnalyze);
        
        // Wait for all analysis to complete
        const [ensembleResult, googleResult] = await Promise.all([
            ensemblePromise,
            googlePromise
        ]);
        
        console.log('Analysis complete. Ensemble result:', ensembleResult.isFake ? 'FAKE' : 'REAL');
        console.log('Google verification result credibility score:', googleResult.credibilityScore);
        
        // Check if URL is from a trusted domain
        let domainTrustScore = 0.5; // Neutral by default
        if (extractedUrl) {
            const hostname = new URL(extractedUrl).hostname;
            // List of trusted news domains
            const trustedDomains = [
                'bbc.com', 'bbc.co.uk', 'reuters.com', 'apnews.com', 'ap.org',
                'npr.org', 'nytimes.com', 'washingtonpost.com', 'wsj.com',
                'economist.com', 'theguardian.com', 'ft.com', 'bloomberg.com',
                'cnbc.com', 'time.com', 'cnn.com', 'pbs.org'
            ];
            
            // Check if domain is trusted
            if (trustedDomains.some(domain => hostname.includes(domain))) {
                domainTrustScore = 0.2; // Lower fake probability for trusted domains
                console.log(`Domain ${hostname} is trusted, adjusting trust score`);
            }
        }
        
        // Combine results using weighted approach
        const ensembleWeight = 0.5; // ML models weight
        const googleWeight = 0.3;   // Google verification supplements
        const domainWeight = 0.2;   // Domain reputation weight
        
        // Convert Google credibility score (high = real) to fake probability (high = fake)
        const googleFakeProbability = 1 - googleResult.credibilityScore;
        
        // Calculate final probability
        const combinedProbability = 
            (ensembleResult.probability * ensembleWeight) + 
            (googleFakeProbability * googleWeight) +
            (domainTrustScore * domainWeight);
        
        // Determine final result
        const isFake = combinedProbability >= 0.5;
        const confidence = Math.round(Math.abs(combinedProbability - 0.5) * 200); // Convert to 0-100 scale
        
        // Prepare detailed analysis
        const analysis = {
            ensemble: {
                isFake: ensembleResult.isFake,
                confidence: ensembleResult.confidence,
                modelResults: ensembleResult.model_predictions || {},
                modelProbabilities: ensembleResult.model_probabilities || {}
            },
            google: {
                credibilityScore: googleResult.credibilityScore,
                matchCount: googleResult.matchCount || 0,
                message: googleResult.message,
                found: googleResult.found,
                topSources: googleResult.topSources || []
            },
            domain: {
                isTrustedSource: domainTrustScore < 0.5,
                trustScore: 1 - domainTrustScore
            }
        };
        
        // Save this news for future training if we have good signals
        let shouldSaveToDataset = false;
        
        // Save to dataset if Google found clear matches (real news)
        // or if ensemble models strongly agree it's fake
        if (
            (googleResult.matchCount >= 3 && !isFake) || 
            (ensembleResult.confidence > 85 && isFake)
        ) {
            shouldSaveToDataset = true;
            
            // Save in background without waiting for completion
            saveNewsToDataset(textToAnalyze, isFake, analysis)
                .then(success => {
                    if (success) {
                        console.log('Saved news to dataset for future training');
                    }
                })
                .catch(err => {
                    console.error('Error saving to dataset:', err);
                });
        }
        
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
                    userId, // Keep userId for database queries
                    userName: user.name, // Add user name
                    userEmail: user.email, // Add user email
                    searchQuery: textToAnalyze.substring(0, 200), // Store first 200 chars
                    result: isFake ? 'Fake' : 'Real',
                    confidence: confidence,
                    timestamp: new Date(),
                    analysis: analysis, // Store full analysis
                    sourceUrl: url ? { original: url, processed: extractedUrl } : null // Store URL info if present
                });
                
                await searchHistory.save();
                console.log(`Search history saved for: ${user.name} with ID: ${searchHistory._id}`);
                
                // Add to active learning pool for future user feedback
                addToActiveLearning(searchHistory);
            } catch (dbError) {
                console.error('Error saving search history to MongoDB:', dbError);
                // Continue even if saving history fails
            }
        }
        
        // Return result to client
        res.status(200).json({
            success: true,
            searchId: searchHistory ? searchHistory._id : null,
            analyzedText: textToAnalyze ? textToAnalyze.substring(0, 1000) : null, // First 1000 chars for preview
            result: {
                isFake: isFake,
                confidence: confidence,
                message: isFake 
                    ? 'Our ensemble algorithm has identified potential misinformation in this content.'
                    : 'Our ensemble algorithm did not detect significant signs of misinformation.',
                savedToDataset: shouldSaveToDataset,
                analysis: analysis,
                // Include URL info if URL was processed
                sourceUrl: url ? {
                    original: url,
                    processed: extractedUrl,
                    hostname: extractedUrl ? new URL(extractedUrl).hostname : null,
                    contentLength: textToAnalyze ? textToAnalyze.length : 0
                } : null
            }
        });
    } catch (error) {
        console.error('Error analyzing news:', error);
        res.status(500).json({ 
            success: false,
            message: 'Error analyzing news content: ' + error.message
        });
    }
};

/**
 * Save news content to the dataset for future training
 * @param {string} text - The news content text
 * @param {boolean} isFake - Whether the news is classified as fake
 * @param {Object} analysis - Analysis results
 * @returns {Promise<boolean>} Success status
 */
async function saveNewsToDataset(text, isFake, analysis) {
    try {
        // Method 1: Use Python script to save to dataset (for training)
        const scriptPath = DATASET_SCRIPT_PATH;
        
        if (fs.existsSync(scriptPath)) {
            return new Promise((resolve, reject) => {
                const data = {
                    text: text,
                    isFake: isFake,
                    analysisSource: 'ensemble', 
                    timestamp: new Date().toISOString()
                };
                
                const pythonProcess = spawn('python3', [
                    scriptPath, 
                    JSON.stringify(data)
                ]);
                
                let result = '';
                let errorOutput = '';
                
                pythonProcess.stdout.on('data', (data) => {
                    result += data.toString();
                });
                
                pythonProcess.stderr.on('data', (data) => {
                    errorOutput += data.toString();
                });
                
                pythonProcess.on('close', (code) => {
                    if (code !== 0) {
                        console.error(`Python process exited with code ${code}`, errorOutput);
                        reject(new Error(`Python process exited with code ${code}`));
                        return;
                    }
                    
                    try {
                        const saveResult = JSON.parse(result);
                        resolve(saveResult.success);
                    } catch (e) {
                        reject(new Error(`Invalid result from Python script: ${result}`));
                    }
                });
            });
        } else {
            // Method 2: Use JavaScript service as fallback
            return await googleNewsService.saveArticleToDataset({
                text: text,
                isFake: isFake,
                source: 'ensemble_detector',
                analysisDetails: analysis
            });
        }
    } catch (error) {
        console.error('Error saving to dataset:', error);
        return false;
    }
}

/**
 * Save user feedback on detection accuracy
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 */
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
        
        // If feedback indicates the model was wrong, and we have the news content,
        // we can potentially use this to improve our model
        if (!isAccurate && searchEntry.searchQuery) {
            try {
                // The current result was wrong according to user
                const currentLabel = searchEntry.result === 'Fake' ? true : false;
                // The correct label should be the opposite
                const correctLabel = !currentLabel;
                
                // Save this feedback data for model improvement
                // This runs in the background, don't wait for it
                saveNewsToDataset(
                    searchEntry.searchQuery,
                    correctLabel,
                    { source: 'user_feedback', feedbackId: searchEntry._id }
                ).catch(err => {
                    console.error('Error saving feedback to dataset:', err);
                });
            } catch (datasetError) {
                console.error('Error processing feedback for dataset:', datasetError);
                // Continue even if this fails
            }
        }
        
        res.status(200).json({ 
            success: true,
            message: 'Feedback saved successfully' 
        });
    } catch (error) {
        console.error('Error saving feedback:', error);
        res.status(500).json({ 
            success: false,
            message: 'Error saving feedback: ' + error.message
        });
    }
};

/**
 * Get a specific check by ID
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 */
exports.getCheckById = async (req, res) => {
    try {
        const { id } = req.params;
        const userId = req.user ? req.user.id : null;
        
        if (!userId) {
            return res.status(401).json({ success: false, message: 'Unauthorized' });
        }
        
        // Validate that the id is a valid ObjectId
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ success: false, message: 'Invalid check ID format' });
        }
        
        // Find the check by ID
        const check = await SearchHistory.findOne({ 
            _id: id,
            userId: userId
        });
        
        if (!check) {
            return res.status(404).json({ success: false, message: 'Check not found' });
        }
        
        res.status(200).json({
            success: true,
            check
        });
    } catch (error) {
        console.error('Error fetching check:', error);
        res.status(500).json({ 
            success: false,
            message: 'Error fetching check: ' + error.message
        });
    }
};

/**
 * Get analysis statistics for the user with pagination
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 */
exports.getStatistics = async (req, res) => {
    try {
        const userId = req.user ? req.user.id : null;
        
        if (!userId) {
            return res.status(401).json({ success: false, message: 'Unauthorized' });
        }
        
        // Pagination parameters
        const page = parseInt(req.query.page) || 1;
        const limit = parseInt(req.query.limit) || 10;
        const skip = (page - 1) * limit;
        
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
        
        // Calculate total pages
        const totalChecks = await SearchHistory.countDocuments({ userId });
        const totalPages = Math.ceil(totalChecks / limit);
        
        // Get recent checks with pagination
        const recentChecks = await SearchHistory.find({ userId })
            .sort({ timestamp: -1 })
            .skip(skip)
            .limit(limit)
            .select('searchQuery result confidence timestamp analysis');
        
        // Get accuracy over time (aggregate by week)
        const weeklyStats = await SearchHistory.aggregate([
            { $match: { userId: new mongoose.Types.ObjectId(userId) } },
            {
                $project: {
                    weekStart: { 
                        $dateToString: { 
                            format: "%Y-%m-%d", 
                            date: {
                                $dateFromParts: {
                                    year: { $year: "$timestamp" },
                                    month: { $month: "$timestamp" },
                                    day: { $subtract: [{ $dayOfMonth: "$timestamp" }, { $mod: [{ $dayOfMonth: "$timestamp" }, 7] }] },
                                    hour: 0,
                                    minute: 0,
                                    second: 0
                                }
                            }
                        }
                    },
                    isFake: { $eq: ["$result", "Fake"] }
                }
            },
            {
                $group: {
                    _id: "$weekStart",
                    count: { $sum: 1 },
                    fakeCount: { $sum: { $cond: ["$isFake", 1, 0] } }
                }
            },
            { $sort: { _id: 1 } },
            {
                $project: {
                    week: "$_id",
                    count: 1,
                    fakeCount: 1,
                    fakePercentage: {
                        $multiply: [
                            { $divide: ["$fakeCount", "$count"] },
                            100
                        ]
                    }
                }
            }
        ]);
        
        res.status(200).json({
            success: true,
            statistics: {
                totalVerified,
                fakeNewsCount,
                feedbackCount,
                recentChecks,
                weeklyStats,
                currentPage: page,
                totalPages,
                limit
            }
        });
    } catch (error) {
        console.error('Error fetching statistics:', error);
        res.status(500).json({ 
            success: false,
            message: 'Error fetching statistics: ' + error.message
        });
    }
};

/**
 * Get common patterns in fake and real news
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 */
exports.getPatterns = async (req, res) => {
    try {
        const isAdmin = req.user && req.user.role === 'admin';
        
        // This endpoint can either return general patterns or user-specific patterns
        const userId = req.query.userOnly === 'true' ? req.user.id : null;
        
        // If requesting user-specific patterns, must be logged in
        if (req.query.userOnly === 'true' && !req.user) {
            return res.status(401).json({ success: false, message: 'Unauthorized' });
        }
        
        // We'll use the Python script to extract patterns
        const scriptPath = path.join(__dirname, '../ml/model/extract_patterns.py');
        
        if (!fs.existsSync(scriptPath)) {
            return res.status(500).json({
                success: false,
                message: 'Pattern extraction functionality is not available'
            });
        }
        
        // Prepare parameters for the script
        const options = {
            userId: userId,
            count: parseInt(req.query.count) || 10
        };
        
        return new Promise((resolve, reject) => {
            const pythonProcess = spawn('python3', [
                scriptPath, 
                JSON.stringify(options)
            ]);
            
            let result = '';
            let errorOutput = '';
            
            pythonProcess.stdout.on('data', (data) => {
                result += data.toString();
            });
            
            pythonProcess.stderr.on('data', (data) => {
                errorOutput += data.toString();
            });
            
            pythonProcess.on('close', (code) => {
                if (code !== 0) {
                    console.error(`Pattern extraction process exited with code ${code}`, errorOutput);
                    res.status(500).json({
                        success: false,
                        message: 'Error extracting patterns',
                        error: errorOutput
                    });
                    return;
                }
                
                try {
                    const patterns = JSON.parse(result);
                    res.status(200).json({
                        success: true,
                        patterns: patterns
                    });
                } catch (e) {
                    res.status(500).json({
                        success: false,
                        message: 'Error parsing pattern results',
                        error: e.message
                    });
                }
            });
        });
    } catch (error) {
        console.error('Error getting patterns:', error);
        res.status(500).json({ 
            success: false,
            message: 'Error getting patterns: ' + error.message
        });
    }
};