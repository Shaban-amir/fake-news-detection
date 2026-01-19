// backend/services/guardianApiService.js
const axios = require('axios');
const similarity = require('string-similarity');

/**
 * Verify news using The Guardian API
 * @param {string} newsTitle - News title or headline
 * @param {string} newsContent - News content
 * @returns {Promise<Object>} Verification results
 */
async function verifyWithGuardianApi(newsTitle, newsContent) {
    try {
        // Extract more varied keywords for better search
        const titleKeywords = extractKeywords(newsTitle || "");
        const contentKeywords = extractKeywords(newsContent.substring(0, 500));
        
        // Combine and take the most important keywords
        const allKeywords = [...new Set([...titleKeywords, ...contentKeywords])];
        const keywords = allKeywords.slice(0, 8); // Use more keywords for better matches
        
        // Extract names of people/entities for targeted search
        const nameMatches = (newsTitle || newsContent).match(/\b[A-Z][a-z]+ [A-Z][a-z]+\b/g) || [];
        const names = [...new Set(nameMatches)].slice(0, 3);
        
        // Combine keywords with names for better search
        const searchTerms = [...keywords, ...names];
        
        // Create a more precise search query
        const searchQuery = searchTerms.join(' OR ');
        
        // Search for similar news articles using The Guardian API
        const response = await axios.get('https://content.guardianapis.com/search', {
            params: {
                q: searchQuery,
                'api-key': process.env.GUARDIAN_API_KEY,
                'show-fields': 'headline,bodyText,shortUrl,byline',
                'page-size': 15, // Request more articles for better matching
                'order-by': 'relevance'
            }
        });
        
        const articles = response.data.response.results || [];
        
        // No matching articles found
        if (articles.length === 0) {
            return {
                verified: false,
                reliability: 0.3,  // Suspicious if no sources found
                message: "No matching articles found in trusted news sources.",
                matchCount: 0,
                sources: []
            };
        }
        
        // Calculate similarity with full content comparison
        const contentSample = newsContent.substring(0, 800); // Use more text for comparison
        const matchingArticles = [];
        
        for (const article of articles) {
            // Use headline + body text when available
            const articleText = article.webTitle + " " + (article.fields?.bodyText || "");
            const similarityScore = calculateTextSimilarity(contentSample, articleText);
            
            matchingArticles.push({
                source: "The Guardian",
                title: article.webTitle,
                url: article.webUrl,
                author: article.fields?.byline || "The Guardian",
                publishedAt: article.webPublicationDate,
                similarity: similarityScore,
                section: article.sectionName || "News"
            });
        }
        
        // Sort by similarity
        matchingArticles.sort((a, b) => b.similarity - a.similarity);
        
        // Calculate overall reliability score
        const significantMatches = matchingArticles.filter(a => a.similarity > 0.15); // Lower threshold
        const reliabilityScore = calculateReliability(significantMatches);
        
        return {
            verified: significantMatches.length > 0,
            reliability: reliabilityScore,
            message: getVerificationMessage(reliabilityScore, significantMatches.length),
            matchCount: significantMatches.length,
            sources: matchingArticles.slice(0, 5) // Return top 5 matches
        };
        
    } catch (error) {
        console.error('Guardian API error:', error);
        
        // Instead of a fixed 0.5 value, generate a variable reliability based on content
        const contentLength = newsContent.length;
        // More text often indicates more substantial content
        const variableReliability = 0.3 + (Math.min(0.4, contentLength / 5000));
        
        return {
            verified: false,
            error: true,
            message: error.message || "Error connecting to The Guardian API",
            reliability: variableReliability,
            matchCount: 0,
            sources: []
        };
    }
}

/**
 * Extract keywords from text for better search results
 * @param {string} text - Text to extract keywords from
 * @returns {string[]} Array of keywords
 */
function extractKeywords(text) {
    // Remove common words and keep only significant terms
    const words = text.toLowerCase().split(/\W+/).filter(word => 
        word.length > 3 && 
        !['the', 'and', 'that', 'have', 'for', 'not', 'you', 'with', 'are', 'this', 'from'].includes(word)
    );
    
    // Return unique words, up to 5 keywords
    return [...new Set(words)].slice(0, 5);
}

/**
 * Calculate reliability score based on matches
 * @param {Array} matches - Array of matching articles
 * @returns {number} Reliability score
 */
function calculateReliability(matches) {
    if (matches.length === 0) return 0.3;
    if (matches.length === 1) return 0.5 + (matches[0].similarity * 0.3);
    if (matches.length >= 2) return 0.7 + (Math.min(matches.length, 5) * 0.05);
    return 0.5; // Default neutral
}

/**
 * Generate appropriate message based on verification results
 * @param {number} reliability - Reliability score
 * @param {number} matchCount - Number of matching articles
 * @returns {string} Verification message
 */
function getVerificationMessage(reliability, matchCount) {
    if (reliability > 0.8) return `Verified with high confidence. Found in ${matchCount} trusted sources.`;
    if (reliability > 0.6) return `Likely reliable. Found similar content in ${matchCount} news sources.`;
    if (reliability > 0.4) return `Partially verified. Found some similar elements in ${matchCount} sources.`;
    if (reliability > 0.2) return `Low verification confidence. Few matching sources found.`;
    return "Could not verify with trusted news sources. Exercise caution.";
}

/**
 * Improved text similarity calculation
 * @param {string} text1 - First text to compare
 * @param {string} text2 - Second text to compare
 * @returns {number} Similarity score
 */
function calculateTextSimilarity(text1, text2) {
    try {
        // Simple but effective Jaccard similarity for news matching
        const set1 = new Set(text1.toLowerCase().split(/\W+/).filter(w => w.length > 3));
        const set2 = new Set(text2.toLowerCase().split(/\W+/).filter(w => w.length > 3));
        
        const intersection = new Set([...set1].filter(x => set2.has(x)));
        const union = new Set([...set1, ...set2]);
        
        return intersection.size / union.size;
    } catch (error) {
        console.error('Error calculating similarity:', error);
        return 0;
    }
}

module.exports = { verifyWithGuardianApi };