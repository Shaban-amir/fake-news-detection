// backend/services/crossVerificationService.js
const axios = require('axios');
const cheerio = require('cheerio');
const natural = require('natural');
const { extractTextFromUrl } = require('../ml/preprocess');

// Initialize Natural Language tools
const tokenizer = new natural.WordTokenizer();
const TfIdf = natural.TfIdf;

// List of trusted domains to check content against
const trustedDomains = [
    // International news sources
    'bbc.com', 'bbc.co.uk', 'reuters.com', 'apnews.com', 'ap.org', 
    'npr.org', 'nytimes.com', 'washingtonpost.com', 'wsj.com',
    'economist.com', 'theguardian.com', 'ft.com', 'bloomberg.com',
    'aljazeera.com', 'france24.com', 'dw.com',
    
    // Regional news sources - add more based on your target audience
    'dawn.com', 'thenews.com.pk', 'tribune.com.pk', 'nation.com.pk',
    'geo.tv', 'samaa.tv', 'arynews.tv', 'dailytimes.com.pk',
    'thehindu.com', 'hindustantimes.com', 'ndtv.com', 'indiatoday.in',
    'thedailystar.net', 'prothomalo.com', 'bdnews24.com', 'dhakatribune.com'
];

// Calculate Jaccard similarity between two texts
function calculateJaccardSimilarity(text1, text2) {
    const tokens1 = tokenizer.tokenize(text1.toLowerCase());
    const tokens2 = tokenizer.tokenize(text2.toLowerCase());
    
    const set1 = new Set(tokens1);
    const set2 = new Set(tokens2);
    
    const intersection = new Set([...set1].filter(x => set2.has(x)));
    const union = new Set([...set1, ...set2]);
    
    return intersection.size / union.size;
}

// Calculate semantic similarity using TF-IDF
function calculateSemanticSimilarity(text1, text2) {
    const tfidf = new TfIdf();
    
    // Add documents
    tfidf.addDocument(text1);
    tfidf.addDocument(text2);
    
    // Get terms for document 1
    let terms1 = {};
    tfidf.listTerms(0).forEach(item => {
        terms1[item.term] = item.tfidf;
    });
    
    // Get terms for document 2
    let terms2 = {};
    tfidf.listTerms(1).forEach(item => {
        terms2[item.term] = item.tfidf;
    });
    
    // Calculate cosine similarity
    let dotProduct = 0;
    let magnitude1 = 0;
    let magnitude2 = 0;
    
    // Calculate dot product and magnitudes
    for (const term in terms1) {
        const val1 = terms1[term] || 0;
        const val2 = terms2[term] || 0;
        
        dotProduct += val1 * val2;
        magnitude1 += val1 * val1;
    }
    
    for (const term in terms2) {
        const val2 = terms2[term] || 0;
        magnitude2 += val2 * val2;
    }
    
    // Calculate cosine similarity
    const magnitude = Math.sqrt(magnitude1) * Math.sqrt(magnitude2);
    if (magnitude === 0) return 0;
    
    return dotProduct / magnitude;
}

// Generate search queries from text
function generateSearchQueries(text, count = 3) {
    // Extract key entities (names, organizations, locations)
    const namePattern = /\b[A-Z][a-z]+ [A-Z][a-z]+\b/g;
    const names = text.match(namePattern) || [];
    
    // Extract quoted statements
    const quotePattern = /"([^"]+)"/g;
    const quotes = [];
    let match;
    while (match = quotePattern.exec(text)) {
        quotes.push(match[1]);
    }
    
    // Extract first sentence
    const firstSentence = text.split(/[.!?]/, 1)[0].trim();
    
    // Generate queries
    const queries = [];
    
    // Use quotes if available
    if (quotes.length > 0) {
        queries.push(quotes[0]);
    }
    
    // Use names with sentence fragments
    if (names.length > 0) {
        const namePart = names[0];
        // Extract keywords around the name
        const nameIndex = text.indexOf(namePart);
        if (nameIndex >= 0) {
            const contextStart = Math.max(0, nameIndex - 40);
            const contextEnd = Math.min(text.length, nameIndex + namePart.length + 40);
            const context = text.substring(contextStart, contextEnd);
            queries.push(context);
        } else {
            queries.push(namePart);
        }
    }
    
    // Add first sentence or part of it
    if (firstSentence.length < 100) {
        queries.push(firstSentence);
    } else {
        queries.push(firstSentence.substring(0, 100) + '...');
    }
    
    // Return unique queries limited to requested count
    return [...new Set(queries)].slice(0, count);
}

