#!/usr/bin/env python3
"""
Fake News Detection - Pattern Extraction Script
This script extracts common patterns from fake and real news.
"""

import sys
import json
import os
import pandas as pd
import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer, CountVectorizer
import re
import nltk
from nltk.corpus import stopwords
from nltk.stem import WordNetLemmatizer
from typing import Dict, List, Any, Tuple, Optional

# Configure MongoDB connection if available
try:
    import pymongo
    from bson.objectid import ObjectId
    
    # Try to connect to MongoDB (will be set up if connection is successful)
    mongo_client = None
    mongo_db = None
    search_history_collection = None
    
    # Get MongoDB URI from environment
    mongo_uri = os.environ.get('MONGO_URI')
    
    if mongo_uri:
        mongo_client = pymongo.MongoClient(mongo_uri)
        mongo_db = mongo_client.get_default_database()
        search_history_collection = mongo_db.SearchHistory
        print("MongoDB connection established", file=sys.stderr)
except ImportError:
    # MongoDB not available, will use CSV files only
    print("Warning: pymongo not installed. Will use CSV files only.", file=sys.stderr)
    mongo_client = None
    pass

# Directory for datasets
DATA_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'data')

# Download NLTK resources if needed
try:
    nltk.data.find('corpora/stopwords')
    nltk.data.find('corpora/wordnet')
except LookupError:
    nltk.download('stopwords', quiet=True)
    nltk.download('wordnet', quiet=True)

# Initialize NLP components
stop_words = set(stopwords.words('english'))
lemmatizer = WordNetLemmatizer()

def preprocess_text(text: str) -> str:
    """
    Preprocess text for analysis
    
    Args:
        text: Input text
        
    Returns:
        Preprocessed text
    """
    if not isinstance(text, str):
        return ""
        
    # Convert to lowercase
    text = text.lower()
    
    # Remove URLs
    text = re.sub(r'https?://\S+|www\.\S+', '', text)
    
    # Remove HTML tags
    text = re.sub(r'<.*?>', '', text)
    
    # Remove punctuation and special characters
    text = re.sub(r'[^\w\s]', '', text)
    
    # Remove extra whitespace
    text = re.sub(r'\s+', ' ', text).strip()
    
    # Tokenize
    words = text.split()
    
    # Remove stopwords
    words = [word for word in words if word not in stop_words]
    
    # Lemmatize
    words = [lemmatizer.lemmatize(word) for word in words]
    
    # Join words back into text
    return ' '.join(words)

def load_csv_data() -> Tuple[List[str], List[int]]:
    """
    Load data from CSV files
    
    Returns:
        Tuple of (texts, labels)
    """
    texts = []
    labels = []
    
    # Try to find datasets
    for filename in os.listdir(DATA_DIR):
        if filename.endswith('.csv'):
            file_path = os.path.join(DATA_DIR, filename)
            
            try:
                df = pd.read_csv(file_path)
                
                # Check if this is a valid news dataset
                if 'text' in df.columns and ('label' in df.columns or 'fake' in df.columns.str.lower()):
                    # Determine label column
                    label_col = 'label' if 'label' in df.columns else next(col for col in df.columns if 'fake' in col.lower())
                    
                    # Extract texts and labels
                    file_texts = df['text'].astype(str).tolist()
                    
                    # Convert labels to integers (0 for real, 1 for fake)
                    file_labels = df[label_col].tolist()
                    file_labels = [1 if label == 1 or (isinstance(label, str) and label.lower() in ['fake', 'true', 'yes']) else 0 for label in file_labels]
                    
                    texts.extend(file_texts)
                    labels.extend(file_labels)
                    
                    print(f"Loaded {len(file_texts)} articles from {filename}", file=sys.stderr)
            except Exception as e:
                print(f"Error loading {filename}: {str(e)}", file=sys.stderr)
    
    return texts, labels

def load_mongodb_data(user_id: Optional[str] = None) -> Tuple[List[str], List[int]]:
    """
    Load data from MongoDB
    
    Args:
        user_id: Optional user ID to filter data
        
    Returns:
        Tuple of (texts, labels)
    """
    if not mongo_client or not search_history_collection:
        return [], []
    
    texts = []
    labels = []
    
    try:
        # Prepare query
        query = {}
        if user_id:
            query['userId'] = ObjectId(user_id)
        
        # Query database
        cursor = search_history_collection.find(query)
        
        for document in cursor:
            # Extract text and label
            if 'searchQuery' in document:
                text = document['searchQuery']
                # Convert label to integer (0 for real, 1 for fake)
                label = 1 if document.get('result') == 'Fake' else 0
                
                texts.append(text)
                labels.append(label)
        
        print(f"Loaded {len(texts)} articles from MongoDB", file=sys.stderr)
        
    except Exception as e:
        print(f"Error loading from MongoDB: {str(e)}", file=sys.stderr)
    
    return texts, labels

