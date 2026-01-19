// backend/utils/confidenceUtils.js

/**
 * Advanced confidence calculation utilities for fake news detection
 */

// Calculate Bayesian confidence based on prediction and text features
function calculateBayesianConfidence(prediction, textFeatures) {
    // Start with your current probability
    let probability = prediction.probability;
    
    // Calculate text complexity metrics
    const wordCount = textFeatures.wordCount;
    const sentenceCount = textFeatures.sentenceCount;
    const uniqueWordRatio = textFeatures.uniqueWords / wordCount;
    
    // Prior probability adjustments based on text metrics
    let priorStrength = 0.2; // How much to weight the prior beliefs
    
    // Adjust confidence based on sample size (longer text = more confident)
    const lengthConfidence = Math.min(0.9, Math.log(wordCount + 1) / Math.log(1000));
    
    // Adjust for linguistic complexity
    const complexityConfidence = 0.5 + (uniqueWordRatio * 0.5);
    
    // Final Bayesian adjustment
    const adjustedProbability = (probability * (1 - priorStrength)) + 
                                (0.5 * priorStrength * lengthConfidence * complexityConfidence);
    
    // Calculate confidence score from adjusted probability
    const confidence = Math.round(Math.abs(adjustedProbability - 0.5) * 200);
    
    return {
        adjustedProbability,
        confidence,
        confidenceFactors: {
            textLength: lengthConfidence,
            complexity: complexityConfidence,
            priorWeight: priorStrength
        }
    };
}

// Analyze linguistic consistency across text
function analyzeTextConsistency(text) {
    // Break text into paragraphs
    const paragraphs = text.split(/\n\s*\n/);
    
    // Vectorize each paragraph (simplified)
    const paragraphVectors = paragraphs.map(p => {
        const words = p.toLowerCase().match(/\b\w+\b/g) || [];
        const vector = {};
        words.forEach(w => vector[w] = (vector[w] || 0) + 1);
        return vector;
    });
    
    // Calculate consistency between paragraphs
    let similaritySum = 0;
    let comparisons = 0;
    
    for (let i = 0; i < paragraphVectors.length; i++) {
        for (let j = i+1; j < paragraphVectors.length; j++) {
            similaritySum += calculateCosineSimilarity(paragraphVectors[i], paragraphVectors[j]);
            comparisons++;
        }
    }
    
    // Average similarity (0-1)
    const consistencyScore = comparisons > 0 ? similaritySum / comparisons : 0.5;
    
    // Higher consistency typically indicates higher quality text
    return consistencyScore;
}

// Calculate cosine similarity between two vectors
function calculateCosineSimilarity(vec1, vec2) {
    // Get all unique words
    const allWords = new Set([...Object.keys(vec1), ...Object.keys(vec2)]);
    
    // Calculate dot product
    let dotProduct = 0;
    let mag1 = 0;
    let mag2 = 0;
    
    allWords.forEach(word => {
        const v1 = vec1[word] || 0;
        const v2 = vec2[word] || 0;
        dotProduct += v1 * v2;
        mag1 += v1 * v1;
        mag2 += v2 * v2;
    });
    
    mag1 = Math.sqrt(mag1);
    mag2 = Math.sqrt(mag2);
    
    if (mag1 === 0 || mag2 === 0) return 0;
    
    return dotProduct / (mag1 * mag2);
}

// Local database of source reliability
const localSourceReliability = {
    // News domains with manually assigned reliability scores (0-1)
    'bbc.com': 0.95,
    'bbc.co.uk': 0.95,
    'reuters.com': 0.97,
    'apnews.com': 0.96,
    'ap.org': 0.96,
    'npr.org': 0.94,
    'nytimes.com': 0.93,
    'washingtonpost.com': 0.92,
    'wsj.com': 0.91,
    'economist.com': 0.94,
    'theguardian.com': 0.93,
    'ft.com': 0.92,
    'bloomberg.com': 0.91,
    'cnbc.com': 0.89,
    'cnn.com': 0.87,
    'foxnews.com': 0.75,
    'breitbart.com': 0.30,
    'infowars.com': 0.15,
    'theonion.com': 0.05, // Satirical site
    
    // Regional news sources
    'dawn.com': 0.90,
    'geo.tv': 0.85,
    'tribune.com.pk': 0.88,
    'thenews.com.pk': 0.86,
    'ary.tv': 0.83,
    'samaa.tv': 0.82,
    
    // Function to get reliability for any domain
    getReliability: function(domain) {
        // Check exact match
        if (this[domain]) return this[domain];
        
        // Check for parent domain (e.g., 'news.bbc.com' -> 'bbc.com')
        const domainParts = domain.split('.');
        for (let i = 0; i < domainParts.length - 1; i++) {
            const parentDomain = domainParts.slice(i).join('.');
            if (this[parentDomain]) return this[parentDomain];
        }
        
        // Default reliability for unknown domains
        return 0.5;
    }
};