// Perform cross-verification
async function verifyNewsContent(newsContent, originalUrl = null) {
    console.log('Starting cross-verification process...');
    
    try {
        // Generate search queries
        const searchQueries = generateSearchQueries(newsContent);
        console.log('Generated search queries:', searchQueries);
        
        // Generate search URLs
        const searchUrls = searchQueries.map(query => 
            `https://www.google.com/search?q=${encodeURIComponent(query)}`);
        
        // Fetch search results concurrently
        const searchResults = await Promise.all(
            searchUrls.map(url => fetchSearchResults(url))
        );
        
        // Flatten and remove duplicates
        let allLinks = [];
        searchResults.forEach(results => {
            if (results && results.length) {
                allLinks = [...allLinks, ...results];
            }
        });
        
        // Remove duplicates by URL
        const uniqueLinks = Array.from(
            new Map(allLinks.map(item => [item.url, item])).values()
        );
        
        console.log(`Found ${uniqueLinks.length} unique search results`);
        
        // Filter to keep only trusted domains
        const trustedLinks = uniqueLinks.filter(link => {
            try {
                const hostname = new URL(link.url).hostname;
                return trustedDomains.some(trustedDomain => 
                    hostname.includes(trustedDomain));
            } catch (e) {
                return false;
            }
        });
        
        console.log(`Found ${trustedLinks.length} results from trusted domains`);
        
        if (trustedLinks.length === 0) {
            // Calculate variable confidence based on content, URL, etc.
            let baseConfidence = 0.3;
            
            // If content is from a trusted domain, boost confidence
            if (originalUrl) {
                try {
                    const hostname = new URL(originalUrl).hostname;
                    if (trustedDomains.some(domain => hostname.includes(domain))) {
                        baseConfidence += 0.2;
                    }
                } catch (e) {
                    // Invalid URL, ignore
                }
            }
            
            // Content structure affects confidence (more sentences = more structure)
            const sentences = newsContent.split(/[.!?]+/).length;
            const sentenceBonus = Math.min(0.2, sentences / 50);
            
            // Length affects confidence (longer content = more detail)
            const lengthBonus = Math.min(0.2, newsContent.length / 5000);
            
            return {
                verified: false,
                confidence: baseConfidence + sentenceBonus + lengthBonus,
                message: "No trusted sources found to verify this content.",
                matches: []
            };
        }
        
        // Extract content from trusted links and compare
        const contentAnalysis = await Promise.all(
            trustedLinks.slice(0, 5).map(async link => {
                try {
                    const content = await extractTextFromUrl(link.url);
                    const jaccardSimilarity = calculateJaccardSimilarity(newsContent, content);
                    const semanticSimilarity = calculateSemanticSimilarity(newsContent, content);
                    
                    // Weighted average of both similarity measures
                    const overallSimilarity = (jaccardSimilarity * 0.4) + (semanticSimilarity * 0.6);
                    
                    return {
                        title: link.title,
                        url: link.url,
                        content: content.substring(0, 300) + '...',
                        jaccardSimilarity,
                        semanticSimilarity,
                        overallSimilarity
                    };
                } catch (error) {
                    console.error(`Error extracting content from ${link.url}:`, error);
                    return null;
                }
            })
        );
        
        // Filter out failed extractions and sort by similarity
        const validAnalysis = contentAnalysis.filter(item => item !== null)
            .sort((a, b) => b.overallSimilarity - a.overallSimilarity);
        
        console.log(`Successfully analyzed ${validAnalysis.length} trusted sources`);
        
        // Calculate verification confidence
        let verificationConfidence = 0.5; // Neutral by default
        const similarityThreshold = 0.4;
        const highSimilarityThreshold = 0.6;
        
        const highSimilarityMatches = validAnalysis.filter(item => 
            item.overallSimilarity >= highSimilarityThreshold);
        
        const mediumSimilarityMatches = validAnalysis.filter(item => 
            item.overallSimilarity >= similarityThreshold);
            
        if (highSimilarityMatches.length >= 2) {
            // Multiple high similarity matches - very high confidence
            verificationConfidence = 0.9;
        } else if (highSimilarityMatches.length === 1) {
            // One high similarity match - high confidence
            verificationConfidence = 0.8;
        } else if (mediumSimilarityMatches.length >= 2) {
            // Multiple medium similarity matches - good confidence
            verificationConfidence = 0.7;
        } else if (mediumSimilarityMatches.length === 1) {
            // One medium similarity match - moderate confidence
            verificationConfidence = 0.6;
        } else if (validAnalysis.length > 0) {
            // Some matches but lower similarity - slightly better than neutral
            verificationConfidence = 0.55;
        }
        
        // If checking a URL from a trusted domain, boost confidence
        if (originalUrl) {
            try {
                const hostname = new URL(originalUrl).hostname;
                if (trustedDomains.some(domain => hostname.includes(domain))) {
                    console.log('URL is from a trusted domain, boosting confidence');
                    verificationConfidence = Math.min(0.95, verificationConfidence + 0.15);
                }
            } catch (e) {
                // Invalid URL, ignore
            }
        }
        
        return {
            verified: verificationConfidence >= 0.6,
            confidence: verificationConfidence,
            message: getVerificationMessage(verificationConfidence, validAnalysis.length),
            matches: validAnalysis.map(item => ({
                title: item.title,
                url: item.url,
                similarity: item.overallSimilarity,
                excerpt: item.content
            }))
        };
    } catch (error) {
        console.error('Error in cross-verification:', error);
        return {
            verified: false,
            confidence: 0.5,
            message: "Could not complete verification due to an error.",
            matches: []
        };
    }
}

