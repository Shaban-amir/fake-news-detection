/**
 * Google News Service
 * 
 * This service provides functionality to search Google News and analyze news credibility
 * by comparing with search results.
 */
const axios = require('axios');
const cheerio = require('cheerio');
const natural = require('natural');
const { v4: uuidv4 } = require('uuid');
const preprocess = require('../ml/preprocess');

// Initialize Natural language processing tools
const tokenizer = new natural.WordTokenizer();
const TfIdf = natural.TfIdf;
const tfidf = new TfIdf();

// Constants
const SEARCH_DELAY = 1000; // Delay between requests to avoid rate limiting (1 second)
const USER_AGENTS = [
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/14.1.1 Safari/605.1.15',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:89.0) Gecko/20100101 Firefox/89.0'
];

// Cache to store recent search results and avoid duplicating requests
const searchCache = new Map();

/**
 * Get a random user agent to avoid detection
 * @returns {string} Random user agent string
 */
function getRandomUserAgent() {
    const index = Math.floor(Math.random() * USER_AGENTS.length);
    return USER_AGENTS[index];
}

/**
 * Extract key phrases from text that can be used for searching
 * @param {string} text - The article text to extract phrases from
 * @param {number} count - Number of phrases to extract (default: 3)
 * @returns {string[]} Array of key phrases
 */
function extractKeyPhrases(text, count = 3) {
    try {
        // Preprocess the text
        const cleanText = preprocess.cleanText(text);
        
        // Tokenize and extract sentences
        const sentences = cleanText.split(/[.!?]+/).filter(s => s.trim().length > 10);
        
        // If there aren't enough sentences, return the whole text
        if (sentences.length < count) {
            return [cleanText];
        }
        
        // Use TF-IDF to identify important words
        tfidf.addDocument(cleanText);
        
        // Get important terms
        const terms = [];
        tfidf.listTerms(0).slice(0, 10).forEach(item => {
            terms.push(item.term);
        });
        
        // Find sentences with these terms
        const rankedSentences = sentences.map(sentence => {
            const sentenceTerms = tokenizer.tokenize(sentence.toLowerCase());
            const score = terms.reduce((acc, term) => {
                return acc + (sentenceTerms.includes(term.toLowerCase()) ? 1 : 0);
            }, 0);
            return { sentence, score };
        });
        
        // Sort by score and select top sentences
        rankedSentences.sort((a, b) => b.score - a.score);
        
        // Return top sentences
        return rankedSentences.slice(0, count).map(item => item.sentence.trim());
        
    } catch (error) {
        console.error('Error extracting key phrases:', error);
        // Return the first part of the text as a fallback
        return [text.substring(0, 200)];
    }
}

/**
 * Generate search queries from text for Google News
 * @param {string} text - The article text
 * @param {number} count - Number of queries to generate (default: 2)
 * @returns {string[]} Array of search queries
 */
