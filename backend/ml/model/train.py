#!/usr/bin/env python3
"""
Fake News Detection Model - Training Script with Active Learning Support
This script trains a model to detect fake news using both original data and active learning samples.
"""

import os
import json
import pickle
import argparse
import pandas as pd
import numpy as np
from sklearn.model_selection import train_test_split
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import accuracy_score, precision_score, recall_score, f1_score, classification_report
import joblib

def load_active_learning_data(data_dir):
    """Load data from active learning folder"""
    all_data = []
    
    # Load fake news
    fake_path = os.path.join(data_dir, 'new_fake.json')
    if os.path.exists(fake_path):
        with open(fake_path, 'r') as f:
            try:
                fake_data = json.load(f)
                for item in fake_data:
                    all_data.append({
                        'text': item['content'],
                        'label': 1  # 1 for fake
                    })
                print(f"Loaded {len(fake_data)} fake news samples from active learning")
            except json.JSONDecodeError:
                print(f"Error: Could not parse {fake_path}")
    
    # Load real news
    real_path = os.path.join(data_dir, 'new_real.json')
    if os.path.exists(real_path):
        with open(real_path, 'r') as f:
            try:
                real_data = json.load(f)
                for item in real_data:
                    all_data.append({
                        'text': item['content'],
                        'label': 0  # 0 for real
                    })
                print(f"Loaded {len(real_data)} real news samples from active learning")
            except json.JSONDecodeError:
                print(f"Error: Could not parse {real_path}")
    
    return pd.DataFrame(all_data)

def load_original_data():
    """Load original training data"""
    try:
        # Try loading fake news data
        fake_df = None
        real_df = None
        
        # Look for data files in common paths
        paths_to_try = [
            ('../../data/Fake.csv', '../../data/True.csv'),
            ('../data/Fake.csv', '../data/True.csv'),
            ('data/Fake.csv', 'data/True.csv')
        ]
        
        for fake_path, real_path in paths_to_try:
            if os.path.exists(fake_path) and os.path.exists(real_path):
                print(f"Loading original data from {fake_path} and {real_path}")
                try:
                    fake_df = pd.read_csv(fake_path)
                    real_df = pd.read_csv(real_path)
                    break
                except Exception as e:
                    print(f"Error loading from {fake_path} and {real_path}: {e}")
        
        if fake_df is None or real_df is None:
            print("Warning: Could not find or load original dataset files")
            # Return empty DataFrame with expected columns
            return pd.DataFrame(columns=['text', 'label'])
        
        # Add label column
        fake_df['label'] = 1  # 1 for fake
        real_df['label'] = 0  # 0 for real
        
        # Combine datasets
        data = pd.concat([fake_df, real_df]).sample(frac=1).reset_index(drop=True)
        
        # Prepare text column
        if 'text' not in data.columns:
            if 'title' in data.columns:
                # Use title + text if available
                if 'text' in data.columns:
                    data['text'] = data['title'] + " " + data['text']
                else:
                    # Just use title if that's all we have
                    data['text'] = data['title']
            else:
                # Use first string column as text if not found
                string_cols = data.select_dtypes(include=['object']).columns
                if len(string_cols) > 0:
                    data['text'] = data[string_cols[0]]
                else:
                    raise ValueError("No suitable text column found in dataset")
        
        print(f"Loaded {len(data)} samples from original dataset ({len(fake_df)} fake, {len(real_df)} real)")
        return data[['text', 'label']]
    except Exception as e:
        print(f"Error loading original data: {e}")
        return pd.DataFrame(columns=['text', 'label'])

def train_model(data, active_learning_data=None):
    """Train model with original data and active learning data"""
    # Combine original data with active learning data if available
    if active_learning_data is not None and not active_learning_data.empty:
        print(f"Using {len(active_learning_data)} active learning samples")
        # Weight active learning samples to increase their importance
        active_learning_data_weighted = pd.concat([active_learning_data] * 3)
        combined_data = pd.concat([data, active_learning_data_weighted])
    else:
        print("No active learning data available, using only original data")
        combined_data = data
    
    # Shuffle data
    combined_data = combined_data.sample(frac=1).reset_index(drop=True)
    
    # Split into features and labels
    X = combined_data['text']
    y = combined_data['label']
    
    # Handle empty dataset
    if len(combined_data) == 0:
        print("Error: Empty dataset, cannot train model")
        return None, None, {
            'error': 'Empty dataset',
            'accuracy': 0,
            'precision': 0,
            'recall': 0,
            'f1': 0
        }
    
    print(f"Training with {len(combined_data)} total samples")
    
    # Create train/test split
    split_idx = int(len(combined_data) * 0.8)
    X_train, X_test = X[:split_idx], X[split_idx:]
    y_train, y_test = y[:split_idx], y[split_idx:]
    
    # Feature extraction - TF-IDF
    vectorizer = TfidfVectorizer(max_features=10000, ngram_range=(1, 2))
    X_train_vec = vectorizer.fit_transform(X_train)
    X_test_vec = vectorizer.transform(X_test)
    
    # Train Random Forest classifier
    clf = RandomForestClassifier(n_estimators=100, random_state=42)
    clf.fit(X_train_vec, y_train)
    
    # Evaluate
    y_pred = clf.predict(X_test_vec)
    accuracy = accuracy_score(y_test, y_pred)
    precision = precision_score(y_test, y_pred, zero_division=0)
    recall = recall_score(y_test, y_pred, zero_division=0)
    f1 = f1_score(y_test, y_pred, zero_division=0)
    
    print(f"Model Performance:")
    print(f"Accuracy: {accuracy:.4f}")
    print(f"Precision: {precision:.4f}")
    print(f"Recall: {recall:.4f}")
    print(f"F1 Score: {f1:.4f}")
    
    # Save model and vectorizer
    os.makedirs('models', exist_ok=True)
    
    joblib.dump(clf, 'models/fake_news_detector.pkl')
    joblib.dump(vectorizer, 'models/vectorizer.pkl')
    
    # Save metrics
    metrics = {
        'accuracy': float(accuracy),
        'precision': float(precision),
        'recall': float(recall),
        'f1': float(f1),
        'training_samples': len(combined_data),
        'active_learning_samples': 0 if active_learning_data is None else len(active_learning_data),
        'training_date': pd.Timestamp.now().isoformat()
    }
    
    with open('models/training_metrics.json', 'w') as f:
        json.dump(metrics, f)
    
    return clf, vectorizer, metrics

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description='Train fake news detection model')
    parser.add_argument('--active_learning', action='store_true', help='Use active learning data')
    parser.add_argument('--data_dir', type=str, default='../data/active_learning', help='Directory with active learning data')
    
    args = parser.parse_args()
    
    # Load original data
    print("Loading original dataset...")
    original_data = load_original_data()
    
    # Load active learning data if requested
    active_learning_data = None
    if args.active_learning:
        print(f"Loading active learning data from {args.data_dir}...")
        active_learning_data = load_active_learning_data(args.data_dir)
        print(f"Loaded {len(active_learning_data)} samples from active learning")
    
    # Train model
    print("Training model...")
    clf, vectorizer, metrics = train_model(original_data, active_learning_data)
    
    if clf is not None:
        print("Model training complete!")
        print(f"Model saved to models/fake_news_detector.pkl")
        print(f"Training metrics: {metrics}")
    else:
        print("Error: Failed to train model")