// Helper function to fetch search results
async function fetchSearchResults(searchUrl) {
    try {
        const response = await axios.get(searchUrl, {
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
            }
        });
        
        const $ = cheerio.load(response.data);
        const results = [];
        
        // Extract search results
        $('div.g').each((i, el) => {
            const titleEl = $(el).find('h3');
            const linkEl = $(el).find('a');
            
            if (titleEl.length && linkEl.length) {
                const title = titleEl.text();
                const url = linkEl.attr('href');
                
                // Clean Google redirect URLs
                const cleanUrl = url.startsWith('/url?q=') 
                    ? decodeURIComponent(url.substring(7, url.indexOf('&sa='))) 
                    : url;
                
                if (cleanUrl.startsWith('http')) {
                    results.push({
                        title,
                        url: cleanUrl
                    });
                }
            }
        });
        
        return results;
    } catch (error) {
        console.error('Error fetching search results:', error);
        return [];
    }
}

// Generate appropriate verification message
function getVerificationMessage(confidence, matchCount) {
    if (confidence >= 0.9) {
        return `Highly verified with ${matchCount} trusted sources showing very similar content.`;
    } else if (confidence >= 0.8) {
        return `Verified with high confidence from ${matchCount} trusted news sources.`;
    } else if (confidence >= 0.7) {
        return `Verified with good confidence from ${matchCount} trusted sources.`;
    } else if (confidence >= 0.6) {
        return `Partially verified with moderate confidence from ${matchCount} sources.`;
    } else if (confidence >= 0.5) {
        return `Limited verification. Found some similar content but confidence is low.`;
    } else {
        return `Unable to verify with trusted sources. This may be new, rare, or potentially unreliable content.`;
    }
}

module.exports = {
    verifyNewsContent,
    calculateJaccardSimilarity,
    generateSearchQueries,
    trustedDomains
};