// Calculate weighted ensemble confidence
function calculateWeightedEnsembleConfidence(modelResults) {
    // Get performance metrics for each model
    const modelMetrics = {
        'logistic_regression': { accuracy: 0.92, precision: 0.90, recall: 0.88 },
        'random_forest': { accuracy: 0.95, precision: 0.93, recall: 0.91 },
        'multinomial_nb': { accuracy: 0.87, precision: 0.85, recall: 0.89 },
        'gradient_boosting': { accuracy: 0.94, precision: 0.92, recall: 0.90 },
        'enhanced_js_fallback': { accuracy: 0.82, precision: 0.80, recall: 0.78 },
        'dataset_match': { accuracy: 0.98, precision: 0.97, recall: 0.98 }
    };
    
    // Calculate weighted scores
    let weightedProbabilitySum = 0;
    let weightSum = 0;
    
    if (!modelResults.model_probabilities || Object.keys(modelResults.model_probabilities).length === 0) {
        return { probability: modelResults.probability || 0.5, confidence: 50 };
    }
    
    Object.entries(modelResults.model_probabilities).forEach(([model, probability]) => {
        if (modelMetrics[model]) {
            // Weight by F1 score (harmonic mean of precision and recall)
            const precision = modelMetrics[model].precision;
            const recall = modelMetrics[model].recall;
            const f1 = 2 * (precision * recall) / (precision + recall);
            
            weightedProbabilitySum += probability * f1;
            weightSum += f1;
        } else {
            // Use default weight for unknown models
            weightedProbabilitySum += probability * 0.7;
            weightSum += 0.7;
        }
    });
    
    // Calculate final weighted probability
    const finalProbability = weightSum > 0 
        ? weightedProbabilitySum / weightSum 
        : modelResults.probability || 0.5;
    
    // Calculate confidence using logistic function to temper extreme values
    const logisticConfidence = 100 * (1 / (1 + Math.exp(-10 * (Math.abs(finalProbability - 0.5) - 0.3))));
    
    return {
        probability: finalProbability,
        confidence: Math.round(logisticConfidence)
    };
}

// Extract advanced features from text
function extractAdvancedFeatures(text) {
    // Normalized word count (0-1)
    const wordCount = (text.match(/\b\w+\b/g) || []).length;
    const normalizedLength = Math.min(1, wordCount / 1000);
    
    // Sentiment analysis (simplified)
    const positiveWords = ['good', 'excellent', 'amazing', 'best', 'great', 'positive', 'wonderful', 'fantastic', 'outstanding', 'superb', 'perfect', 'brilliant', 'exceptional'];
    const negativeWords = ['bad', 'terrible', 'worst', 'horrible', 'awful', 'negative', 'poor', 'disappointing', 'disastrous', 'catastrophic', 'appalling', 'dreadful', 'inferior'];
    
    const words = text.toLowerCase().match(/\b\w+\b/g) || [];
    const positiveCount = words.filter(w => positiveWords.includes(w)).length;
    const negativeCount = words.filter(w => negativeWords.includes(w)).length;
    
    // Sentiment score (-1 to 1)
    const sentimentScore = words.length > 0 ? (positiveCount - negativeCount) / words.length : 0;
    
    // Extreme sentiment often correlates with fake news
    const sentimentExtremity = Math.abs(sentimentScore);
    
    // Emotional language markers
    const emotionalPatterns = [
        /\b(?:shocking|incredible|unbelievable|mind-?blowing)\b/gi,
        /\b(?:outrage|scandal|horrific|terrifying)\b/gi,
        /\b(?:secret|conspiracy|cover-?up|exposed)\b/gi
    ];
    
    const emotionalMatchCount = emotionalPatterns.reduce((count, pattern) => {
        const matches = text.match(pattern) || [];
        return count + matches.length;
    }, 0);
    
    const emotionalRatio = wordCount > 0 ? emotionalMatchCount / wordCount : 0;
    
    return {
        wordCount,
        normalizedLength,
        sentenceCount: (text.match(/[.!?]+/g) || []).length,
        uniqueWords: new Set(words).size,
        sentimentScore,
        sentimentExtremity,
        emotionalRatio
    };
}

