#!/usr/bin/env python3
"""
Fake News Detection - Ensemble Prediction Script
This script loads multiple trained models and makes ensemble predictions on input text.
"""

import sys
import json
import pickle
import numpy as np
import os
import re
import nltk
import glob
from nltk.corpus import stopwords
from nltk.stem import PorterStemmer, WordNetLemmatizer
# Removed word_tokenize import to avoid punkt_tab dependency

# Download NLTK resources if needed
try:
    nltk.data.find('corpora/stopwords')
    nltk.data.find('corpora/wordnet')
except LookupError:
    nltk.download('stopwords', quiet=True)
    nltk.download('wordnet', quiet=True)

class TextPreprocessor:
    """Text preprocessing utility class"""
    
    def __init__(self):
        self.stop_words = set(stopwords.words('english'))
        self.stemmer = PorterStemmer()
        self.lemmatizer = WordNetLemmatizer()
        
    def preprocess(self, text):
        """Preprocess text for prediction"""
        # Handle non-string input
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
        words = [word for word in words if word not in self.stop_words]
        
        # Apply lemmatization instead of stemming for better readability
        words = [self.lemmatizer.lemmatize(word) for word in words]
        
        # Join words back into text
        return ' '.join(words)

class EnsemblePredictor:
    """Ensemble predictor using multiple models for fake news detection"""
    
    def __init__(self, model_dir):
        """
        Initialize the ensemble predictor
        
        Args:
            model_dir: Directory containing model files
        """
        self.model_dir = model_dir
        self.preprocessor = TextPreprocessor()
        self.models = {}
        self.weights = {}
        self.load_models()
        
    def load_models(self):
        """Load all available models from the model directory"""
        print(f"Loading models from {self.model_dir}", file=sys.stderr)
        
        # List all files in the model directory to debug
        all_files = os.listdir(self.model_dir)
        print(f"Files in model directory: {all_files}", file=sys.stderr)
        
        # Load weights if available
        weights_path = os.path.join(self.model_dir, "model_weights.pkl")
        if os.path.exists(weights_path):
            try:
                with open(weights_path, 'rb') as f:
                    self.weights = pickle.load(f)
                print("Loaded model weights", file=sys.stderr)
            except Exception as e:
                print(f"Error loading weights: {str(e)}", file=sys.stderr)
                self.weights = {}
        
        # Look for model files
        model_files = [f for f in os.listdir(self.model_dir) if f.endswith('_model.pkl')]
        print(f"Found model files: {model_files}", file=sys.stderr)
        
        for model_file in model_files:
            model_name = model_file.replace('_model.pkl', '')
            vectorizer_file = f"{model_name}_vectorizer.pkl"
            
            # Skip if vectorizer doesn't exist
            if not os.path.exists(os.path.join(self.model_dir, vectorizer_file)):
                print(f"Skipping {model_name}: vectorizer not found", file=sys.stderr)
                continue
                
            try:
                # Load model
                model_path = os.path.join(self.model_dir, model_file)
                print(f"Loading model from {model_path}", file=sys.stderr)
                with open(model_path, 'rb') as f:
                    model = pickle.load(f)
                    
                # Load vectorizer
                vectorizer_path = os.path.join(self.model_dir, vectorizer_file)
                print(f"Loading vectorizer from {vectorizer_path}", file=sys.stderr)
                with open(vectorizer_path, 'rb') as f:
                    vectorizer = pickle.load(f)
                    
                self.models[model_name] = {
                    'model': model,
                    'vectorizer': vectorizer
                }
                
                print(f"Successfully loaded {model_name} model", file=sys.stderr)
                
            except Exception as e:
                print(f"Error loading {model_name}: {str(e)}", file=sys.stderr)
        
        # If no models were loaded, try to load the legacy model
        if not self.models:
            print("No ensemble models loaded, trying legacy model", file=sys.stderr)
            self._load_legacy_model()
            
        print(f"Loaded {len(self.models)} models", file=sys.stderr)
        
    def _load_legacy_model(self):
        """Attempt to load the legacy (single) model for backward compatibility"""
        try:
            model_path = os.path.join(self.model_dir, "model.pkl")
            vectorizer_path = os.path.join(self.model_dir, "vectorizer.pkl")
            
            print(f"Checking for legacy model at {model_path}", file=sys.stderr)
            
            if os.path.exists(model_path) and os.path.exists(vectorizer_path):
                print(f"Loading legacy model from {model_path}", file=sys.stderr)
                with open(model_path, 'rb') as f:
                    model = pickle.load(f)
                
                print(f"Loading legacy vectorizer from {vectorizer_path}", file=sys.stderr)
                with open(vectorizer_path, 'rb') as f:
                    vectorizer = pickle.load(f)
                    
                self.models['legacy_model'] = {
                    'model': model,
                    'vectorizer': vectorizer
                }
                
                self.weights['legacy_model'] = 1.0
                
                print("Successfully loaded legacy model", file=sys.stderr)
            else:
                print(f"Legacy model files not found. Model exists: {os.path.exists(model_path)}, Vectorizer exists: {os.path.exists(vectorizer_path)}", file=sys.stderr)
        except Exception as e:
            print(f"Error loading legacy model: {str(e)}", file=sys.stderr)
    
    def check_content_in_json_datasets(self, text):
        """
        Check if the input text matches any content in our JSON datasets
        
        Args:
            text: Input text to check
            
        Returns:
            tuple: (is_match, is_fake, confidence)
        """
        try:
            script_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
            data_dir = os.path.join(script_dir, 'data', 'active_learning')
            
            if not os.path.exists(data_dir):
                print(f"Active learning data directory not found: {data_dir}", file=sys.stderr)
                return False, None, None
                
            # Get all JSON files
            json_files = glob.glob(os.path.join(data_dir, '*.json'))
            print(f"Found {len(json_files)} JSON dataset files", file=sys.stderr)
            
            # Clean text for comparison
            clean_text = self.preprocessor.preprocess(text).lower().strip()
            
            # Check each JSON file
            for json_file in json_files:
                try:
                    with open(json_file, 'r', encoding='utf-8') as f:
                        entries = json.load(f)
                    
                    # Get label from filename (new_fake.json or new_real.json)
                    filename = os.path.basename(json_file)
                    is_fake = 'fake' in filename.lower()
                    
                    print(f"Checking {len(entries)} entries in {filename}", file=sys.stderr)
                    
                    # Check entries for matching content
                    for entry in entries:
                        if 'content' in entry:
                            entry_content = self.preprocessor.preprocess(entry['content']).lower().strip()
                            
                            # Check if contents match approximately (using first 50 chars or full content if shorter)
                            match_length = min(50, len(clean_text), len(entry_content))
                            
                            # Match if first part matches or if either contains the other
                            if (clean_text[:match_length] == entry_content[:match_length] or
                                clean_text in entry_content or
                                entry_content in clean_text):
                                print(f"Found content match in {filename}", file=sys.stderr)
                                verified = entry.get('verified', False)
                                # Higher confidence for verified entries
                                confidence = 90 if verified else 75
                                return True, is_fake, confidence
                except Exception as e:
                    print(f"Error processing {json_file}: {str(e)}", file=sys.stderr)
                    
            print("No matches found in JSON datasets", file=sys.stderr)
            return False, None, None
        except Exception as e:
            print(f"Error checking JSON datasets: {str(e)}", file=sys.stderr)
            return False, None, None
            
    def predict(self, text):
        """
        Make prediction using all available models
        
        Args:
            text: Input text to classify
            
        Returns:
            Dictionary with prediction results
        """
        if not self.models:
            print("No models available for prediction", file=sys.stderr)
            return {
                'error': 'No models available'
            }
            
        # First check if we have this content in our datasets
        is_match, is_fake, confidence = self.check_content_in_json_datasets(text)
        if is_match:
            print(f"Using dataset match result: {'Fake' if is_fake else 'Real'} with confidence {confidence}%", file=sys.stderr)
            return {
                'isFake': bool(is_fake),
                'confidence': confidence,
                'probability': 0.9 if is_fake else 0.1,
                'model_predictions': {
                    "dataset_match": bool(is_fake)
                },
                'model_probabilities': {
                    "dataset_match": 0.9 if is_fake else 0.1
                },
                'text': text[:200] + ("..." if len(text) > 200 else ""),
                'matched_dataset': True
            }
            
        # If no match in datasets, proceed with normal model prediction
        # Preprocess text
        processed_text = self.preprocessor.preprocess(text)
        print(f"Preprocessed text: {processed_text[:100]}...", file=sys.stderr)
        
        # Store predictions from each model
        predictions = {}
        probabilities = {}
        
        # Get predictions from each model
        for model_name, model_data in self.models.items():
            try:
                print(f"Getting prediction from {model_name}", file=sys.stderr)
                model = model_data['model']
                vectorizer = model_data['vectorizer']
                
                # Vectorize the input text
                X = vectorizer.transform([processed_text])
                
                # Make predictions
                if hasattr(model, 'predict_proba'):
                    # For models that return probability estimates
                    prob = model.predict_proba(X)[0]
                    fake_prob = prob[1] if len(prob) > 1 else prob[0]
                    print(f"{model_name} predict_proba result: {fake_prob}", file=sys.stderr)
                else:
                    # For models that don't have predict_proba (like SVM)
                    # Convert decision function to probability
                    if hasattr(model, 'decision_function'):
                        decision = model.decision_function(X)[0]
                        fake_prob = 1 / (1 + np.exp(-decision))  # Sigmoid function
                        print(f"{model_name} decision_function result: {decision} -> {fake_prob}", file=sys.stderr)
                    else:
                        # Just use the prediction (0 or 1)
                        pred = model.predict(X)[0]
                        fake_prob = float(pred)
                        print(f"{model_name} predict result: {pred}", file=sys.stderr)
                
                predictions[model_name] = fake_prob >= 0.5
                probabilities[model_name] = float(fake_prob)
                
            except Exception as e:
                print(f"Error with {model_name}: {str(e)}", file=sys.stderr)
                
        # If no models could make predictions, return error
        if not predictions:
            print("Failed to make predictions with any model", file=sys.stderr)
            return {
                'error': 'Failed to make predictions'
            }
            
        # Calculate weighted average probability
        weighted_prob = 0.0
        total_weight = 0.0
        
        for model_name, prob in probabilities.items():
            weight = self.weights.get(model_name, 1.0)
            weighted_prob += prob * weight
            total_weight += weight
            print(f"Model {model_name}: probability={prob}, weight={weight}", file=sys.stderr)
            
        if total_weight > 0:
            weighted_prob /= total_weight
        else:
            # If no weights available, use simple average
            weighted_prob = sum(probabilities.values()) / len(probabilities)
        
        # Final prediction
        is_fake = weighted_prob >= 0.5
        confidence = int(max(weighted_prob, 1 - weighted_prob) * 100)
        
        print(f"Final prediction: {'Fake' if is_fake else 'Real'}, probability={weighted_prob}, confidence={confidence}%", file=sys.stderr)
        
        return {
            'isFake': bool(is_fake),
            'confidence': confidence,
            'probability': float(weighted_prob),
            'model_predictions': {model: bool(pred) for model, pred in predictions.items()},
            'model_probabilities': {model: float(prob) for model, prob in probabilities.items()},
            'text': text[:200] + ("..." if len(text) > 200 else ""),
            'matched_dataset': False
        }

def main():
    """Main function for CLI usage"""
    # Check for input
    if len(sys.argv) < 2:
        print(json.dumps({
            "error": "No input text provided"
        }))
        sys.exit(1)
    
    # Get input text from command line
    input_text = sys.argv[1]
    
    try:
        # Get script directory
        script_dir = os.path.dirname(os.path.abspath(__file__))
        print(f"Script directory: {script_dir}", file=sys.stderr)
        
        # Initialize predictor
        predictor = EnsemblePredictor(script_dir)
        
        # Log what models were loaded - important for debugging
        print(f"Loaded {len(predictor.models)} models for prediction", file=sys.stderr)
        for model_name in predictor.models:
            print(f"Using model: {model_name}", file=sys.stderr)
        
        # Make prediction
        result = predictor.predict(input_text)
        
        # Add debugging information
        if 'model_probabilities' in result:
            print(f"Model probabilities: {result['model_probabilities']}", file=sys.stderr)
        
        # Return JSON result
        print(json.dumps(result))
        
    except Exception as e:
        error_message = f"Error in main: {str(e)}"
        print(error_message, file=sys.stderr)
        print(json.dumps({
            "error": error_message
        }))
        sys.exit(1)

if __name__ == "__main__":
    main()