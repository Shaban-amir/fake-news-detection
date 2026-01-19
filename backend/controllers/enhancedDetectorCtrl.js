// backend/controllers/enhancedDetectorCtrl.js
const { detect } = require('../ml/ensemble');
const { extractTextFromUrl } = require('../ml/preprocess');
const guardianApiService = require('../services/guardianApiService');
const googleNewsService = require('../services/googleNewsService');
const crossVerificationService = require('../services/crossVerificationService');
const SearchHistory = require('../models/searchHistory');
const User = require('../models/user');
const UserFeedback = require('../models/userFeedback');
const mongoose = require('mongoose');
const confidenceUtils = require('../utils/confidenceUtils');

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
 * Enhanced Fake News Detection using multiple services including cross-verification
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 */
exports.analyzeNewsEnhanced = async (req, res) => {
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
        
        // Extract text from URL if provided
        if (url && !textToAnalyze) {
            try {
                extractedUrl = url.includes('google.com/url') 
                    ? new URL(url).searchParams.get('q') || url
                    : url;
                
                try {
                    textToAnalyze = await extractTextFromUrl(extractedUrl);
                    
                    if (!textToAnalyze || textToAnalyze.length < 100) {
                        console.log(`Insufficient content extracted from URL: ${extractedUrl}`);
                        // Instead of returning error, create minimal content from URL for analysis
                        const hostname = new URL(extractedUrl).hostname;
                        const pathname = new URL(extractedUrl).pathname;
                        // Create a fallback content from URL parts
                        textToAnalyze = `Article from ${hostname}${pathname}`;
                        console.log(`Using URL components as fallback content: "${textToAnalyze}"`);
                    }
                } catch (extractionError) {
                    console.error(`Content extraction failed: ${extractionError.message}`);
                    // Create minimal content from URL for analysis
                    const hostname = new URL(extractedUrl).hostname;
                    // Check domain reputation as an alternative signal
                    const isDomainReputable = crossVerificationService.trustedDomains.some(domain => hostname.includes(domain));
                    textToAnalyze = `URL from ${hostname}`;
                    console.log(`Using domain name as fallback content: "${textToAnalyze}"`);
                }
            } catch (error) {
                return res.status(400).json({
                    success: false,
                    message: `Invalid URL: ${error.message}`
                });
            }
        }
        
        // Get user ID if authenticated
        const userId = req.user ? req.user.id : null;
        
        // Extract a title from the content (first sentence or first X characters)
        const title = extractTitle(textToAnalyze);
        
        console.log('Starting parallel verification processes...');
        
        // Run ALL analyses in parallel - we're making sure we use every available method
        const [
            ensembleResult,       // ML ensemble
            guardianResult,       // The Guardian API
            googleNewsResult,     // Google News verification
            crossVerifyResult     // Cross-verification service
        ] = await Promise.allSettled([
            detect(textToAnalyze),
            guardianApiService.verifyWithGuardianApi(title, textToAnalyze),
            googleNewsService.verifyNewsWithGoogle(textToAnalyze),
            crossVerificationService.verifyNewsContent(textToAnalyze, extractedUrl)
        ]);
        
        console.log('All verification processes completed');
        
        // Extract results and handle failures gracefully
        const ensemble = ensembleResult.status === 'fulfilled' ? ensembleResult.value : { probability: 0.5 };
        const guardian = guardianResult.status === 'fulfilled' ? guardianResult.value : { reliability: 0.5 };
        const google = googleNewsResult.status === 'fulfilled' ? googleNewsResult.value : { credibilityScore: 0.5 };
        const crossVerify = crossVerifyResult.status === 'fulfilled' ? 
            crossVerifyResult.value : { confidence: 0.5, verified: false };
        
        // Prioritize database matches over model predictions - this ensures consistency after admin reviews
        if (ensemble.matched_dataset || ensemble.matched_database) {
            console.log('Using exact match verdict from database/dataset');
            
            // Create comprehensive analysis result that includes all services
            const analysis = {
                ensemble: {
                    result: ensemble,
                    weight: 1.0,
                    contribution: ensemble.isFake ? 1.0 : 0.0,
                },
                guardian: {
                    result: guardian,
                    weight: 0.0,
                    contribution: 0.0
                },
                googleNews: {
                    result: google,
                    weight: 0.0,
                    contribution: 0.0
                },
                crossVerification: {
                    result: crossVerify,
                    weight: 0.0,
                    contribution: 0.0
                },
                webVerification: { 
                    result: { topSources: [] }
                },
                google: {
                    result: { topSources: [] }
                }
            };
            
            // For exact matches, use high confidence
            const confidence = Math.min(99, (ensemble.confidence || 95));
            
            return res.status(200).json({
                success: true,
                searchId: null, // Don't create new search history for exact matches
                analyzedText: textToAnalyze.substring(0, 1000),
                result: {
                    isFake: ensemble.isFake,
                    confidence: confidence,
                    exactMatch: true,
                    message: ensemble.isFake 
                        ? 'This content precisely matches previously verified fake news.'
                        : 'This content precisely matches previously verified real news.',
                    analysis: analysis,
                    sourceUrl: url ? {
                        original: url,
                        processed: extractedUrl,
                        hostname: extractedUrl ? new URL(extractedUrl).hostname : null
                    } : null
                }
            });
        }
        
        // Determine input type and adjust weights
        const isUrlInput = !!url;
        
        // Define weights for each verification method
        // URL inputs rely more on cross-verification, text inputs rely more on ML models
        const weights = {
            ensemble: isUrlInput ? 0.25 : 0.60,    // Machine learning models
            guardian: isUrlInput ? 0.10 : 0.15,    // The Guardian API
            googleNews: isUrlInput ? 0.15 : 0.15,  // Google News verification
            crossVerification: isUrlInput ? 0.50 : 0.10 // Cross-verification (higher weight for URLs)
        };
        
        // Calculate probability components (higher = more likely fake)
        const ensembleProbability = ensemble.probability || 0.5;
        const guardianProbability = 1 - (guardian.reliability || 0.5); // Invert reliability
        const googleProbability = 1 - (google.credibilityScore || 0.5); // Invert credibility
        const crossVerifyProbability = 1 - (crossVerify.confidence || 0.5); // Invert verification confidence
        
        console.log(`Probability components: ensemble=${ensembleProbability}, guardian=${guardianProbability}, google=${googleProbability}, crossVerify=${crossVerifyProbability}`);
        
        // Calculate weighted probability
        let finalProbability = 
            (ensembleProbability * weights.ensemble) +
            (guardianProbability * weights.guardian) +
            (googleProbability * weights.googleNews) +
            (crossVerifyProbability * weights.crossVerification);
        
        console.log(`Weighted probability calculation: ${finalProbability}`);
        
        // Adjust for special cases
        
        // 1. If URL is from a trusted domain, lower fake probability
        if (isUrlInput && extractedUrl) {
            try {
                const hostname = new URL(extractedUrl).hostname;
                if (crossVerificationService.trustedDomains.some(domain => hostname.includes(domain))) {
                    console.log(`URL is from trusted domain: ${hostname}, reducing fake probability`);
                    // Apply a stronger reduction for trusted domains to move further from the 0.5 threshold
                    finalProbability = Math.max(0.05, finalProbability - 0.30);
                }
            } catch (e) {
                // Invalid URL, ignore
            }
        }
        
        // 2. If cross-verification found strong matches and ensemble disagrees, adjust
        if (crossVerify.confidence > 0.8 && crossVerify.verified && 
            ensemble.probability > 0.7 && ensemble.isFake) {
            console.log('Cross-verification strongly indicates real but ensemble indicates fake, adjusting');
            finalProbability = 0.4; // Lean toward real with reasonable doubt
        }
        
        // 3. If multiple verification methods strongly agree, boost confidence
        const agreementCount = [
            ensemble.probability < 0.4, // Agrees it's real
            guardianProbability < 0.4,  // Agrees it's real
            googleProbability < 0.4,    // Agrees it's real
            crossVerifyProbability < 0.4 // Agrees it's real
        ].filter(Boolean).length;
        
        if (agreementCount >= 3) {
            console.log('Strong agreement among verification methods, adjusting confidence');
            finalProbability = Math.max(0.05, finalProbability - 0.1);
        }
        
        // Calculate results
        const isFake = finalProbability >= 0.5;
        
        // Calculate confidence (0-100) - how far from neutral 0.5
        // For better UX: enhance confidence scale to be more discriminative
        let confidence;
        // Apply a more aggressive scaling to move away from low confidence values
        // This stretches the confidence range to make results more decisive
        if (finalProbability >= 0.5) {
            // Fake prediction confidence scaling with enhanced curve
            const rawConfidence = finalProbability - 0.5;
            confidence = Math.round(Math.min(99, (Math.pow(rawConfidence * 2, 0.7) * 100)));
        } else {
            // Real prediction confidence scaling with enhanced curve
            const rawConfidence = 0.5 - finalProbability;
            confidence = Math.round(Math.min(99, (Math.pow(rawConfidence * 2, 0.7) * 100)));
        }
        
        // Apply a confidence floor for trusted domains
        if (isUrlInput && extractedUrl) {
            try {
                const hostname = new URL(extractedUrl).hostname;
                if (crossVerificationService.trustedDomains.some(domain => hostname.includes(domain))) {
                    // For trusted domains with real news, use a more varied confidence approach
                    if (!isFake) {
                        // Add some content-based variability to the confidence for trusted domains
                        const textLength = textToAnalyze.length;
                        const textComplexity = textToAnalyze.split(/[.!?]+/).length / (textToAnalyze.split(/\s+/).length / 20);
                        
                        // Base confidence is higher for trusted domains
                        const baseConfidence = Math.max(confidence, 65);
                        
                        // Apply modifiers based on content characteristics
                        const lengthModifier = Math.min(10, Math.max(-5, (textLength / 2000 - 1) * 10));
                        const complexityModifier = Math.min(10, Math.max(-5, (textComplexity - 1) * 5));
                        
                        // Calculate final confidence with more variation
                        console.log(`Adjusting confidence for trusted domain ${hostname}`);
                        confidence = Math.min(95, Math.max(65, baseConfidence + lengthModifier + complexityModifier));
                        console.log(`New confidence: ${confidence} (base: ${baseConfidence}, length mod: ${lengthModifier}, complexity mod: ${complexityModifier})`);
                    }
                }
            } catch (e) {
                // Invalid URL, ignore
            }
        }
        
        // Create comprehensive analysis result
        const analysis = {
            ensemble: {
                result: ensemble,
                weight: weights.ensemble,
                contribution: ensembleProbability * weights.ensemble
            },
            guardian: {
                result: guardian,
                weight: weights.guardian,
                contribution: guardianProbability * weights.guardian
            },
            googleNews: {
                result: google,
                weight: weights.googleNews,
                contribution: googleProbability * weights.googleNews
            },
            crossVerification: {
                result: crossVerify,
                weight: weights.crossVerification,
                contribution: crossVerifyProbability * weights.crossVerification
            },
            // Include these for backward compatibility with the frontend
            webVerification: { 
                result: {
                    topSources: crossVerify.matches || []
                }
            },
            google: {
                result: {
                    topSources: google.topSources || []
                }
            }
        };
        
        // Create search history entry
        let searchHistory = null;
        
        // Save to search history if user is authenticated
        if (userId) {
            try {
                // Get the user's name and email for storing with the history
                const user = await User.findById(userId).select('name email');
                
                searchHistory = new SearchHistory({
                    userId,
                    userName: user.name,
                    userEmail: user.email,
                    searchQuery: textToAnalyze.substring(0, 1000),
                    result: isFake ? 'Fake' : 'Real',
                    confidence,
                    timestamp: new Date(),
                    analysis,
                    sourceUrl: url ? { original: url, processed: extractedUrl } : null
                });
                
                await searchHistory.save();
                console.log(`Saved search history for user ${user.name}`);
                
                // Add to active learning pool for future model improvement
                addToActiveLearning(searchHistory);
            } catch (error) {
                console.error('Error saving search history:', error);
            }
        }
        
        // Return result to client
        res.status(200).json({
            success: true,
            searchId: searchHistory ? searchHistory._id : null,
            analyzedText: textToAnalyze.substring(0, 1000),
            result: {
                isFake,
                confidence,
                finalProbability,
                message: isFake 
                    ? 'Our verification system has identified this content as potentially misleading or false.'
                    : 'Our verification system found this content to be generally reliable.',
                analysis,
                sourceUrl: url ? {
                    original: url,
                    processed: extractedUrl,
                    hostname: extractedUrl ? new URL(extractedUrl).hostname : null
                } : null,
                crossVerified: crossVerify.verified,
                trustedMatches: crossVerify.matches || []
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
 * Extract a title from the content
 * @param {string} content - The full text content
 * @returns {string} Extracted title
 */
function extractTitle(content) {
    // Try to get the first sentence
    const sentenceMatch = content.match(/^([^.!?]+[.!?])/);
    if (sentenceMatch && sentenceMatch[1].length < 200) {
        return sentenceMatch[1].trim();
    }
    
    // If no clear sentence, take the first 100 characters
    return content.substring(0, 100).trim() + '...';
}

/**
 * Save user feedback on news analysis results
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 */
exports.saveFeedback = async (req, res) => {
    try {
        const { searchId, isAccurate, feedbackDetail, rating, userVerdict } = req.body;
        const userId = req.user ? req.user.id : null;
        
        // Find the search history entry
        const searchHistory = await SearchHistory.findById(searchId);
        if (!searchHistory) {
            return res.status(404).json({
                success: false,
                message: 'Search history not found'
            });
        }
        
        // Check if this search already has a UserFeedback entry
        let feedback = await UserFeedback.findOne({
            $or: [
                { 'metadata.sourceItemId': searchId },
                { newsContent: searchHistory.searchQuery }
            ]
        });
        
        if (feedback) {
            // Update existing feedback entry
            feedback.userId = userId;
            feedback.modelVerdict = searchHistory.result === 'Fake' ? 'Fake' : 'Real';
            feedback.userVerdict = userVerdict || (isAccurate ? searchHistory.result : (searchHistory.result === 'Fake' ? 'Real' : 'Fake'));
            feedback.confidence = searchHistory.confidence;
            feedback.explanation = feedbackDetail;
            feedback.status = 'Pending';  // Set to Pending to ensure admin review
            
            await feedback.save();
            console.log(`Updated existing feedback item ${feedback._id}`);
        } else {
            // Create a new feedback entry
            feedback = new UserFeedback({
                userId,
                newsContent: searchHistory.searchQuery,
                modelVerdict: searchHistory.result === 'Fake' ? 'Fake' : 'Real',
                userVerdict: userVerdict || (isAccurate ? searchHistory.result : (searchHistory.result === 'Fake' ? 'Real' : 'Fake')),
                confidence: searchHistory.confidence,
                explanation: feedbackDetail,
                status: 'Pending',  // Set to Pending by default to ensure admin review
                metadata: {
                    browser: req.headers['user-agent'],
                    platform: req.headers['sec-ch-ua-platform'],
                    timestamp: new Date(),
                    sourceItemId: searchId
                }
            });
            
            await feedback.save();
            console.log(`Created new feedback item ${feedback._id}`);
        }
        
        // Always flag for review if there's a disagreement between model and user
        const modelDisagrees = feedback.modelVerdict !== feedback.userVerdict && feedback.userVerdict !== 'Unsure';
        if (modelDisagrees) {
            console.log(`Feedback item ${feedback._id} flagged for review: model said ${feedback.modelVerdict}, user said ${feedback.userVerdict}`);
        }
        
        res.status(200).json({
            success: true,
            message: 'Feedback submitted successfully'
        });
    } catch (error) {
        console.error('Error saving feedback:', error);
        res.status(500).json({
            success: false,
            message: 'Error saving feedback'
        });
    }
};

/**
 * Analyze news content and detect if it's fake or real (basic method)
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 */
exports.analyzeNews = async (req, res) => {
    try {
        const { newsContent, url } = req.body;
        let textToAnalyze = newsContent;
        
        console.log('Analyzing news content:', textToAnalyze ? 
            (textToAnalyze.substring(0, 100) + '...') : 'None provided');
        console.log('URL provided:', url || 'None');
        
        // Check if content is provided
        if (!textToAnalyze && !url) {
            console.log('No content or URL provided');
            return res.status(400).json({ 
                success: false,
                message: 'News content or URL is required' 
            });
        }
        
        // If URL is provided but no content, extract text from the URL
        if (url && !textToAnalyze) {
            try {
                console.log('Extracting text from URL:', url);
                const extractedUrl = url.includes('google.com/url') 
                    ? new URL(url).searchParams.get('q') || url
                    : url;
                console.log('Processed URL:', extractedUrl);
                
                textToAnalyze = await extractTextFromUrl(extractedUrl);
                console.log('Extracted text length:', textToAnalyze ? textToAnalyze.length : 0);
                
                if (!textToAnalyze || textToAnalyze.length < 50) {
                    console.log('Insufficient content extracted from URL');
                    return res.status(400).json({
                        success: false,
                        message: 'Could not extract sufficient content from the provided URL'
                    });
                }
            } catch (error) {
                console.error('URL extraction failed:', error);
                return res.status(400).json({
                    success: false,
                    message: `Error extracting content from URL: ${error.message}`
                });
            }
        }
        
        console.log('Starting ML detection on text...');
        const result = await detect(textToAnalyze);
        console.log('Detection result:', JSON.stringify(result));
        
        // Get user ID if authenticated
        const userId = req.user ? req.user.id : null;
        console.log('User ID for this request:', userId);
        
        // Save to search history if user is authenticated
        if (userId) {
            try {
                console.log('Saving search history for user:', userId);
                const searchHistory = new SearchHistory({
                    userId,
                    searchQuery: textToAnalyze,
                    result: result.isFake ? 'Fake' : 'Real',
                    confidence: result.confidence,
                    timestamp: new Date()
                });
                
                await searchHistory.save();
                console.log('Search history saved, ID:', searchHistory._id);
                
                // Add to active learning pool for future model improvement
                console.log('Adding to active learning pool...');
                addToActiveLearning(searchHistory);
            } catch (error) {
                console.error('Error saving search history:', error);
                // Continue even if saving history fails
            }
        }
        
        // Return the result
        res.status(200).json({
            success: true,
            result: {
                isFake: result.isFake,
                confidence: result.confidence,
                message: result.isFake 
                    ? 'Our detection system has identified this content as potentially fake.'
                    : 'Our detection system found this content to be generally reliable.'
            }
        });
    } catch (error) {
        console.error('Error analyzing news:', error);
        console.error('Error stack:', error.stack);
        res.status(500).json({
            success: false,
            message: 'Error analyzing news: ' + error.message
        });
    }
};

// Re-export other controller methods from ensembleDetectorCtrl
const ensembleCtrl = require('./ensembleDetectorCtrl');
Object.assign(exports, ensembleCtrl);