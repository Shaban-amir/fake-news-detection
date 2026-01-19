#!/usr/bin/env python3
"""
Fake News Detection - Dataset Saving Script
This script saves news articles to datasets for future training.
"""

import sys
import json
import os
import pandas as pd
import datetime
import hashlib
from typing import Dict, Any, Optional

# Directory for saving datasets
DATA_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'data')

# Ensure data directory exists
os.makedirs(DATA_DIR, exist_ok=True)

def sanitize_text(text: str) -> str:
    """
    Sanitize text for CSV storage
    
    Args:
        text: Input text
        
    Returns:
        Sanitized text
    """
    if not isinstance(text, str):
        return ""
        
    # Remove newlines, quotes, and other problematic characters
    text = text.replace('\n', ' ').replace('\r', ' ')
    text = text.replace('"', "'").replace(',', ';')
    
    # Truncate if too long (for dataset manageability)
    max_length = 5000  # Maximum characters to store
    if len(text) > max_length:
        text = text[:max_length] + "..."
        
    return text

def generate_unique_id(text: str) -> str:
    """
    Generate a unique ID for the article based on its content
    
    Args:
        text: Article text
        
    Returns:
        Unique ID hash
    """
    # Create SHA-256 hash of the text
    hash_obj = hashlib.sha256(text.encode('utf-8'))
    return hash_obj.hexdigest()[:16]  # Use first 16 chars of hash

def save_to_dataset(data: Dict[str, Any]) -> Dict[str, Any]:
    """
    Save article to the appropriate dataset
    
    Args:
        data: Dictionary with article data
        
    Returns:
        Status information
    """
    try:
        # Extract data
        text = data.get('text', '')
        is_fake = data.get('isFake', None)
        
        # If no text or label is missing, return error
        if not text or is_fake is None:
            return {
                'success': False,
                'error': 'Missing required data (text and isFake)'
            }
            
        # Generate unique ID for deduplication
        article_id = generate_unique_id(text)
        
        # Sanitize text for CSV storage
        sanitized_text = sanitize_text(text)
        
        # Prepare row data
        now = datetime.datetime.now().isoformat()
        row_data = {
            'id': article_id,
            'text': sanitized_text,
            'label': 1 if is_fake else 0,  # 1 for fake, 0 for real
            'source': data.get('source', 'unknown'),
            'collected_at': now
        }
        
        # Determine target file based on label
        target_file = os.path.join(DATA_DIR, 'collected_news.csv')
        
        # Check if file exists
        file_exists = os.path.exists(target_file)
        
        # If file exists, check if this article already exists to avoid duplicates
        if file_exists:
            try:
                existing_df = pd.read_csv(target_file)
                
                # Check if article ID already exists
                if 'id' in existing_df.columns and article_id in existing_df['id'].values:
                    return {
                        'success': False,
                        'duplicate': True,
                        'message': 'Article already exists in dataset'
                    }
            except Exception as e:
                # If there's an error reading the file, just log it and continue
                print(f"Warning: Error checking for duplicates: {str(e)}", file=sys.stderr)
        
        # Create DataFrame from row data
        df = pd.DataFrame([row_data])
        
        # Save to CSV (append if file exists, create if not)
        if file_exists:
            df.to_csv(target_file, mode='a', header=False, index=False)
        else:
            df.to_csv(target_file, index=False)
            
        return {
            'success': True,
            'file': os.path.basename(target_file),
            'article_id': article_id
        }
        
    except Exception as e:
        return {
            'success': False,
            'error': str(e)
        }

def main():
    """Main function for CLI usage"""
    # Check for input
    if len(sys.argv) < 2:
        print(json.dumps({
            "success": False,
            "error": "No input data provided"
        }))
        sys.exit(1)
    
    # Get input data from command line
    try:
        input_data = json.loads(sys.argv[1])
        
        # Save to dataset
        result = save_to_dataset(input_data)
        
        # Return JSON result
        print(json.dumps(result))
        
    except json.JSONDecodeError:
        print(json.dumps({
            "success": False,
            "error": "Invalid JSON input"
        }))
        sys.exit(1)
    except Exception as e:
        print(json.dumps({
            "success": False,
            "error": str(e)
        }))
        sys.exit(1)

if __name__ == "__main__":
    main()