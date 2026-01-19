#!/usr/bin/env python3
"""
Fake News Detection - Ensemble Model
This script implements an ensemble of models for fake news detection.
"""

import os
import pickle
import numpy as np
import pandas as pd
from typing import Dict, List, Any, Tuple, Optional, Union
import logging
from sklearn.feature_extraction.text import TfidfVectorizer, CountVectorizer, HashingVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.ensemble import RandomForestClassifier, GradientBoostingClassifier
from sklearn.naive_bayes import MultinomialNB
from sklearn.svm import LinearSVC
from sklearn.model_selection import train_test_split
from sklearn.metrics import accuracy_score, precision_score, recall_score, f1_score, classification_report
import joblib
import re
import nltk
from nltk.corpus import stopwords
from nltk.stem import PorterStemmer, WordNetLemmatizer
from nltk.tokenize import word_tokenize

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger('ensemble_model')

# Download NLTK resources if needed
try:
    nltk.data.find('corpora/stopwords')
    nltk.data.find('corpora/wordnet')
    nltk.data.find('tokenizers/punkt')
except LookupError:
    nltk.download('stopwords', quiet=True)
    nltk.download('wordnet', quiet=True)
    nltk.download('punkt', quiet=True)

class TextPreprocessor:
    """Class for text preprocessing with various options"""
    
    def __init__(self, 
                 remove_urls: bool = True,
                 remove_html: bool = True,
                 remove_punctuation: bool = True,
                 lowercase: bool = True,
                 remove_stopwords: bool = True,
                 stemming: bool = False,
                 lemmatization: bool = True):
        """
        Initialize text preprocessor
        
        Args:
            remove_urls: Whether to remove URLs
            remove_html: Whether to remove HTML tags
            remove_punctuation: Whether to remove punctuation
            lowercase: Whether to convert text to lowercase
            remove_stopwords: Whether to remove stopwords
            stemming: Whether to apply stemming
            lemmatization: Whether to apply lemmatization
        """
        self.remove_urls = remove_urls
        self.remove_html = remove_html
        self.remove_punctuation = remove_punctuation
        self.lowercase = lowercase
        self.remove_stopwords = remove_stopwords
        self.stemming = stemming
        self.lemmatization = lemmatization
        
        # Initialize NLTK components
        if remove_stopwords:
            self.stop_words = set(stopwords.words('english'))
        if stemming:
            self.stemmer = PorterStemmer()
        if lemmatization:
            self.lemmatizer = WordNetLemmatizer()
    
    def preprocess(self, text: str) -> str:
        """
        Preprocess a text string
        
        Args:
            text: The input text string
            
        Returns:
            The preprocessed text
        """
        if not isinstance(text, str):
            return ""
            
        # Convert to lowercase
        if self.lowercase:
            text = text.lower()
            
        # Remove URLs
        if self.remove_urls:
            text = re.sub(r'https?://\S+|www\.\S+', '', text)
            
        # Remove HTML tags
        if self.remove_html:
            text = re.sub(r'<.*?>', '', text)
            
        # Remove punctuation
        if self.remove_punctuation:
            text = re.sub(r'[^\w\s]', '', text)
            
        # Remove extra whitespace
        text = re.sub(r'\s+', ' ', text).strip()
        
        # Tokenize
        tokens = re.findall(r'\b\w+\b', text)
        
        # Remove stopwords
        if self.remove_stopwords:
            tokens = [token for token in tokens if token not in self.stop_words]
            
        # Apply stemming
        if self.stemming:
            tokens = [self.stemmer.stem(token) for token in tokens]
            
        # Apply lemmatization
        if self.lemmatization:
            tokens = [self.lemmatizer.lemmatize(token) for token in tokens]
            
        # Join tokens back into text
        return ' '.join(tokens)
        
    def preprocess_batch(self, texts: List[str]) -> List[str]:
        """
        Preprocess a batch of texts
        
        Args:
            texts: List of input text strings
            
        Returns:
            List of preprocessed texts
        """
        return [self.preprocess(text) for text in texts]

