const fs = require('fs');
const path = require('path');
const axios = require('axios');
const { JSDOM } = require('jsdom');
const Readability = require('@mozilla/readability').Readability;

// Load vocabulary for tokenization (if needed)
let vocabulary = {};
try {
    const vocabPath = path.join(__dirname, 'model', 'vocabulary.json');
    if (fs.existsSync(vocabPath)) {
        vocabulary = JSON.parse(fs.readFileSync(vocabPath, 'utf8'));
    }
} catch (error) {
    console.error('Error loading vocabulary:', error);
}

// Basic text cleaning
function cleanText(text) {
    // Convert to lowercase
    let cleaned = text.toLowerCase();
    
    // Remove URLs
    cleaned = cleaned.replace(/https?:\/\/\S+/g, '');
    
    // Remove special characters and extra spaces
    cleaned = cleaned.replace(/[^\w\s]/g, ' ');
    cleaned = cleaned.replace(/\s+/g, ' ').trim();
    
    return cleaned;
}

// Tokenize text based on vocabulary
function tokenize(text, maxLength = 100) {
    const words = cleanText(text).split(' ');
    const tokens = [];
    
    for (let i = 0; i < Math.min(words.length, maxLength); i++) {
        const word = words[i];
        // Add token ID from vocabulary, or 0 for unknown words
        tokens.push(vocabulary[word] || 0);
    }
    
    // Pad with zeros if needed
    while (tokens.length < maxLength) {
        tokens.push(0);
    }
    
    return tokens;
}

// Text vectorization for TF embeddings
function textToEmbedding(text) {
    // This depends on your specific model architecture
    return tokenize(text);
}

// Enhanced text extraction from URLs with Readability integration
async function extractTextFromUrl(url) {
    try {
        // Extract actual URL if it's a Google redirect
        if (url.includes('google.com/url')) {
            const urlObj = new URL(url);
            url = urlObj.searchParams.get('q') || url;
            console.log(`Extracted URL from Google redirect: ${url}`);
        }
        
        console.log(`Fetching content from: ${url}`);
        
        // Use different user agents randomly to reduce chances of blocking
        const userAgents = [
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
            'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/14.1.1 Safari/605.1.15',
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:89.0) Gecko/20100101 Firefox/89.0',
            'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/92.0.4515.107 Safari/537.36'
        ];
        
        const userAgent = userAgents[Math.floor(Math.random() * userAgents.length)];
        
        // Set HTTP request options
        const options = {
            headers: {
                'User-Agent': userAgent,
                'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
                'Accept-Language': 'en-US,en;q=0.5',
                'Connection': 'keep-alive',
                'Upgrade-Insecure-Requests': '1',
                'Cache-Control': 'max-age=0'
            },
            timeout: 30000 // 30 second timeout
        };
        
        // Make the request
        const response = await axios.get(url, options);
        
        // Parse the HTML
        const dom = new JSDOM(response.data, { url });
        const document = dom.window.document;
        
        // Get the hostname to determine site-specific extractors
        const hostname = new URL(url).hostname;
        let content = '';
        
        // Get article title
        const titleElement = document.querySelector('title');
        const title = titleElement ? titleElement.textContent.trim() : '';
        
        // Try Mozilla's Readability (used by Firefox Reader View)
        try {
            const reader = new Readability(document);
            const article = reader.parse();
            
            if (article && article.textContent) {
                content = article.textContent;
                console.log('Successfully extracted content using Readability');
            }
        } catch (readabilityError) {
            console.error('Readability extraction failed:', readabilityError);
            // Continue to fallback methods
        }
        
        // If Readability failed, check if we should use site-specific extractors
        if (!content || content.length < 200) {
            // Check for specific news sites first
            if (hostname.includes('bbc.com') || hostname.includes('bbc.co.uk')) {
                content = extractBBCContent(document);
            } else if (hostname.includes('cnn.com')) {
                content = extractCNNContent(document);
            } else if (hostname.includes('nytimes.com')) {
                content = extractNYTimesContent(document);
            } else if (hostname.includes('theguardian.com')) {
                content = extractGuardianContent(document);
            } else if (hostname.includes('reuters.com')) {
                content = extractReutersContent(document);
            } else if (hostname.includes('washingtonpost.com')) {
                content = extractWaPoContent(document);
            }
        }
        
        // If still no content, use our custom extraction pipeline
        if (!content || content.length < 200) {
            console.log('Falling back to custom extraction methods');
            content = await extractWithFallbackMethods(document);
        }
        
        // Add title if available
        if (title && !content.startsWith(title)) {
            content = title + '. ' + content;
        }
        
        // Clean up the content
        content = content.replace(/\s+/g, ' ').trim();
        
        console.log(`Extracted ${content.length} characters of content`);
        
        if (content.length < 100) {
            console.log('Warning: Extracted content is very short. May not be sufficient for analysis.');
        }
        
        return content;
    } catch (error) {
        console.error('Error extracting text from URL:', error);
        throw new Error(`Could not extract text from URL: ${error.message}`);
    }
}