def calculate_similarity(text1, text2):
    """
    Calculate the similarity between two texts using various metrics
    
    Args:
        text1 (str): First text
        text2 (str): Second text
        
    Returns:
        float: Similarity score between 0 and 1
    """
    try:
        # Preprocess the texts
        t1 = preprocess_text(text1.lower())
        t2 = preprocess_text(text2.lower())
        
        # Check for direct inclusion (partial match)
        if len(t1) > 20 and len(t2) > 20:
            if t1 in t2:
                # Calculate how much of t2 is covered by t1
                coverage = len(t1) / len(t2)
                # Higher similarity for longer texts
                return min(0.8 + (coverage * 0.2), 1.0)
            elif t2 in t1:
                # Calculate how much of t1 is covered by t2
                coverage = len(t2) / len(t1)
                # Higher similarity for longer texts
                return min(0.7 + (coverage * 0.2), 1.0)
        
        # For non-direct inclusion, use Jaccard similarity
        t1_tokens = set(t1.split())
        t2_tokens = set(t2.split())
        
        if not t1_tokens or not t2_tokens:
            return 0.0
            
        intersection = len(t1_tokens.intersection(t2_tokens))
        union = len(t1_tokens.union(t2_tokens))
        
        jaccard = intersection / union if union > 0 else 0
        
        # Check for key phrases (e.g. names, places, dates)
        # This helps detect partial content with key identifying information
        key_phrases_t1 = extract_key_phrases(t1)
        key_phrases_t2 = extract_key_phrases(t2)
        
        key_phrase_match = 0
        if key_phrases_t1 and key_phrases_t2:
            common_phrases = set(key_phrases_t1).intersection(set(key_phrases_t2))
            if common_phrases:
                key_phrase_match = len(common_phrases) / max(len(key_phrases_t1), len(key_phrases_t2))
        
        # Calculate final similarity with more weight to key phrase matches
        similarity = (jaccard * 0.6) + (key_phrase_match * 0.4)
        return similarity
        
    except Exception as e:
        print(f"Error calculating similarity: {str(e)}", file=sys.stderr)
        return 0.0


def extract_key_phrases(text):
    """
    Extract key phrases (names, places, dates) for better similarity matching
    
    Args:
        text (str): Input text
        
    Returns:
        list: List of key phrases
    """
    key_phrases = []
    
    # Match potential person names (Capitalized words next to each other)
    name_pattern = r'\b[A-Z][a-z]+\s+[A-Z][a-z]+\b'
    names = re.findall(name_pattern, text)
    key_phrases.extend(names)
    
    # Match dates in common formats
    date_patterns = [
        r'\b\d{1,2}[-/]\d{1,2}[-/]\d{2,4}\b',  # 01/02/2022, 01-02-2022
        r'\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2}(?:st|nd|rd|th)?\s*,?\s*\d{4}\b'  # January 1st, 2022
    ]
    
    for pattern in date_patterns:
        dates = re.findall(pattern, text)
        key_phrases.extend(dates)
    
    # Match locations (common format for locations in news)
    location_pattern = r'\b[A-Z][A-Za-z]+(?:,\s+[A-Z][A-Za-z]+)+\b'  # City, Country
    locations = re.findall(location_pattern, text)
    key_phrases.extend(locations)
    
    # Match potential organizations (words with all caps)
    org_pattern = r'\b[A-Z]{2,}\b'
    orgs = re.findall(org_pattern, text)
    key_phrases.extend(orgs)
    
    return key_phrases

def extract_patterns(texts: List[str], labels: List[int], num_patterns: int = 10) -> Dict[str, List[str]]:
    """
    Extract common patterns in fake and real news
    
    Args:
        texts: List of article texts
        labels: List of labels (0 for real, 1 for fake)
        num_patterns: Number of patterns to extract
        
    Returns:
        Dictionary with patterns for fake and real news
    """
    # Preprocess texts
    processed_texts = [preprocess_text(text) for text in texts]
    
    # Split by label
    fake_texts = [text for text, label in zip(processed_texts, labels) if label == 1]
    real_texts = [text for text, label in zip(processed_texts, labels) if label == 0]
    
    # Extract ngrams from fake news
    fake_patterns = []
    if fake_texts:
        # Use TF-IDF to identify important phrases
        fake_vectorizer = TfidfVectorizer(ngram_range=(2, 3), max_features=1000)
        try:
            fake_features = fake_vectorizer.fit_transform(fake_texts)
            feature_names = fake_vectorizer.get_feature_names_out()
            
            # Get top features by TF-IDF score
            tfidf_sums = fake_features.sum(axis=0).A1
            top_indices = tfidf_sums.argsort()[-num_patterns:][::-1]
            
            fake_patterns = [feature_names[i] for i in top_indices]
        except Exception as e:
            print(f"Error extracting fake patterns: {str(e)}", file=sys.stderr)
    
    # Extract ngrams from real news
    real_patterns = []
    if real_texts:
        # Use TF-IDF to identify important phrases
        real_vectorizer = TfidfVectorizer(ngram_range=(2, 3), max_features=1000)
        try:
            real_features = real_vectorizer.fit_transform(real_texts)
            feature_names = real_vectorizer.get_feature_names_out()
            
            # Get top features by TF-IDF score
            tfidf_sums = real_features.sum(axis=0).A1
            top_indices = tfidf_sums.argsort()[-num_patterns:][::-1]
            
            real_patterns = [feature_names[i] for i in top_indices]
        except Exception as e:
            print(f"Error extracting real patterns: {str(e)}", file=sys.stderr)
    
    # Also extract words that are specifically distinctive for fake vs. real news
    distinctive_words = extract_distinctive_words(fake_texts, real_texts, num_patterns)
    
    return {
        'fake_patterns': fake_patterns,
        'real_patterns': real_patterns,
        'distinctive_fake_words': distinctive_words['fake'],
        'distinctive_real_words': distinctive_words['real']
    }