class EnsembleModel:
    """Ensemble model for fake news detection using multiple algorithms"""
    
    def __init__(self, model_dir: str):
        """
        Initialize the ensemble model
        
        Args:
            model_dir: Directory for saving/loading models
        """
        self.model_dir = model_dir
        os.makedirs(model_dir, exist_ok=True)
        
        # Initialize preprocessor
        self.preprocessor = TextPreprocessor()
        
        # Initialize models
        self.models = {
            'logistic_regression': {
                'model': LogisticRegression(max_iter=1000),
                'vectorizer': TfidfVectorizer(max_features=20000),
                'trained': False
            },
            'random_forest': {
                'model': RandomForestClassifier(),
                'vectorizer': CountVectorizer(max_features=15000),
                'trained': False
            },
            'multinomial_nb': {
                'model': MultinomialNB(),
                'vectorizer': TfidfVectorizer(max_features=20000, ngram_range=(1, 2)),
                'trained': False
            },
            'gradient_boosting': {
                'model': GradientBoostingClassifier(),
                'vectorizer': HashingVectorizer(n_features=15000),
                'trained': False
            }
        }
        
        # For weighting model predictions
        self.model_weights = {
            'logistic_regression': 1.0,
            'random_forest': 1.0,
            'multinomial_nb': 1.0,
            'gradient_boosting': 1.0
        }
        
    def train(self, df: pd.DataFrame, test_size: float = 0.2) -> Dict[str, Any]:
        """
        Train all models in the ensemble
        
        Args:
            df: DataFrame with 'text' and 'label' columns
            test_size: Proportion of data to use for testing
            
        Returns:
            Dictionary of evaluation metrics
        """
        logger.info("Starting ensemble model training")
        
        # Identify the text column if not named 'text'
        text_col = 'text'
        if 'text' not in df.columns:
            logger.info("'text' column not found, attempting to identify text column")
            # Find the column with the most text
            max_len = 0
            for col in df.select_dtypes(include=['object']).columns:
                col_len = df[col].astype(str).apply(len).mean()
                if col_len > max_len:
                    max_len = col_len
                    text_col = col
            logger.info(f"Using '{text_col}' as the text column")
        
        # Preprocess texts
        logger.info("Preprocessing text data")
        texts = df[text_col].values
        labels = df['label'].values
        
        # Split into train/test sets
        X_train, X_test, y_train, y_test = train_test_split(
            texts, labels, test_size=test_size, random_state=42, stratify=labels
        )
        
        # Process the text data
        X_train_processed = self.preprocessor.preprocess_batch(X_train)
        X_test_processed = self.preprocessor.preprocess_batch(X_test)
        
        # Training metrics
        metrics = {}
        
        # Train each model
        for model_name, model_dict in self.models.items():
            logger.info(f"Training {model_name} model")
            
            try:
                # Vectorize the data
                vectorizer = model_dict['vectorizer']
                X_train_vec = vectorizer.fit_transform(X_train_processed)
                X_test_vec = vectorizer.transform(X_test_processed)
                
                # Train the model
                model = model_dict['model']
                model.fit(X_train_vec, y_train)
                
                # Evaluate the model
                y_pred = model.predict(X_test_vec)
                
                # Calculate metrics
                accuracy = accuracy_score(y_test, y_pred)
                precision = precision_score(y_test, y_pred)
                recall = recall_score(y_test, y_pred)
                f1 = f1_score(y_test, y_pred)
                
                # Store metrics
                metrics[model_name] = {
                    'accuracy': accuracy,
                    'precision': precision,
                    'recall': recall,
                    'f1': f1
                }
                
                # Update model weight based on F1 score
                self.model_weights[model_name] = f1
                
                # Mark as trained
                model_dict['trained'] = True
                
                logger.info(f"{model_name} trained with accuracy: {accuracy:.4f}, F1: {f1:.4f}")
                
                # Save the model
                self._save_model(model_name, model, vectorizer)
                
            except Exception as e:
                logger.error(f"Error training {model_name}: {str(e)}")
                metrics[model_name] = {
                    'error': str(e)
                }
        
        # Normalize model weights
        weight_sum = sum(self.model_weights.values())
        if weight_sum > 0:
            for model_name in self.model_weights:
                self.model_weights[model_name] /= weight_sum
                
        # Save weights
        self._save_weights()
        
        logger.info("Ensemble model training completed")
        return metrics
    
    def _save_model(self, model_name: str, model, vectorizer) -> None:
        """Save a trained model and its vectorizer"""
        try:
            model_path = os.path.join(self.model_dir, f"{model_name}_model.pkl")
            vectorizer_path = os.path.join(self.model_dir, f"{model_name}_vectorizer.pkl")
            
            # Save model
            with open(model_path, 'wb') as f:
                pickle.dump(model, f)
                
            # Save vectorizer
            with open(vectorizer_path, 'wb') as f:
                pickle.dump(vectorizer, f)
                
            logger.info(f"Saved {model_name} model to {model_path}")
            
        except Exception as e:
            logger.error(f"Error saving {model_name} model: {str(e)}")
    
    def _save_weights(self) -> None:
        """Save the model weights"""
        try:
            weights_path = os.path.join(self.model_dir, "model_weights.pkl")
            with open(weights_path, 'wb') as f:
                pickle.dump(self.model_weights, f)
            logger.info(f"Saved model weights to {weights_path}")
        except Exception as e:
            logger.error(f"Error saving model weights: {str(e)}")
    
    def load(self) -> bool:
        """
        Load all models and weights from disk
        
        Returns:
            Boolean indicating success
        """
        try:
            # Load weights if available
            weights_path = os.path.join(self.model_dir, "model_weights.pkl")
            if os.path.exists(weights_path):
                with open(weights_path, 'rb') as f:
                    self.model_weights = pickle.load(f)
                logger.info("Loaded model weights")
            
            # Load each model if available
            for model_name in self.models:
                model_path = os.path.join(self.model_dir, f"{model_name}_model.pkl")
                vectorizer_path = os.path.join(self.model_dir, f"{model_name}_vectorizer.pkl")
                
                if os.path.exists(model_path) and os.path.exists(vectorizer_path):
                    try:
                        # Load model
                        with open(model_path, 'rb') as f:
                            self.models[model_name]['model'] = pickle.load(f)
                        
                        # Load vectorizer
                        with open(vectorizer_path, 'rb') as f:
                            self.models[model_name]['vectorizer'] = pickle.load(f)
                            
                        self.models[model_name]['trained'] = True
                        logger.info(f"Loaded {model_name} model")
                    except Exception as e:
                        logger.error(f"Error loading {model_name} model: {str(e)}")
            
            # Check if any models were loaded
            trained_models = [name for name, data in self.models.items() if data['trained']]
            if trained_models:
                logger.info(f"Successfully loaded {len(trained_models)} models: {', '.join(trained_models)}")
                return True
            else:
                logger.warning("No trained models found")
                return False
                
        except Exception as e:
            logger.error(f"Error loading models: {str(e)}")
            return False
    
    def predict(self, text: str) -> Dict[str, Any]:
        """
        Make a prediction using the ensemble of models
        
        Args:
            text: The news text to classify
            
        Returns:
            Dictionary with prediction results
        """
        # Preprocess text
        processed_text = self.preprocessor.preprocess(text)
        
        # Get predictions from each model
        predictions = {}
        probabilities = {}
        
        for model_name, model_dict in self.models.items():
            if model_dict['trained']:
                try:
                    # Vectorize text
                    X = model_dict['vectorizer'].transform([processed_text])
                    
                    # Get prediction
                    model = model_dict['model']
                    if hasattr(model, 'predict_proba'):
                        prob = model.predict_proba(X)[0]
                        if len(prob) > 1:
                            fake_prob = prob[1]  # Probability of being fake (class 1)
                        else:
                            fake_prob = prob[0]
                    else:
                        # For models without predict_proba, use decision_function if available
                        if hasattr(model, 'decision_function'):
                            decision = model.decision_function(X)[0]
                            fake_prob = 1 / (1 + np.exp(-decision))  # Sigmoid to convert to probability
                        else:
                            # Fall back to binary prediction
                            pred = model.predict(X)[0]
                            fake_prob = float(pred)
                    
                    predictions[model_name] = fake_prob >= 0.5
                    probabilities[model_name] = fake_prob
                    
                except Exception as e:
                    logger.error(f"Error making prediction with {model_name}: {str(e)}")
                    
        # If no models could make predictions, return error
        if not predictions:
            return {
                'success': False,
                'error': 'No models available for prediction'
            }
            
        # Calculate weighted average probability
        weighted_prob = 0.0
        total_weight = 0.0
        
        for model_name, prob in probabilities.items():
            weight = self.model_weights.get(model_name, 1.0)
            weighted_prob += prob * weight
            total_weight += weight
            
        if total_weight > 0:
            weighted_prob /= total_weight
        else:
            # If no weights available, use simple average
            weighted_prob = sum(probabilities.values()) / len(probabilities)
            
        # Final prediction
        is_fake = weighted_prob >= 0.5
        confidence = max(weighted_prob, 1 - weighted_prob) * 100
        
        result = {
            'success': True,
            'isFake': bool(is_fake),
            'confidence': int(confidence),
            'probability': float(weighted_prob),
            'model_predictions': {model: bool(pred) for model, pred in predictions.items()},
            'model_probabilities': {model: float(prob) for model, prob in probabilities.items()}
        }
        
        return result
        
    def extract_patterns(self, df: pd.DataFrame, num_patterns: int = 10) -> Dict[str, List[str]]:
        """
        Extract common patterns in fake and real news
        
        Args:
            df: DataFrame with 'text' and 'label' columns
            num_patterns: Number of patterns to extract
            
        Returns:
            Dictionary with patterns for fake and real news
        """
        try:
            # Preprocess texts
            texts = df['text'].values
            labels = df['label'].values
            
            processed_texts = self.preprocessor.preprocess_batch(texts)
            
            # Split by label
            fake_texts = [t for t, l in zip(processed_texts, labels) if l == 1]
            real_texts = [t for t, l in zip(processed_texts, labels) if l == 0]
            
            # Train TF-IDF vectorizer for feature extraction
            tfidf = TfidfVectorizer(max_features=5000, ngram_range=(1, 3))
            
            # Extract features from fake news
            if fake_texts:
                fake_features = tfidf.fit_transform(fake_texts)
                fake_terms = tfidf.get_feature_names_out()
                fake_importance = fake_features.sum(axis=0).A1
                fake_top_idx = fake_importance.argsort()[-num_patterns:][::-1]
                fake_patterns = [fake_terms[i] for i in fake_top_idx]
            else:
                fake_patterns = []
                
            # Extract features from real news
            tfidf = TfidfVectorizer(max_features=5000, ngram_range=(1, 3))
            if real_texts:
                real_features = tfidf.fit_transform(real_texts)
                real_terms = tfidf.get_feature_names_out()
                real_importance = real_features.sum(axis=0).A1
                real_top_idx = real_importance.argsort()[-num_patterns:][::-1]
                real_patterns = [real_terms[i] for i in real_top_idx]
            else:
                real_patterns = []
                
            return {
                'fake_patterns': fake_patterns,
                'real_patterns': real_patterns
            }
            
        except Exception as e:
            logger.error(f"Error extracting patterns: {str(e)}")
            return {
                'fake_patterns': [],
                'real_patterns': [],
                'error': str(e)
            }