/**
 * Extract content using multiple fallback methods
 * @param {Document} document - JSDOM document
 * @returns {string} Extracted content
 */
async function extractWithFallbackMethods(document) {
    // Method 1: Try common article selectors
    const selectors = [
        'article', '.article', '.post', '.content', '.entry-content',
        '.article-body', '.article-content', '.post-content', '.entry',
        '.story-body', '.story-content', '.news-content', '.page-content',
        '.main-content', '.content-body', '.body-content', '.blog-content',
        '[itemprop="articleBody"]', '.container main', '#content', '#main'
    ];
    
    for (const selector of selectors) {
        const elements = document.querySelectorAll(selector);
        if (elements && elements.length > 0) {
            // Prioritize the largest content block
            let largestElement = elements[0];
            let maxLength = elements[0].textContent.length;
            
            for (let i = 1; i < elements.length; i++) {
                const length = elements[i].textContent.length;
                if (length > maxLength) {
                    maxLength = length;
                    largestElement = elements[i];
                }
            }
            
            const content = largestElement.textContent.trim();
            if (content.length > 200) {
                console.log(`Found content using selector: ${selector}`);
                return content;
            }
        }
    }
    
    // Method 2: Find the element with the most paragraphs
    const paragraphContainers = [];
    const allElements = document.querySelectorAll('body *');
    
    for (let i = 0; i < allElements.length; i++) {
        const element = allElements[i];
        const paragraphs = element.querySelectorAll('p');
        
        if (paragraphs.length >= 3) {
            // Calculate the total text length in paragraphs
            let textLength = 0;
            paragraphs.forEach(p => {
                textLength += p.textContent.trim().length;
            });
            
            paragraphContainers.push({
                element: element,
                paragraphCount: paragraphs.length,
                textLength: textLength
            });
        }
    }
    
    // Sort containers by paragraph count and text length
    paragraphContainers.sort((a, b) => {
        if (b.paragraphCount === a.paragraphCount) {
            return b.textLength - a.textLength;
        }
        return b.paragraphCount - a.paragraphCount;
    });
    
    if (paragraphContainers.length > 0) {
        const bestContainer = paragraphContainers[0].element;
        const paragraphs = bestContainer.querySelectorAll('p');
        
        // Filter out very short paragraphs (likely not main content)
        const substantialParagraphs = Array.from(paragraphs).filter(p => 
            p.textContent.trim().length > 40
        );
        
        if (substantialParagraphs.length > 0) {
            const content = substantialParagraphs.map(p => p.textContent.trim()).join(' ');
            console.log(`Found content in main paragraph container with ${substantialParagraphs.length} paragraphs`);
            return content;
        }
    }
    
    // Method 3: Get all substantive paragraphs
    const allParagraphs = Array.from(document.querySelectorAll('p'));
    // Filter very short paragraphs
    const substantialParagraphs = allParagraphs.filter(p => p.textContent.trim().length > 40);
    
    if (substantialParagraphs.length > 0) {
        const content = substantialParagraphs.map(p => p.textContent.trim()).join(' ');
        console.log(`Found content using all substantive paragraphs (${substantialParagraphs.length} paragraphs)`);
        return content;
    }
    
    // Method 4: Get meta descriptions as fallback
    const metaDesc = document.querySelector('meta[name="description"]');
    const ogDesc = document.querySelector('meta[property="og:description"]');
    
    let metaContent = '';
    if (metaDesc && metaDesc.getAttribute('content')) {
        metaContent += metaDesc.getAttribute('content') + ' ';
    }
    if (ogDesc && ogDesc.getAttribute('content')) {
        metaContent += ogDesc.getAttribute('content');
    }
    
    if (metaContent.length > 50) {
        console.log('Using meta descriptions as fallback content');
        return metaContent;
    }
    
    // Method 5: Last resort - get text from body (limited to prevent huge returns)
    console.log('Using body text as last resort fallback');
    const bodyText = document.body.textContent.trim().replace(/\s+/g, ' ');
    return bodyText.substring(0, 5000); // Take first 5000 chars as a last resort
}