function generateSearchQueries(text, count = 2) {
    // Check if the text is a question (starts with who, what, when, where, why, how)
    const isQuestion = /^(who|what|when|where|why|how)\s+/i.test(text.trim());
    
    // For direct questions, use more targeted query generation
    if (isQuestion) {
        // Extract key entities and create targeted queries
        const queries = [];
        
        // Directly use the question as first query
        queries.push(text.trim());
        
        // Extract country or position mentions for more targeted queries
        const countryMatch = text.match(/\b(pakistan|india|bangladesh|china|usa|uk|canada)\b/i);
        const positionMatch = text.match(/\b(prime minister|president|chancellor|king|queen|chief minister)\b/i);
        
        if (countryMatch && positionMatch) {
            // Create a targeted query combining the position and country
            const targetedQuery = `current ${positionMatch[0]} of ${countryMatch[0]}`;
            queries.push(targetedQuery);
        }
        
        // Add time context if query seems to be about current events
        if (/\b(now|current|latest|present|today)\b/i.test(text)) {
            const currentYear = new Date().getFullYear();
            if (countryMatch) {
                queries.push(`${countryMatch[0]} ${currentYear} ${positionMatch ? positionMatch[0] : ''}`);
            }
        }
        
        // Return the unique queries
        return [...new Set(queries)].slice(0, count);
    }
    
    // For non-questions, use the original query generation logic
    // Extract more precise queries by finding quoted statements and key sentences
    const quotes = text.match(/"([^"]+)"/g) || [];
    const sentences = text.split(/[.!?]+/).filter(s => s.trim().length > 30 && s.trim().length < 150);
    
    const queries = [];
    
    // Use quotes if available (they're often distinctive parts of news)
    if (quotes.length > 0) {
        queries.push(...quotes.slice(0, 2));
    }
    
    // Add important sentences 
    if (sentences.length > 0) {
        // Find sentences with names (often important)
        const namePatterns = /\b[A-Z][a-z]+ [A-Z][a-z]+\b/;
        const sentencesWithNames = sentences.filter(s => namePatterns.test(s));
        
        if (sentencesWithNames.length > 0) {
            queries.push(sentencesWithNames[0].trim());
        } else {
            // Otherwise use the first meaningful sentence
            queries.push(sentences[0].trim());
        }
    }
    
    // If we still need more queries, extract key phrases
    if (queries.length < count) {
        const keyPhrases = extractKeyPhrases(text, count * 2);
        queries.push(...keyPhrases.slice(0, count - queries.length));
    }
    
    // Ensure we have proper search queries
    return queries.slice(0, count).filter(q => q && q.length > 10);
}

/**
 * Search Google News for articles related to the given query
 * @param {string} query - The search query
 * @param {boolean} useProxy - Whether to use proxy (if available)
 * @returns {Promise<Array>} Search results
 */
async function searchGoogleNews(query, useProxy = false) {
    // Check cache first
    const cacheKey = query.trim().toLowerCase();
    if (searchCache.has(cacheKey)) {
        return searchCache.get(cacheKey);
    }
    
    // Generate a search URL for Google News
    const searchUrl = `https://www.google.com/search?q=${encodeURIComponent(query)}&tbm=nws`;
    
    try {
        // Random delay to avoid rate limiting
        await new Promise(resolve => setTimeout(resolve, Math.random() * SEARCH_DELAY));
        
        // Set up request headers with random user agent
        const headers = {
            'User-Agent': getRandomUserAgent(),
            'Accept': 'text/html,application/xhtml+xml,application/xml',
            'Accept-Language': 'en-US,en;q=0.9'
        };
        
        // Make the request
        const response = await axios.get(searchUrl, { headers });
        
        // Parse the HTML response
        const $ = cheerio.load(response.data);
        const results = [];
        
        // Extract news article results
        $('div.g').each((index, element) => {
            try {
                const titleEl = $(element).find('h3');
                const linkEl = $(element).find('a');
                const snippetEl = $(element).find('.BNeawe');
                const sourceEl = $(element).find('.UPmit');
                
                if (titleEl.length && linkEl.length) {
                    const title = titleEl.text().trim();
                    const link = linkEl.attr('href');
                    const cleanLink = link.startsWith('/url?q=') ? 
                        decodeURIComponent(link.substring(7, link.indexOf('&sa='))) : link;
                    
                    const snippet = snippetEl.length ? snippetEl.text().trim() : '';
                    const source = sourceEl.length ? sourceEl.text().trim() : '';
                    
                    // Extract date if available
                    let date = '';
                    const dateMatch = source.match(/\d+ (hours|days|hours|weeks|months) ago/);
                    if (dateMatch) {
                        date = dateMatch[0];
                    }
                    
                    results.push({
                        title,
                        link: cleanLink,
                        snippet,
                        source,
                        date
                    });
                }
            } catch (err) {
                console.error('Error parsing search result:', err);
            }
        });
        
        // Cache the results (keep cache for 1 hour)
        searchCache.set(cacheKey, results);
        setTimeout(() => searchCache.delete(cacheKey), 60 * 60 * 1000);
        
        return results;
        
    } catch (error) {
        console.error(`Error searching Google News for "${query}":`, error.message);
        return [];
    }
}

