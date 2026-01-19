/**
 * ML Ensemble Interface
 * 
 * This module provides an interface to the Python ensemble model
 * for fake news detection.
 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { preprocess } = require('./preprocess');

// Path to the Python ensemble prediction script
const ENSEMBLE_SCRIPT_PATH = path.join(__dirname, 'model', 'ensemble_predict.py');

/**
 * Extract the real URL from a Google redirect URL
 * @param {string} url - Input URL that might be a Google redirect
 * @returns {string} The extracted real URL or the original if not a redirect
 */
function extractRealUrl(url) {
    try {
        if (url.includes('google.com/url')) {
            const urlObj = new URL(url);
            return urlObj.searchParams.get('q') || url;
        }
        return url;
    } catch (error) {
        console.error('Error extracting URL:', error);
        return url;
    }
}

/**
 * Initialize the ensemble model
 * Check if necessary files exist
 * @returns {Promise<boolean>} Whether initialization was successful
 */
async function initialize() {
    try {
        // Check if Python script exists
        if (!fs.existsSync(ENSEMBLE_SCRIPT_PATH)) {
            console.error('Ensemble prediction script not found');
            return false;
        }
        
        // Check if model directory exists
        const modelDir = path.join(__dirname, 'model');
        if (!fs.existsSync(modelDir)) {
            console.error('Model directory not found');
            return false;
        }
        
        // Check for model files
        const modelFiles = fs.readdirSync(modelDir)
            .filter(file => file.endsWith('_model.pkl') || file === 'model.pkl');
        
        if (modelFiles.length === 0) {
            console.log('No model files found - system needs initial training');
            return false;
        }
        
        // Test the model with a simple input
        try {
            const result = await detect('This is a test message');
            console.log('Ensemble model initialized successfully');
            return true;
        } catch (error) {
            console.error('Error testing ensemble model:', error);
            return false;
        }
    } catch (error) {
        console.error('Error initializing ensemble model:', error);
        return false;
    }
}

/**
 * Calculate similarity between two text strings using Jaccard similarity
 * @param {string} text1 - First text string
 * @param {string} text2 - Second text string
 * @returns {number} Similarity score between 0 and 1
 */
function calculateSimilarity(text1, text2) {
    try {
        // Simple Jaccard similarity for basic implementation
        const words1 = new Set(text1.toLowerCase().split(/\W+/).filter(w => w.length > 3));
        const words2 = new Set(text2.toLowerCase().split(/\W+/).filter(w => w.length > 3));
        
        // Calculate intersection and union sizes
        const intersection = [...words1].filter(word => words2.has(word));
        const union = new Set([...words1, ...words2]);
        
        return intersection.length / union.size;
    } catch (error) {
        console.error('Error calculating similarity:', error);
        return 0;
    }
}

/**
 * Check if content exists in our JSON dataset files
 * @param {string} text - News content to check
 * @returns {Promise<Object>} Match information
 */
async function checkContentInJsonFiles(text) {
    try {
        const fs = require('fs');
        const path = require('path');
        const dataDir = path.join(__dirname, '..', 'data', 'active_learning');
        
        if (!fs.existsSync(dataDir)) {
            return { found: false };
        }
        
        // Clean the text for comparison - using a local function instead of depending on preprocess
        const cleanText = (text) => {
            if (typeof text !== 'string') return '';
            return text.toLowerCase()
                .replace(/https?:\/\/\S+/g, '')
                .replace(/<.*?>/g, '')
                .replace(/[^\w\s]/g, ' ')
                .replace(/\s+/g, ' ')
                .trim();
        };
        
        // Clean the input text
        const cleanedText = cleanText(text);
        
        // Get all JSON files in the directory
        const jsonFiles = fs.readdirSync(dataDir).filter(file => file.endsWith('.json'));
        
        for (const jsonFile of jsonFiles) {
            const filePath = path.join(dataDir, jsonFile);
            
            try {
                const fileContent = fs.readFileSync(filePath, 'utf8');
                const entries = JSON.parse(fileContent);
                
                // Determine if this is a fake or real news file
                const isFake = jsonFile.toLowerCase().includes('fake');
                
                // Check for content matches
                for (const entry of entries) {
                    if (entry.content) {
                        const entryContent = cleanText(entry.content);
                        
                        // Use the more robust similarity function instead of string comparison
                        const similarityScore = calculateSimilarity(cleanedText, entryContent);
                        const similarityThreshold = 0.6; // Adjust as needed
                        
                        if (similarityScore > similarityThreshold) {
                            // Found a match
                            return {
                                found: true,
                                isFake: isFake,
                                confidence: entry.verified ? 90 : 75, // Higher confidence for verified entries
                                entry: entry,
                                similarityScore: similarityScore
                            };
                        }
                    }
                }
            } catch (fileError) {
                console.error(`Error reading or parsing ${jsonFile}:`, fileError);
                // Continue to next file
            }
        }
        
        // No match found
        return { found: false };
        
    } catch (error) {
        console.error('Error checking JSON files:', error);
        return { found: false };
    }
}

