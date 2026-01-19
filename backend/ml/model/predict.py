#!/usr/bin/env python3
"""
Fake News Detection Model - Prediction Script
This script loads a trained model and makes predictions on input text.
"""

import sys
import json
import pickle
import numpy as np
import pandas as pd
import re
import nltk
from nltk.corpus import stopwords
from nltk.stem import PorterStemmer

# Download NLTK resources if needed
try:
    nltk.data.find('corpora/stopwords')
except LookupError:
    nltk.download('stopwords', quiet=True)

# Try loading model and vectorizer from absolute path first
try:
    import os
    script_dir = os.path.dirname(os.path.abspath(__file__))
    model_path = os.path.join(script_dir, 'model.pkl')
    vectorizer_path = os.path.join(script_dir, 'vectorizer.pkl')
    
    print(f"Loading model from: {model_path}", file=sys.stderr)
    print(f"Loading vectorizer from: {vectorizer_path}", file=sys.stderr)
    
    with open(model_path, 'rb') as f:
        model = pickle.load(f)
    
    with open(vectorizer_path, 'rb') as f:
        vectorizer = pickle.load(f)
except FileNotFoundError as e:
    print(json.dumps({
        "error": f"Model or vectorizer not found. Error: {str(e)}"
    }))
    sys.exit(1)
except Exception as e:
    print(json.dumps({
        "error": f"Error loading model: {str(e)}"
    }))
    sys.exit(1)

def preprocess_text(text):
    """Preprocess text for prediction"""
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
    stop_words = set(stopwords.words('english'))
    words = [word for word in words if word not in stop_words]
    
    # Stem words
    stemmer = PorterStemmer()
    words = [stemmer.stem(word) for word in words]
    
    # Join words back into text
    return ' '.join(words)

def predict_fake_news(text):
    """
    Predict if news is fake or real
    Returns: probability score (0-1) where higher values indicate fake news
    """
    try:
        # Preprocess text
        processed_text = preprocess_text(text)
        
        # Vectorize
        text_features = vectorizer.transform([processed_text])
        
        # Predict
        prediction = model.predict_proba(text_features)[0]
        
        # Get probability of fake news (assuming class 1 is fake)
        fake_prob = prediction[1] if len(prediction) > 1 else prediction[0]
        
        return float(fake_prob)
    except Exception as e:
        print(f"Error in prediction: {str(e)}", file=sys.stderr)
        raise

if __name__ == "__main__":
    # Check for input
    if len(sys.argv) < 2:
        print(json.dumps({
            "error": "No input text provided"
        }))
        sys.exit(1)
    
    # Get input text from command line
    input_text = sys.argv[1]
    
    try:
        # Make prediction
        prediction_score = predict_fake_news(input_text)
        confidence = int(prediction_score * 100)
        is_fake = prediction_score >= 0.5
        
        # Return JSON result
        result = {
            "isFake": is_fake,
            "confidence": confidence,
            "text": input_text[:200] + ("..." if len(input_text) > 200 else "")
        }
        
        print(json.dumps(result))
    except Exception as e:
        print(json.dumps({
            "error": str(e)
        }))
        sys.exit(1)