/**
 * Calculate similarity between two texts
 * @param {string} text1 - First text
 * @param {string} text2 - Second text
 * @returns {number} Similarity score (0-1)
 */
function calculateSimilarity(text1, text2) {
    try {
        // Preprocess and tokenize
        const tokens1 = tokenizer.tokenize(preprocess.cleanText(text1).toLowerCase());
        const tokens2 = tokenizer.tokenize(preprocess.cleanText(text2).toLowerCase());
        
        // Calculate Jaccard similarity
        const set1 = new Set(tokens1);
        const set2 = new Set(tokens2);
        
        const intersection = new Set([...set1].filter(x => set2.has(x)));
        const union = new Set([...set1, ...set2]);
        
        return intersection.size / union.size;
    } catch (error) {
        console.error('Error calculating similarity:', error);
        return 0;
    }
}

/**
 * Process question-type inputs to determine relevance to the results
 * @param {string} question - Original question text
 * @param {Array} results - Search results
 * @returns {Array} Filtered and sorted results
 */
function processQuestionResults(question, results) {
    if (!results || results.length === 0) return [];
    
    // Extract keywords from question
    const questionLower = question.toLowerCase();
    
    // Check if it's asking about a specific person or position
    const isAboutPerson = /who is/i.test(question);
    const countryMention = questionLower.match(/\b(pakistan|india|bangladesh|china|usa|uk|canada)\b/);
    const positionMention = questionLower.match(/\b(prime minister|president|chancellor|king|queen|chief minister)\b/);
    
    // Calculate relevance score for each result
    const scoredResults = results.map(result => {
        let relevanceScore = 0;
        const combinedText = (result.title + ' ' + result.snippet).toLowerCase();
        
        // Increase score if country is mentioned in result
        if (countryMention && combinedText.includes(countryMention[0])) {
            relevanceScore += 3;
        }
        
        // Increase score if position is mentioned
        if (positionMention && combinedText.includes(positionMention[0])) {
            relevanceScore += 2;
        }
        
        // Increase score if both country and position are in the same sentence
        if (countryMention && positionMention && 
            combinedText.includes(`${positionMention[0]}`) && 
            combinedText.includes(`${countryMention[0]}`)) {
            relevanceScore += 5;
        }
        
        // Add 1 point if content mentions current/latest/now
        if (/\b(current|latest|now|recently|new)\b/i.test(combinedText)) {
            relevanceScore += 1;
        }
        
        return {
            ...result,
            relevanceScore
        };
    });
    
    // Sort by relevance score (descending)
    return scoredResults.sort((a, b) => b.relevanceScore - a.relevanceScore);
}

/**
 * Verify news content using Google News
 * @param {string} newsContent - The news content to verify
 * @returns {Promise<Object>} Verification results
 */