// Check for internal consistency in the text
function checkTextSelfConsistency(text) {
    // Check for internal contradictions
    const sentences = text.split(/[.!?]\s+/);
    
    // Simple claim extraction (subject-verb-object)
    const claims = sentences.map(sentence => {
        // Very simplified claim extraction
        const match = sentence.match(/\b([A-Z][a-z]+)\b.*?\b(is|was|are|were|has|have|had)\b.*?\b([a-z]+)/i);
        if (match) {
            return {
                subject: match[1].toLowerCase(),
                verb: match[2].toLowerCase(),
                object: match[3].toLowerCase(),
                original: sentence
            };
        }
        return null;
    }).filter(claim => claim !== null);
    
    // Look for contradictory claims
    let contradictions = 0;
    for (let i = 0; i < claims.length; i++) {
        for (let j = i+1; j < claims.length; j++) {
            if (claims[i].subject === claims[j].subject && 
                claims[i].verb === claims[j].verb && 
                claims[i].object !== claims[j].object) {
                contradictions++;
            }
        }
    }
    
    // Normalize by number of potential comparisons
    const consistencyScore = claims.length > 1 
        ? 1 - (contradictions / ((claims.length * (claims.length - 1)) / 2))
        : 0.5;
        
    return consistencyScore;
}

// Adjust confidence based on text features
function adjustConfidenceWithFeatures(baseConfidence, features) {
    // Start with base confidence
    let adjustedConfidence = baseConfidence;
    
    // Short content should have lower confidence
    if (features.normalizedLength < 0.2) {
        adjustedConfidence *= (0.5 + features.normalizedLength);
    }
    
    // High emotional content correlates with lower reliability
    if (features.emotionalRatio > 0.05) {
        adjustedConfidence *= (1 - features.emotionalRatio * 3);
    }
    
    // Extreme sentiment often indicates bias
    if (features.sentimentExtremity > 0.2) {
        adjustedConfidence *= (1 - features.sentimentExtremity * 0.5);
    }
    
    // Very low word count should reduce confidence
    if (features.wordCount < 50) {
        adjustedConfidence *= (0.5 + (features.wordCount / 100));
    }
    
    // Ensure confidence is between 0-100
    return Math.max(0, Math.min(100, Math.round(adjustedConfidence)));
}

// Match patterns from the dataset
function matchDatasetPatterns(text) {
    // Common patterns found in fake news from your dataset (extracted from files)
    const fakePatterns = [
        { pattern: /trump/i, weight: 0.03 },
        { pattern: /so obsessed/i, weight: 0.05 },
        { pattern: /drunk bragging/i, weight: 0.06 },
        { pattern: /just could/i, weight: 0.04 },
        { pattern: /sheriff david/i, weight: 0.05 },
        { pattern: /pope francis/i, weight: 0.02 },
        { pattern: /racist/i, weight: 0.04 },
        { pattern: /fresh off/i, weight: 0.05 },
        { pattern: /former cia/i, weight: 0.04 },
        { pattern: /brand-new/i, weight: 0.05 },
        { pattern: /papa john/i, weight: 0.05 },
        { pattern: /paul ryan/i, weight: 0.03 },
        { pattern: /bad news for/i, weight: 0.06 },
        { pattern: /lindsey/i, weight: 0.04 },
        { pattern: /heiress/i, weight: 0.05 },
        { pattern: /tone deaf/i, weight: 0.06 },
        { pattern: /internet brutally/i, weight: 0.07 },
    ];
    
    // Common patterns found in real news 
    const realPatterns = [
        { pattern: /according to/i, weight: 0.05 },
        { pattern: /officials said/i, weight: 0.06 },
        { pattern: /reported/i, weight: 0.05 },
        { pattern: /released a statement/i, weight: 0.06 },
        { pattern: /confirmed/i, weight: 0.05 },
        { pattern: /announced/i, weight: 0.04 },
        { pattern: /fact-check/i, weight: 0.07 },
        { pattern: /analysis shows/i, weight: 0.05 },
        { pattern: /research indicates/i, weight: 0.06 },
        { pattern: /study finds/i, weight: 0.06 },
        { pattern: /official data/i, weight: 0.05 },
        { pattern: /sources confirm/i, weight: 0.05 },
        { pattern: /experts say/i, weight: 0.04 },
        { pattern: /published in/i, weight: 0.05 },
        { pattern: /evidence suggests/i, weight: 0.05 }
    ];
    
    // Check text against patterns
    const matches = {
        fake: [],
        real: []
    };
    
    let fakeScore = 0;
    let realScore = 0;
    
    // Check fake patterns
    fakePatterns.forEach(item => {
        if (item.pattern.test(text)) {
            matches.fake.push(item.pattern.toString());
            fakeScore += item.weight;
        }
    });
    
    // Check real patterns
    realPatterns.forEach(item => {
        if (item.pattern.test(text)) {
            matches.real.push(item.pattern.toString());
            realScore += item.weight;
        }
    });
    
    // Normalize scores
    const totalScore = fakeScore + realScore;
    if (totalScore > 0) {
        fakeScore = fakeScore / totalScore;
        realScore = realScore / totalScore;
    }
    
    // Final score between -1 (real) and 1 (fake)
    const finalScore = fakeScore - realScore;
    
    return {
        score: finalScore,
        fakeScore: fakeScore,
        realScore: realScore,
        matches: matches
    };
}