// Site-specific extractors (keeping these for special cases)
function extractBBCContent(document) {
    console.log('Using BBC specific extractor');
    
    // Title
    const heading = document.querySelector('h1');
    let articleTitle = heading ? heading.textContent.trim() : '';
    
    // Article timestamp for context
    const timestamp = document.querySelector('time');
    const timeStr = timestamp ? timestamp.textContent.trim() : '';
    
    // Get main content
    let mainContent = '';
    
    // BBC specific selectors
    const bbcSelectors = [
        // Modern BBC article formats
        '[data-component="text-block"]',
        '.ssrcss-11r1m41-RichTextComponentWrapper',
        '.article__body-content',
        // Legacy BBC formats
        '.story-body__inner',
        '.story__inner'
    ];
    
    for (const selector of bbcSelectors) {
        const elements = document.querySelectorAll(selector);
        if (elements && elements.length > 0) {
            const selectedText = Array.from(elements)
                .map(el => el.textContent.trim())
                .join(' ');
            
            if (selectedText.length > 200) {
                mainContent = selectedText;
                console.log(`Found BBC content using selector: ${selector}`);
                break;
            }
        }
    }
    
    // If still no content, try paragraphs
    if (!mainContent) {
        const paragraphs = Array.from(document.querySelectorAll('p'));
        mainContent = paragraphs.map(p => p.textContent.trim()).join(' ');
    }
    
    // Combine with title and time for context
    let fullContent = '';
    if (articleTitle) fullContent += articleTitle + '. ';
    if (timeStr) fullContent += 'Published: ' + timeStr + '. ';
    fullContent += mainContent;
    
    return fullContent;
}

function extractCNNContent(document) {
    console.log('Using CNN specific extractor');
    
    // CNN selectors for articles
    const cnnSelectors = [
        '.Article__content',
        '.article__content',
        '.l-container', 
        '.zn-body__paragraph'
    ];
    
    let content = '';
    
    for (const selector of cnnSelectors) {
        const elements = document.querySelectorAll(selector);
        if (elements && elements.length > 0) {
            const selectedText = Array.from(elements)
                .map(el => el.textContent.trim())
                .join(' ');
            
            if (selectedText.length > 200) {
                content = selectedText;
                break;
            }
        }
    }
    
    // If no content found with selectors, try paragraphs
    if (!content) {
        const paragraphs = Array.from(document.querySelectorAll('p'));
        content = paragraphs.map(p => p.textContent.trim()).join(' ');
    }
    
    return content;
}