async function verifyNewsWithGoogle(newsContent) {
    try {
        // Generate search queries from the news content
        const queries = generateSearchQueries(newsContent, 2);
        
        let allResults = [];
        
        // Search Google News for each query
        for (const query of queries) {
            const results = await searchGoogleNews(query);
            allResults = [...allResults, ...results];
        }
        
        // If no results found, return with dynamic scoring
        if (allResults.length === 0) {
            // Use a dynamic credibility score based on text features
            const words = newsContent.split(/\s+/).length;
            const sentences = newsContent.split(/[.!?]+/).length;
            
            // Calculate a variable credibility based on length and structure
            // Longer, more structured content tends to be more credible
            const variableScore = 0.3 + (Math.min(0.3, words / 500) * 0.5) + (Math.min(0.2, sentences / 30) * 0.5);
            
            return {
                found: false,
                credibilityScore: variableScore,
                message: "No related articles found in Google News. Cannot verify credibility.",
                searchQueries: queries
            };
        }
        
        // Remove duplicates by URL
        const uniqueResults = Array.from(
            new Map(allResults.map(item => [item.link, item])).values()
        );
        
        // Check if input is a question
        const isQuestion = /^(who|what|when|where|why|how)\s+/i.test(newsContent.trim());
        
        // If this is a question, process results differently
        let processedResults = uniqueResults;
        if (isQuestion) {
            processedResults = processQuestionResults(newsContent, uniqueResults);
        }
        
        // Calculate similarity with search results
        const similarities = processedResults.map(result => {
            const combinedResultText = `${result.title} ${result.snippet}`;
            return {
                ...result,
                similarity: calculateSimilarity(newsContent, combinedResultText),
                relevanceScore: result.relevanceScore || 0
            };
        });
        
        // For questions, prioritize relevance score over similarity
        if (isQuestion) {
            similarities.sort((a, b) => {
                if (b.relevanceScore === a.relevanceScore) {
                    return b.similarity - a.similarity;
                }
                return b.relevanceScore - a.relevanceScore;
            });
        } else {
            // Sort by similarity
            similarities.sort((a, b) => b.similarity - a.similarity);
        }
        
        // Calculate credibility score based on search results
        let credibilityScore = 0.5; // Default to neutral
        let matchCount = 0;
        
        // For regular news content
        if (!isQuestion) {
            // Count results with good similarity
            const significantSimilarities = similarities.filter(item => item.similarity > 0.15);
            matchCount = significantSimilarities.length;
            
            if (matchCount >= 3) {
                // Multiple sources corroborate, likely real news
                credibilityScore = 0.9;
            } else if (matchCount >= 1) {
                // Some sources corroborate, might be real
                credibilityScore = 0.7;
            } else if (similarities[0] && similarities[0].similarity > 0.3) {
                // One very similar source, somewhat credible
                credibilityScore = 0.6;
            } else if (processedResults.length > 5) {
                // Many results but low similarity, questionable
                credibilityScore = 0.4;
            } else if (processedResults.length === 0) {
                // No results, very suspicious
                credibilityScore = 0.2;
            }
        } else {
            // For questions, always return relatively high credibility if we find answers
            credibilityScore = processedResults.length > 0 ? 0.8 : 0.5;
            matchCount = Math.min(processedResults.length, 5);
        }
        
        // Generate message based on credibility score and query type
        let message = "";
        if (isQuestion) {
            if (processedResults.length > 0) {
                message = `Found ${matchCount} relevant source(s) that may answer your question.`;
            } else {
                message = "Could not find relevant information to answer your question.";
            }
        } else {
            if (credibilityScore >= 0.7) {
                message = `Found ${matchCount} credible source(s) that corroborate this information.`;
            } else if (credibilityScore >= 0.5) {
                message = "Limited corroboration found in news sources. Exercise caution.";
            } else {
                message = "Few or no credible sources found. Content may be unreliable or fabricated.";
            }
        }
        
        // Return verification results
        return {
            found: processedResults.length > 0,
            matchCount,
            credibilityScore,
            message,
            topSources: similarities.slice(0, 5),
            searchQueries: queries,
            totalResults: processedResults.length,
            isQuestion: isQuestion
        };
        
    } catch (error) {
        return {
            found: false,
            credibilityScore: 0.5,
            message: "Error encountered during verification process. Please try again.",
            error: error.message
        };
    }
}
/**
 * Save an article to the dataset for future training
 * @param {Object} article - Article data
 * @param {string} article.text - Article text
 * @param {boolean} article.isFake - Whether article is fake (true) or real (false)
 * @param {string} article.source - Source of the article
 * @returns {Promise<boolean>} Success status
 */
async function saveArticleToDataset(article) {
    try {
        // This would typically involve a database call or file write
        // For now, we'll just log the article being saved
        console.log('Saving article to dataset:', {
            isFake: article.isFake,
            textLength: article.text.length,
            source: article.source
        });
        
        // In a real implementation, you would:
        // 1. Save to a database or append to a CSV
        // 2. Potentially trigger model retraining if enough new data
        
        return true;
    } catch (error) {
        console.error('Error saving article to dataset:', error);
        return false;
    }
}

module.exports = {
    verifyNewsWithGoogle,
    saveArticleToDataset,
    searchGoogleNews,
    generateSearchQueries,
    extractKeyPhrases
};