// Calculate a comprehensive confidence score
function calculateComprehensiveConfidence(modelResults, text, isUrlInput, domain) {
    // Extract text features
    const textFeatures = extractAdvancedFeatures(text);
    
    // Add additional dataset-specific patterns
    const datasetPatterns = matchDatasetPatterns(text);
    
    // Only calculate these for longer texts (saves computation)
    let textConsistency = 0.5;
    let selfConsistency = 0.5;
    
    if (text.length > 100) {
        textConsistency = analyzeTextConsistency(text);
        selfConsistency = checkTextSelfConsistency(text);
    }
    
    // Get domain reputation if URL input
    let domainReputationScore = 0.5;
    if (isUrlInput && domain) {
        domainReputationScore = localSourceReliability.getReliability(domain);
    }
    
    // Bayesian confidence
    const bayesianResult = calculateBayesianConfidence({
        probability: modelResults.probability || 0.5
    }, textFeatures);
    
    // Ensemble confidence
    const ensembleResult = calculateWeightedEnsembleConfidence(modelResults);
    
    // Add pattern matching weight from dataset-specific patterns
    const patternConfidence = 100 * (0.5 + (datasetPatterns.score * 0.5));
    
    // Final confidence calculation with weights
    let adjustedConfidence = (
        bayesianResult.confidence * 0.35 + 
        ensembleResult.confidence * 0.25 +
        patternConfidence * 0.15 +
        (textConsistency * 100) * 0.15 + 
        (selfConsistency * 100) * 0.10
    );
    
    // For URL inputs, factor in domain reputation
    const isFake = modelResults.isFake || modelResults.probability >= 0.5;
    
    if (isUrlInput) {
        if (domainReputationScore > 0.7) {
            // Highly reputable domains get a confidence boost for real news
            if (!isFake) {
                adjustedConfidence = adjustedConfidence * 1.2;
            } else {
                // If claiming fake from reputable domain, reduce confidence
                adjustedConfidence = adjustedConfidence * 0.7;
            }
        } else if (domainReputationScore < 0.3) {
            // Known unreliable domains get a confidence boost for fake news
            if (isFake) {
                adjustedConfidence = adjustedConfidence * 1.2;
            } else {
                // If claiming real from unreliable domain, reduce confidence
                adjustedConfidence = adjustedConfidence * 0.7;
            }
        }
    }
    
    // Final adjustment with text features
    const finalConfidence = adjustConfidenceWithFeatures(adjustedConfidence, textFeatures);
    
    // Return comprehensive results
    return {
        finalProbability: ensembleResult.probability,
        confidence: finalConfidence,
        details: {
            bayesianConfidence: bayesianResult.confidence,
            ensembleConfidence: ensembleResult.confidence,
            patternConfidence: Math.round(patternConfidence),
            textConsistency: Math.round(textConsistency * 100),
            selfConsistency: Math.round(selfConsistency * 100),
            domainReputationScore: Math.round(domainReputationScore * 100),
            datasetPatterns: datasetPatterns.matches,
            textFeatures: {
                wordCount: textFeatures.wordCount,
                sentenceCount: textFeatures.sentenceCount,
                emotionalRatio: textFeatures.emotionalRatio,
                sentimentExtremity: textFeatures.sentimentExtremity
            }
        }
    };
}

// Export all functions
module.exports = {
    calculateBayesianConfidence,
    analyzeTextConsistency,
    calculateCosineSimilarity,
    localSourceReliability,
    calculateWeightedEnsembleConfidence,
    extractAdvancedFeatures,
    checkTextSelfConsistency,
    adjustConfidenceWithFeatures,
    calculateComprehensiveConfidence,
    matchDatasetPatterns
};