if __name__ == "__main__":
    # Example usage
    import argparse
    from dataset_loader import DatasetLoader
    
    parser = argparse.ArgumentParser(description="Train and evaluate ensemble fake news detection model")
    parser.add_argument('--data_dir', type=str, default='data', help="Directory containing datasets")
    parser.add_argument('--model_dir', type=str, default='models', help="Directory for saving models")
    
    args = parser.parse_args()
    
    # Load data
    print("Loading dataset...")
    loader = DatasetLoader(args.data_dir)
    df, metadata = loader.load_data()
    
    if df.empty:
        print("Failed to load dataset. Exiting.")
        exit(1)
        
    print(f"Loaded {len(df)} records ({metadata['fake_count']} fake, {metadata['real_count']} real)")
    
    # Train ensemble model
    print("Training ensemble model...")
    ensemble = EnsembleModel(args.model_dir)
    metrics = ensemble.train(df)
    
    # Print evaluation metrics
    print("\nModel Evaluation:")
    for model_name, model_metrics in metrics.items():
        if 'error' in model_metrics:
            print(f"{model_name}: Failed - {model_metrics['error']}")
        else:
            print(f"{model_name}:")
            print(f"  Accuracy:  {model_metrics['accuracy']:.4f}")
            print(f"  Precision: {model_metrics['precision']:.4f}")
            print(f"  Recall:    {model_metrics['recall']:.4f}")
            print(f"  F1 Score:  {model_metrics['f1']:.4f}")
    
    # Extract patterns
    print("\nExtracting common patterns...")
    patterns = ensemble.extract_patterns(df)
    
    print("\nCommon patterns in fake news:")
    for i, pattern in enumerate(patterns['fake_patterns'], 1):
        print(f"{i}. {pattern}")
        
    print("\nCommon patterns in real news:")
    for i, pattern in enumerate(patterns['real_patterns'], 1):
        print(f"{i}. {pattern}")