def extract_distinctive_words(fake_texts: List[str], real_texts: List[str], num_words: int = 10) -> Dict[str, List[str]]:
    """
    Extract words that are distinctively associated with fake or real news
    
    Args:
        fake_texts: List of fake news texts
        real_texts: List of real news texts
        num_words: Number of distinctive words to extract
        
    Returns:
        Dictionary with distinctive words for fake and real news
    """
    # If either category is empty, return empty lists
    if not fake_texts or not real_texts:
        return {'fake': [], 'real': []}
    
    # Use CountVectorizer to get word frequencies
    count_vectorizer = CountVectorizer(min_df=5, max_df=0.95)
    
    # Combine texts but remember the counts
    all_texts = fake_texts + real_texts
    counts = count_vectorizer.fit_transform(all_texts)
    
    # Split counts back into fake and real
    fake_counts = counts[:len(fake_texts)].sum(axis=0).A1
    real_counts = counts[len(fake_texts):].sum(axis=0).A1
    
    # Normalize by document count to get frequencies
    fake_freq = fake_counts / len(fake_texts) if len(fake_texts) > 0 else fake_counts
    real_freq = real_counts / len(real_texts) if len(real_texts) > 0 else real_counts
    
    # Calculate the difference in frequencies
    feature_names = count_vectorizer.get_feature_names_out()
    
    # Ratio of fake to real frequency (higher means more distinctive for fake)
    ratio_fake_to_real = np.zeros(len(feature_names))
    # Avoid division by zero
    nonzero_real = real_freq > 0
    ratio_fake_to_real[nonzero_real] = fake_freq[nonzero_real] / real_freq[nonzero_real]
    
    # Ratio of real to fake frequency (higher means more distinctive for real)
    ratio_real_to_fake = np.zeros(len(feature_names))
    # Avoid division by zero
    nonzero_fake = fake_freq > 0
    ratio_real_to_fake[nonzero_fake] = real_freq[nonzero_fake] / fake_freq[nonzero_fake]
    
    # Get top distinctive words for fake news
    # Filter out words that don't appear in fake news
    fake_indices = (fake_freq > 0) & nonzero_real
    top_fake_indices = np.argsort(ratio_fake_to_real[fake_indices])[-num_words:][::-1]
    distinctive_fake = [feature_names[i] for i in np.arange(len(feature_names))[fake_indices][top_fake_indices]]
    
    # Get top distinctive words for real news
    # Filter out words that don't appear in real news
    real_indices = (real_freq > 0) & nonzero_fake
    top_real_indices = np.argsort(ratio_real_to_fake[real_indices])[-num_words:][::-1]
    distinctive_real = [feature_names[i] for i in np.arange(len(feature_names))[real_indices][top_real_indices]]
    
    return {
        'fake': distinctive_fake,
        'real': distinctive_real
    }

def main():
    """Main function for CLI usage"""
    # Check for input
    if len(sys.argv) < 2:
        options = {}
    else:
        try:
            options = json.loads(sys.argv[1])
        except json.JSONDecodeError:
            options = {}
    
    # Get parameters
    user_id = options.get('userId')
    num_patterns = options.get('count', 10)
    
    try:
        # Load data from different sources
        texts = []
        labels = []
        
        # Try to load from MongoDB if user_id provided
        if user_id and mongo_client:
            mongodb_texts, mongodb_labels = load_mongodb_data(user_id)
            texts.extend(mongodb_texts)
            labels.extend(mongodb_labels)
        
        # Load from CSV files
        csv_texts, csv_labels = load_csv_data()
        texts.extend(csv_texts)
        labels.extend(csv_labels)
        
        # Extract patterns
        patterns = extract_patterns(texts, labels, num_patterns)
        
        # Return JSON result
        print(json.dumps(patterns))
        
    except Exception as e:
        print(json.dumps({
            "error": str(e),
            "fake_patterns": [],
            "real_patterns": [],
            "distinctive_fake_words": [],
            "distinctive_real_words": []
        }))
        sys.exit(1)

if __name__ == "__main__":
    main()