/**
 * Add a new function to check content against database entries
 * @param {string} text - News text to analyze
 * @returns {Promise<Object>} Match information
 */
async function checkContentInDatabase(text) {
  try {
    const UserFeedback = require('../models/userFeedback');
    
    // Clean the input text for better matching
    const cleanedText = text.toLowerCase().replace(/\s+/g, ' ').trim();
    
    // Find all verified feedback with expert verdicts
    const verifiedFeedback = await UserFeedback.find({ 
      status: 'Verified',
      $or: [{ expertVerdict: { $exists: true } }, { consensusVerdict: { $exists: true } }]
    });
    
    // No verified items found
    if (!verifiedFeedback || verifiedFeedback.length === 0) {
      return { found: false };
    }
    
    // Check each item for similarity
    for (const feedback of verifiedFeedback) {
      const feedbackText = feedback.newsContent.toLowerCase().replace(/\s+/g, ' ').trim();
      
      // Check for exact match first
      if (feedbackText === cleanedText) {
        return {
          found: true,
          isFake: (feedback.expertVerdict || feedback.consensusVerdict) === 'Fake',
          confidence: 98,
          similarityScore: 1.0,
          feedbackId: feedback._id
        };
      }
      
      // Check if query text is a substring of feedback text (handles partial inputs)
      if (feedbackText.includes(cleanedText) && cleanedText.length > 20) {
        return {
          found: true,
          isFake: (feedback.expertVerdict || feedback.consensusVerdict) === 'Fake',
          confidence: 90,
          similarityScore: 0.8,
          feedbackId: feedback._id
        };
      }
      
      // Check if feedback text is a substring of query text (handles expanded inputs)
      if (cleanedText.includes(feedbackText) && feedbackText.length > 20) {
        return {
          found: true,
          isFake: (feedback.expertVerdict || feedback.consensusVerdict) === 'Fake',
          confidence: 85,
          similarityScore: 0.7,
          feedbackId: feedback._id
        };
      }
      
      // Calculate similarity for non-exact matches
      const similarity = calculateSimilarity(cleanedText, feedbackText);
      if (similarity > 0.6) {
        return {
          found: true,
          isFake: (feedback.expertVerdict || feedback.consensusVerdict) === 'Fake',
          confidence: Math.round(similarity * 95),
          similarityScore: similarity,
          feedbackId: feedback._id
        };
      }
    }
    
    return { found: false };
  } catch (error) {
    console.error('Error checking content in database:', error);
    return { found: false };
  }
}

/**
 * Run the ensemble model prediction
 * @param {string} text - News text to analyze
 * @returns {Promise<Object>} Prediction results
 */