function extractNYTimesContent(document) {
    console.log('Using New York Times specific extractor');
    
    // NYT selectors
    const nytSelectors = [
        '.StoryBodyCompanionColumn',
        '.css-53u6y8',
        '.g-body',
        '.story-body'
    ];
    
    let content = '';
    
    for (const selector of nytSelectors) {
        const elements = document.querySelectorAll(selector);
        if (elements && elements.length > 0) {
            const selectedText = Array.from(elements)
                .map(el => el.textContent.trim())
                .join(' ');
            
            if (selectedText.length > 200) {
                content = selectedText;
                break;
            }
        }
    }
    
    // If no content found with selectors, try paragraphs
    if (!content) {
        const paragraphs = Array.from(document.querySelectorAll('p[class*="paragraph"]'));
        if (paragraphs.length > 0) {
            content = paragraphs.map(p => p.textContent.trim()).join(' ');
        } else {
            // Fallback to all paragraphs
            const allParagraphs = Array.from(document.querySelectorAll('p'));
            content = allParagraphs.map(p => p.textContent.trim()).join(' ');
        }
    }
    
    return content;
}

function extractGuardianContent(document) {
    console.log('Using Guardian specific extractor');
    
    // Guardian selectors
    const guardianSelectors = [
        '.content__article-body',
        '.article-body-commercial-selector',
        '.js-article__body',
        '.content-body'
    ];
    
    let content = '';
    
    for (const selector of guardianSelectors) {
        const elements = document.querySelectorAll(selector);
        if (elements && elements.length > 0) {
            const selectedText = Array.from(elements)
                .map(el => el.textContent.trim())
                .join(' ');
                
            if (selectedText.length > 200) {
                content = selectedText;
                break;
            }
        }
    }
    
    // If no content found with selectors, try paragraphs
    if (!content) {
        const paragraphs = Array.from(document.querySelectorAll('p'));
        content = paragraphs.map(p => p.textContent.trim()).join(' ');
    }
    
    return content;
}

function extractReutersContent(document) {
    console.log('Using Reuters specific extractor');
    
    // Reuters selectors
    const reutersSelectors = [
        '.ArticleBody__content',
        '.article-body',
        '.StandardArticleBody_body',
        '.ArticleBody-body'
    ];
    
    let content = '';
    
    for (const selector of reutersSelectors) {
        const elements = document.querySelectorAll(selector);
        if (elements && elements.length > 0) {
            const selectedText = Array.from(elements)
                .map(el => el.textContent.trim())
                .join(' ');
                
            if (selectedText.length > 200) {
                content = selectedText;
                break;
            }
        }
    }
    
    // If no content found with selectors, try paragraphs
    if (!content) {
        const paragraphs = Array.from(document.querySelectorAll('p'));
        content = paragraphs.map(p => p.textContent.trim()).join(' ');
    }
    
    return content;
}

function extractWaPoContent(document) {
    console.log('Using Washington Post specific extractor');
    
    // WaPo selectors
    const wapoSelectors = [
        '.article-body',
        '.story-body',
        '.teaser-content',
        '.article__content'
    ];
    
    let content = '';
    
    for (const selector of wapoSelectors) {
        const elements = document.querySelectorAll(selector);
        if (elements && elements.length > 0) {
            const selectedText = Array.from(elements)
                .map(el => el.textContent.trim())
                .join(' ');
                
            if (selectedText.length > 200) {
                content = selectedText;
                break;
            }
        }
    }
    
    // If no content found with selectors, try paragraphs
    if (!content) {
        const paragraphs = Array.from(document.querySelectorAll('p'));
        content = paragraphs.map(p => p.textContent.trim()).join(' ');
    }
    
    return content;
}

// Main preprocessing function
function preprocessText(input) {
    // Check if input is a URL
    const isUrl = /^https?:\/\//.test(input);
    
    // Process based on input type
    if (isUrl) {
        // For URLs, we'd extract the text first
        // Note: This is async, so in the actual implementation,
        // you might need to handle this differently
        return textToEmbedding(input); // Simplified for now
    } else {
        // For direct text input
        return textToEmbedding(input);
    }
}

module.exports = {
    cleanText,
    tokenize,
    preprocessText,
    extractTextFromUrl,
    extractWithFallbackMethods
};