async function runModelPrediction(text) {
  return new Promise((resolve, reject) => {
    try {
      // Check if input is a URL
      const isUrl = text.startsWith('http');
      
      // If it's a URL, extract the real URL if it's a Google redirect
      if (isUrl) {
        text = extractRealUrl(text);
      }
      
      // Clean text to remove special characters that might break the command
      const cleanedText = text.replace(/[\\$'"]/g, ' ');
      
      // Get Python path from environment variable or use default
      const pythonPath = process.env.PYTHON_PATH || 'python';
      
      console.log('Running model prediction on text:', cleanedText.substring(0, 100) + '...');
      
      // Create a Python process for the ensemble prediction
      const pythonProcess = spawn(pythonPath, [ENSEMBLE_SCRIPT_PATH, cleanedText]);
      
      let result = '';
      let errorOutput = '';
      
      // Collect data from Python script
      pythonProcess.stdout.on('data', (data) => {
        result += data.toString();
      });
      
      // Handle errors
      pythonProcess.stderr.on('data', (data) => {
        errorOutput += data.toString();
        console.log('Python stderr output:', data.toString());
        // Don't reject here, sometimes there are warnings that don't affect results
      });
      
      // Process completed
      pythonProcess.on('close', (code) => {
        if (code !== 0) {
          console.error('Python ensemble process error:', errorOutput);
          console.log('Python process failed, falling back to JavaScript implementation');
          fallbackDetect(text)
            .then(result => resolve(result))
            .catch(err => reject(err));
          return;
        }
        
        try {
          const prediction = JSON.parse(result);
          
          // Check for error in response
          if (prediction.error) {
            console.log('Error in Python response, falling back to JavaScript implementation');
            fallbackDetect(text)
              .then(result => resolve(result))
              .catch(err => reject(err));
            return;
          }
          
          // Check for potential "all fake" bias and adjust if necessary
          const probability = prediction.probability || 0.5;
          let adjustedProbability = probability;
          
          // Apply a bias correction - less aggressive than before
          if (probability > 0.85 && probability < 0.95) {
            console.log('Applying moderate bias correction to high fake probability');
            adjustedProbability = 0.75 + (probability - 0.85) * 0.5;
          }
          
          // Apply the adjustment
          prediction.probability = adjustedProbability;
          prediction.isFake = adjustedProbability >= 0.5;
          prediction.confidence = Math.round(Math.abs(adjustedProbability - 0.5) * 200);
          
          console.log('Final adjusted prediction:', {
            isFake: prediction.isFake,
            probability: prediction.probability,
            confidence: prediction.confidence,
            adjusted: probability !== adjustedProbability
          });
          
          resolve(prediction);
        } catch (e) {
          console.error('Error parsing Python output:', e, 'Raw output:', result);
          console.log('Failed to parse Python output, falling back to JavaScript implementation');
          fallbackDetect(text)
            .then(result => resolve(result))
            .catch(err => reject(err));
        }
      });
      
      // Handle process errors
      pythonProcess.on('error', (err) => {
        console.error('Failed to start Python process:', err);
        // Use fallback instead of rejecting
        console.log('Falling back to JavaScript implementation');
        fallbackDetect(text)
          .then(result => resolve(result))
          .catch(err => reject(err));
      });
    } catch (error) {
      console.error('Error in detect function:', error);
      // Use fallback instead of rejecting
      fallbackDetect(text)
        .then(result => resolve(result))
        .catch(err => reject(err));
    }
  });
}

/**
 * Enhanced detect function that runs checks on database and JSON files before using the model
 * @param {string} text - News text to analyze
 * @returns {Promise<Object>} Detection results
 */
async function detect(text) {
  try {
    // First check if this content is similar to anything in our dataset
    const jsonMatch = await checkContentInJsonFiles(text);
    const databaseMatch = await checkContentInDatabase(text);
    
    // If we have a match in either place, use that verdict with high confidence
    if (jsonMatch.found) {
      console.log('Found exact content match in JSON dataset');
      return {
        success: true,
        isFake: jsonMatch.isFake,
        confidence: jsonMatch.confidence,
        probability: jsonMatch.isFake ? 0.9 : 0.1,
        matched_dataset: true,
        similarity_score: jsonMatch.similarityScore || 1.0
      };
    }
    
    if (databaseMatch.found) {
      console.log('Found content match in database');
      return {
        success: true,
        isFake: databaseMatch.isFake,
        confidence: databaseMatch.confidence,
        probability: databaseMatch.isFake ? 0.9 : 0.1,
        matched_database: true,
        similarity_score: databaseMatch.similarityScore || 1.0
      };
    }
    
    // If no exact match, proceed with model prediction
    const modelPrediction = await runModelPrediction(text);
    return modelPrediction;
  } catch (error) {
    console.error('Error in detect function:', error);
    return fallbackDetect(text);
  }
}

/**
 * Improved fallback detection using JavaScript-based approach with weighted scoring
 * Used when Python model fails
 * @param {string} text - News text to analyze
 * @returns {Promise<Object>} Detection results
 */
async function fallbackDetect(text) {
    try {
        // Create a local cleanText function to avoid dependency issues
        const cleanText = (inputText) => {
            if (typeof inputText !== 'string') return "";
            return inputText.toLowerCase()
                .replace(/https?:\/\/\S+/g, '')
                .replace(/<.*?>/g, '')
                .replace(/[^\w\s]/g, ' ')
                .replace(/\s+/g, ' ')
                .trim();
        };
        
        // Clean the text using the local function
        const cleanedText = cleanText(text);
        
        // Enhanced pattern detection with comprehensive patterns
        const patterns = {
            // Sensationalist language common in fake news
            suspicious: [
                { pattern: /\bexclusive\b/i, weight: 0.03 },
                { pattern: /\bshocking\b/i, weight: 0.04 },
                { pattern: /\bsensational\b/i, weight: 0.035 },
                { pattern: /\bexposed\b/i, weight: 0.035 },
                { pattern: /\byou won't believe\b/i, weight: 0.05 },
                { pattern: /\bgovernment conspiracy\b/i, weight: 0.06 },
                { pattern: /\bcensored\b/i, weight: 0.04 },
                { pattern: /\bmindblowing\b/i, weight: 0.045 },
                { pattern: /\bastounding\b/i, weight: 0.035 },
                { pattern: /\buncovered\b/i, weight: 0.035 },
                { pattern: /\bhidden truth\b/i, weight: 0.055 },
                { pattern: /\bthey don't want you to know\b/i, weight: 0.065 },
                { pattern: /\bwhat they're hiding\b/i, weight: 0.05 },
                { pattern: /\billuminati\b/i, weight: 0.07 },
                { pattern: /\bdeep state\b/i, weight: 0.045 },
                { pattern: /\bcover-?up\b/i, weight: 0.05 },
                { pattern: /\bwake up\b/i, weight: 0.035 },
                { pattern: /\belite\b/i, weight: 0.03 },
                { pattern: /\bbreaking:?\b/i, weight: 0.025 },
                { pattern: /\bclick\s*(?:here|now)\b/i, weight: 0.04 },
                { pattern: /\bofficial sources say\b/i, weight: 0.03 },
                { pattern: /\bshare before\b/i, weight: 0.04 },
                { pattern: /\bviews deleted\b/i, weight: 0.045 },
                { pattern: /\bno\s+mainstream\s+media\b/i, weight: 0.04 },
                { pattern: /\bwhat the media won't tell\b/i, weight: 0.05 },
                { pattern: /\bcoronavirus hoax\b/i, weight: 0.065 },
                { pattern: /\bsecret cure\b/i, weight: 0.06 },
                { pattern: /\bfear mongering\b/i, weight: 0.035 },
                { pattern: /\bglobal cabal\b/i, weight: 0.055 },
                { pattern: /\bcontrolled opposition\b/i, weight: 0.04 },
                { pattern: /\bnew world order\b/i, weight: 0.05 },
                { pattern: /\bchemtrails\b/i, weight: 0.055 },
                { pattern: /\bhaarp\b/i, weight: 0.05 },
                { pattern: /\bmicrochipped\b/i, weight: 0.055 },
                { pattern: /\bflatearth\b/i, weight: 0.07 }
            ],
            
            // Language associated with credible news sources
            credible: [
                { pattern: /\baccording to\b/i, weight: 0.03 },
                { pattern: /\bresearchers\b/i, weight: 0.035 },
                { pattern: /\bstudy\b/i, weight: 0.03 },
                { pattern: /\bsurvey\b/i, weight: 0.025 },
                { pattern: /\bevidence\b/i, weight: 0.035 },
                { pattern: /\bdata shows\b/i, weight: 0.04 },
                { pattern: /\banalysis\b/i, weight: 0.035 },
                { pattern: /\bpeer-?reviewed\b/i, weight: 0.045 },
                { pattern: /\bjournal\b/i, weight: 0.03 },
                { pattern: /\bpublished\s+in\b/i, weight: 0.035 },
                { pattern: /\bsources\s+confirmed\b/i, weight: 0.03 },
                { pattern: /\bon\s+(?:the\s+)?record\b/i, weight: 0.035 },
                { pattern: /\boff\s+(?:the\s+)?record\b/i, weight: 0.025 },
                { pattern: /\bcorrection\b/i, weight: 0.04 }, // Corrections are a sign of accountability
                { pattern: /\bclarification\b/i, weight: 0.035 },
                { pattern: /\bupdated\b/i, weight: 0.02 },
                { pattern: /\bstatistics\b/i, weight: 0.03 },
                { pattern: /\bresearch\s+(?:shows|indicates|suggests)\b/i, weight: 0.04 },
                { pattern: /\bmeta-?analysis\b/i, weight: 0.045 },
                { pattern: /\breport\s+published\b/i, weight: 0.035 },
                { pattern: /\bexpert\s+(?:on|in)\b/i, weight: 0.025 },
                { pattern: /\bofficial\s+statement\b/i, weight: 0.03 },
                { pattern: /\backnowledged\b/i, weight: 0.025 },
                { pattern: /\breported\s+by\b/i, weight: 0.02 },
                { pattern: /\bon\s+background\b/i, weight: 0.02 },
                { pattern: /\breuters\b/i, weight: 0.04 },
                { pattern: /\bap\s+(?:press|report)\b/i, weight: 0.04 },
                { pattern: /\bafp\b/i, weight: 0.035 },
                { pattern: /\bfactcheck\b/i, weight: 0.045 }
            ],
            
            // Structural elements and linguistic patterns
            structural: [
                // Article structure indicators
                { pattern: /.+\.\s+.+\.\s+.+\./i, weight: 0.04, credible: true },  // Multiple sentences
                { pattern: /\b(who|what|when|where|why|how)\b/i, weight: 0.03, credible: true }, // 5W1H
                { pattern: /\d{1,2}[\/-]\d{1,2}[\/-]\d{2,4}/i, weight: 0.025, credible: true }, // Date formats
                { pattern: /\b(?:mr|ms|mrs|dr|prof)\.\s+[a-z]+\b/i, weight: 0.02, credible: true }, // Titles
                { pattern: /\.\.\./i, weight: 0.025, credible: false }, // Excessive ellipses
                { pattern: /\!\!\!/i, weight: 0.035, credible: false }, // Multiple exclamation marks
                { pattern: /\?\?\?/i, weight: 0.03, credible: false }, // Multiple question marks
                { pattern: /\b[A-Z\s]{10,}\b/i, weight: 0.035, credible: false }, // ALL CAPS sections
                { pattern: /\b[A-Z][a-z]+,\s+[A-Z]{2,}\b/i, weight: 0.025, credible: true }, // City, STATE format
                { pattern: /\(\d{4}\)/i, weight: 0.02, credible: true }, // Year in parentheses
                { pattern: /\b(?:january|february|march|april|may|june|july|august|september|october|november|december)\s+\d{1,2}(?:st|nd|rd|th)?\b/i, weight: 0.025, credible: true }, // Month day format
                { pattern: /\b(?:yesterday|today|tomorrow)\b/i, weight: 0.015, credible: true }, // Time references
                { pattern: /["""][^"""]{10,}["""]/i, weight: 0.03, credible: true }, // Proper quotations
                { pattern: /\b\d+(?:\.\d+)?\s*(?:percent|%)\b/i, weight: 0.02, credible: true }, // Percentage
                { pattern: /\$\d+(?:\.\d+)?(?:\s*(?:million|billion|trillion))?\b/i, weight: 0.02, credible: true } // Money amounts
            ],
            
            // Content inconsistency indicators
            inconsistency: [
                { pattern: /\bsource\s*:\s*facebook\b/i, weight: 0.045, credible: false },
                { pattern: /\bsource\s*:\s*twitter\b/i, weight: 0.035, credible: false },
                { pattern: /\bsource\s*:\s*whatsapp\b/i, weight: 0.05, credible: false },
                { pattern: /\bsource\s*:\s*telegram\b/i, weight: 0.045, credible: false },
                { pattern: /\bforwarded\s+(?:as|from)\b/i, weight: 0.04, credible: false },
                { pattern: /\bdon'?t\s+trust\s+(?:mainstream|traditional)\s+media\b/i, weight: 0.05, credible: false },
                { pattern: /\b(?:mainstream|lamestream)\s+media\s+won'?t\b/i, weight: 0.045, credible: false },
                { pattern: /\b100%\s+(?:confirmed|verified|proven)\b/i, weight: 0.04, credible: false },
                { pattern: /\bprove\s+me\s+wrong\b/i, weight: 0.03, credible: false },
                { pattern: /\b(?:they|the\s+government)\s+(?:is|are)\s+lying\b/i, weight: 0.045, credible: false },
                { pattern: /\bdo\s+your\s+(?:own\s+)?research\b/i, weight: 0.035, credible: false },
                { pattern: /\bwake\s+up\s+(?:people|sheeple)\b/i, weight: 0.05, credible: false },
                { pattern: /\bopen\s+your\s+eyes\b/i, weight: 0.035, credible: false },
                { pattern: /\bretweet\b/i, weight: 0.03, credible: false },
                { pattern: /\bshare\s+if\b/i, weight: 0.04, credible: false }
            ],
            
            // Topic-specific misinformation indicators
            topical: [
                // Health misinformation
                { pattern: /\bmiracle\s+(?:cure|treatment|remedy)\b/i, weight: 0.055, credible: false },
                { pattern: /\bnatural\s+(?:cure|remedy)\s+for\b/i, weight: 0.035, credible: false },
                { pattern: /\bdoctors\s+hate\s+(?:him|her|this)\b/i, weight: 0.06, credible: false },
                { pattern: /\bbig\s+pharma\b/i, weight: 0.035, credible: false },
                { pattern: /\balternative\s+(?:medicine|healing)\b/i, weight: 0.025, credible: false },
                { pattern: /\bvaccine\s+(?:injury|damage|danger|truth)\b/i, weight: 0.04, credible: false },
                
                // Political misinformation
                { pattern: /\brigged\s+(?:election|vote|system)\b/i, weight: 0.035, credible: false },
                { pattern: /\bstolen\s+election\b/i, weight: 0.04, credible: false },
                { pattern: /\bdeep\s+state\b/i, weight: 0.045, credible: false },
                { pattern: /\bfalse\s+flag\b/i, weight: 0.045, credible: false },
                
                // Science misinformation
                { pattern: /\bclimate\s+(?:hoax|scam)\b/i, weight: 0.05, credible: false },
                { pattern: /\bevolution\s+(?:hoax|lie)\b/i, weight: 0.055, credible: false },
                { pattern: /\bflat\s+earth\b/i, weight: 0.06, credible: false },
                
                // Technology misinformation
                { pattern: /\b5g\s+(?:danger|radiation|cause|conspiracy)\b/i, weight: 0.045, credible: false },
                { pattern: /\bmicrochip\s+(?:implant|vaccine)\b/i, weight: 0.055, credible: false },
                { pattern: /\bmind\s+control\s+(?:technology|device)\b/i, weight: 0.06, credible: false }
            ],
            
            // Attribution patterns
            attribution: [
                { pattern: /\bcited\s+sources\b/i, weight: 0.04, credible: true },
                { pattern: /\bunnamed\s+sources\b/i, weight: 0.02, credible: true }, // Could go either way
                { pattern: /\bsources\s+(?:close|familiar)\s+(?:to|with)\b/i, weight: 0.025, credible: true },
                { pattern: /\banonymous\s+(?:source|official|insider)\b/i, weight: 0.02, credible: true },
                { pattern: /\bleaked\s+(?:document|report|memo)\b/i, weight: 0.02, credible: true },
                { pattern: /\binternal\s+(?:document|report|memo)\b/i, weight: 0.025, credible: true },
                { pattern: /\bspokesperson\s+(?:said|confirmed|denied)\b/i, weight: 0.035, credible: true },
                { pattern: /\bpress\s+(?:release|statement|conference)\b/i, weight: 0.03, credible: true },
                { pattern: /\bofficial\s+(?:statement|announcement)\b/i, weight: 0.035, credible: true },
                { pattern: /\b(?:scientist|researcher|professor|expert)\s+(?:at|from)\s+(?:university|institute)\b/i, weight: 0.045, credible: true }
            ]
        };
        
        // Start with neutral probability
        let fakeProbability = 0.5;
        
        // Track matched patterns for detailed analysis
        const matchedPatterns = {
            suspicious: [],
            credible: [], 
            structural: [],
            inconsistency: [],
            topical: [],
            attribution: []
        };
        
        // Apply pattern weights
        patterns.suspicious.forEach(item => {
            if (item.pattern.test(cleanedText)) {
                fakeProbability += item.weight;
                matchedPatterns.suspicious.push({
                    pattern: String(item.pattern), 
                    weight: item.weight
                });
            }
        });
        
        patterns.credible.forEach(item => {
            if (item.pattern.test(cleanedText)) {
                fakeProbability -= item.weight;
                matchedPatterns.credible.push({
                    pattern: String(item.pattern), 
                    weight: item.weight
                });
            }
        });
        
        // Process structural patterns
        patterns.structural.forEach(item => {
            if (item.pattern.test(cleanedText)) {
                if (item.credible) {
                    fakeProbability -= item.weight;
                } else {
                    fakeProbability += item.weight;
                }
                matchedPatterns.structural.push({
                    pattern: String(item.pattern), 
                    weight: item.weight,
                    credible: item.credible
                });
            }
        });
        
        // Process inconsistency patterns
        patterns.inconsistency.forEach(item => {
            if (item.pattern.test(cleanedText)) {
                if (item.credible === false) {
                    fakeProbability += item.weight;
                }
                matchedPatterns.inconsistency.push({
                    pattern: String(item.pattern), 
                    weight: item.weight
                });
            }
        });
        
        // Process topical patterns
        patterns.topical.forEach(item => {
            if (item.pattern.test(cleanedText)) {
                if (item.credible === false) {
                    fakeProbability += item.weight;
                }
                matchedPatterns.topical.push({
                    pattern: String(item.pattern), 
                    weight: item.weight
                });
            }
        });
        
        // Process attribution patterns
        patterns.attribution.forEach(item => {
            if (item.pattern.test(cleanedText)) {
                if (item.credible) {
                    fakeProbability -= item.weight;
                }
                matchedPatterns.attribution.push({
                    pattern: String(item.pattern), 
                    weight: item.weight,
                    credible: item.credible
                });
            }
        });
        // Content length considerations (short content is more suspicious)
        const wordCount = cleanedText.split(/\s+/).length;
        if (wordCount < 50) fakeProbability += 0.05;
        else if (wordCount > 200) fakeProbability -= 0.05;
        
        // Ensure probability is between 0 and 1
        fakeProbability = Math.max(0, Math.min(1, fakeProbability));
        
        // Return result with detailed information
        return {
            success: true,
            isFake: fakeProbability >= 0.5,
            confidence: Math.round(Math.abs(fakeProbability - 0.5) * 200),
            probability: fakeProbability,
            model_predictions: {
                "enhanced_js_fallback": fakeProbability >= 0.5
            },
            model_probabilities: {
                "enhanced_js_fallback": fakeProbability
            },
            analysis_details: {
                word_count: wordCount,
                base_factors: {
                    suspicious_patterns_found: matchedPatterns.suspicious.length,
                    credible_patterns_found: matchedPatterns.credible.length,
                    structural_patterns_found: matchedPatterns.structural.length,
                    inconsistency_patterns_found: matchedPatterns.inconsistency.length,
                    topical_patterns_found: matchedPatterns.topical.length,
                    attribution_patterns_found: matchedPatterns.attribution.length
                },
                matched_patterns: matchedPatterns
            }
        };
    } catch (error) {
        console.error('Error in enhanced fallback detection:', error);
        throw error;
    }
}

/**
 * Extract patterns from news
 * @param {string} text - News text to analyze
 * @returns {Promise<Object>} Extracted patterns
 */
async function extractPatterns(text) {
    try {
        const scriptPath = path.join(__dirname, 'model', 'extract_patterns.py');
        
        if (!fs.existsSync(scriptPath)) {
            throw new Error('Pattern extraction script not found');
        }
        
        return new Promise((resolve, reject) => {
            const data = {
                text: text,
                count: 5 // Number of patterns to extract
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
                    console.error(`Pattern extraction exited with code ${code}`, errorOutput);
                    reject(new Error('Pattern extraction failed'));
                    return;
                }
                
                try {
                    const patterns = JSON.parse(result);
                    resolve(patterns);
                } catch (e) {
                    reject(new Error(`Invalid result from pattern extraction script: ${result}`));
                }
            });
        });
    } catch (error) {
        console.error('Error extracting patterns:', error);
        return {
            fake_patterns: [],
            real_patterns: [],
            distinctive_fake_words: [],
            distinctive_real_words: []
        };
    }
}
 
/**
 * Force reload of models - used after retraining
 */
function reloadModels() {
    console.log('Reloading ensemble models...');
    // We don't need to do anything specific here since models are loaded on each prediction
    // But we could implement more specific reloading logic if needed in the future
    return true;
}
 
module.exports = {
    initialize,
    detect,
    fallbackDetect,
    extractPatterns,
    extractRealUrl,
    reloadModels,
    checkContentInJsonFiles,
    checkContentInDatabase,
    calculateSimilarity,
    runModelPrediction
};