#!/usr/bin/env python3
"""
Fake News Detection - Dataset Loader
This script handles loading datasets in various formats from Kaggle and other sources.
"""

import os
import pandas as pd
import re
import logging
from typing import Tuple, List, Dict, Any, Optional, Union

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger('dataset_loader')

class DatasetLoader:
    """Handles loading and preprocessing various fake news dataset formats"""
    
    def __init__(self, data_dir: str):
        """
        Initialize the dataset loader
        
        Args:
            data_dir: Directory containing the dataset files
        """
        self.data_dir = data_dir
        # Create directory if it doesn't exist
        os.makedirs(data_dir, exist_ok=True)
        
    def detect_dataset_format(self) -> str:
        """
        Detect what type of dataset format is present in the directory
        
        Returns:
            str: Dataset format type ('separate', 'combined', 'kaggle', 'unknown')
        """
        files = os.listdir(self.data_dir)
        csv_files = [f for f in files if f.lower().endswith('.csv')]
        
        # No CSV files found
        if not csv_files:
            return 'unknown'
            
        # Look for separate fake/real files pattern
        fake_patterns = ['fake', 'false']
        real_patterns = ['real', 'true']
        
        has_fake = any(any(pattern in f.lower() for pattern in fake_patterns) for f in csv_files)
        has_real = any(any(pattern in f.lower() for pattern in real_patterns) for f in csv_files)
        
        if has_fake and has_real:
            logger.info("Detected separate fake/real files dataset format")
            return 'separate'
            
        # Check for combined format with label column
        for csv_file in csv_files:
            try:
                file_path = os.path.join(self.data_dir, csv_file)
                # Read just the header to check columns
                df_header = pd.read_csv(file_path, nrows=0)
                columns = [col.lower() for col in df_header.columns]
                
                # Look for label column indicating combined dataset
                if any(col in ['label', 'class', 'fake', 'real', 'is_fake', 'is_real'] for col in columns):
                    logger.info(f"Detected combined dataset format in {csv_file}")
                    return 'combined'
            except Exception as e:
                logger.warning(f"Error checking {csv_file}: {str(e)}")
        
        # If we have multiple CSV files but couldn't determine format
        if len(csv_files) > 0:
            logger.info("Found CSV files but couldn't determine specific format, will attempt auto-detection during loading")
            return 'unknown'
            
        return 'unknown'
    
    def find_best_files(self) -> Tuple[Optional[str], Optional[str]]:
        """
        Find the best files for fake and real news
        
        Returns:
            Tuple of (fake_file_path, real_file_path) or (None, None) if not found
        """
        files = os.listdir(self.data_dir)
        csv_files = [f for f in files if f.lower().endswith('.csv')]
        
        # If no CSV files, return None
        if not csv_files:
            return None, None
            
        # Look for files with 'fake' or 'false' in the name
        fake_file = None
        for f in csv_files:
            if 'fake' in f.lower() or 'false' in f.lower():
                fake_file = os.path.join(self.data_dir, f)
                break
                
        # Look for files with 'real' or 'true' in the name
        real_file = None
        for f in csv_files:
            if 'real' in f.lower() or 'true' in f.lower() or 'genuine' in f.lower():
                real_file = os.path.join(self.data_dir, f)
                break
                
        return fake_file, real_file
    
    def find_combined_file(self) -> Optional[str]:
        """
        Find a combined dataset file with labels
        
        Returns:
            Path to combined file or None if not found
        """
        files = os.listdir(self.data_dir)
        csv_files = [f for f in files if f.lower().endswith('.csv')]
        
        for csv_file in csv_files:
            try:
                file_path = os.path.join(self.data_dir, csv_file)
                # Read a few rows to check structure
                df_sample = pd.read_csv(file_path, nrows=5)
                columns = [col.lower() for col in df_sample.columns]
                
                # Check if file has label column
                if any(col in ['label', 'class', 'fake', 'real', 'is_fake', 'is_real'] for col in columns):
                    return file_path
            except Exception as e:
                logger.warning(f"Error checking {csv_file}: {str(e)}")
                
        return None
    
    def load_data(self) -> Tuple[pd.DataFrame, Dict[str, Any]]:
        """
        Load and preprocess the dataset based on auto-detection
        
        Returns:
            Tuple of (DataFrame with preprocessed data, metadata dict)
        """
        dataset_format = self.detect_dataset_format()
        metadata = {
            'format': dataset_format,
            'files_used': [],
            'record_count': 0,
            'fake_count': 0,
            'real_count': 0
        }
        
        if dataset_format == 'separate':
            return self._load_separate_files(metadata)
        elif dataset_format == 'combined':
            return self._load_combined_file(metadata)
        else:
            return self._load_auto_detect(metadata)
    
    def _load_separate_files(self, metadata: Dict[str, Any]) -> Tuple[pd.DataFrame, Dict[str, Any]]:
        """Load data from separate fake and real news files"""
        fake_file, real_file = self.find_best_files()
        
        if not fake_file or not real_file:
            logger.error("Could not find suitable fake/real news files")
            return pd.DataFrame(), metadata
            
        logger.info(f"Loading fake news from: {fake_file}")
        logger.info(f"Loading real news from: {real_file}")
        
        try:
            # Load fake news with encoding handling
            try:
                fake_df = pd.read_csv(fake_file)
            except UnicodeDecodeError:
                fake_df = pd.read_csv(fake_file, encoding='latin1')
                
            # Load real news with encoding handling
            try:
                real_df = pd.read_csv(real_file)
            except UnicodeDecodeError:
                real_df = pd.read_csv(real_file, encoding='latin1')
                
            # Add label column 
            fake_df['label'] = 1  # 1 for fake
            real_df['label'] = 0  # 0 for real
            
            # Identify text column in each dataset
            fake_text_col = self._identify_text_column(fake_df)
            real_text_col = self._identify_text_column(real_df)
            
            if not fake_text_col or not real_text_col:
                logger.error("Could not identify text columns in datasets")
                return pd.DataFrame(), metadata
                
            # Keep only text and label columns and rename text column to 'text'
            fake_df = fake_df[[fake_text_col, 'label']]
            fake_df.columns = ['text', 'label']
            
            real_df = real_df[[real_text_col, 'label']]
            real_df.columns = ['text', 'label']
            
            # Combine datasets
            df = pd.concat([fake_df, real_df], ignore_index=True)
            
            # Shuffle data
            df = df.sample(frac=1).reset_index(drop=True)
            
            # Update metadata
            metadata['files_used'] = [os.path.basename(fake_file), os.path.basename(real_file)]
            metadata['record_count'] = len(df)
            metadata['fake_count'] = len(fake_df)
            metadata['real_count'] = len(real_df)
            
            logger.info(f"Loaded {len(df)} records ({len(fake_df)} fake, {len(real_df)} real)")
            
            return df, metadata
            
        except Exception as e:
            logger.error(f"Error loading separate files: {str(e)}")
            return pd.DataFrame(), metadata
    
    def _load_combined_file(self, metadata: Dict[str, Any]) -> Tuple[pd.DataFrame, Dict[str, Any]]:
        """Load data from a combined file with labels"""
        combined_file = self.find_combined_file()
        
        if not combined_file:
            logger.error("Could not find suitable combined file with labels")
            return pd.DataFrame(), metadata
            
        logger.info(f"Loading combined dataset from: {combined_file}")
        
        try:
            # Load dataset with encoding handling
            try:
                df = pd.read_csv(combined_file)
            except UnicodeDecodeError:
                df = pd.read_csv(combined_file, encoding='latin1')
                
            # Identify text column
            text_col = self._identify_text_column(df)
            
            # Identify label column
            label_col = self._identify_label_column(df)
            
            if not text_col or not label_col:
                logger.error("Could not identify text or label columns in dataset")
                return pd.DataFrame(), metadata
                
            # Keep only text and label columns and rename
            df = df[[text_col, label_col]]
            df.columns = ['text', 'label']
            
            # Ensure label is binary (0 for real, 1 for fake)
            df = self._standardize_labels(df)
            
            # Shuffle data
            df = df.sample(frac=1).reset_index(drop=True)
            
            # Update metadata
            metadata['files_used'] = [os.path.basename(combined_file)]
            metadata['record_count'] = len(df)
            metadata['fake_count'] = len(df[df['label'] == 1])
            metadata['real_count'] = len(df[df['label'] == 0])
            
            logger.info(f"Loaded {len(df)} records ({metadata['fake_count']} fake, {metadata['real_count']} real)")
            
            return df, metadata
            
        except Exception as e:
            logger.error(f"Error loading combined file: {str(e)}")
            return pd.DataFrame(), metadata
    
    def _load_auto_detect(self, metadata: Dict[str, Any]) -> Tuple[pd.DataFrame, Dict[str, Any]]:
        """Try various loading strategies when format is unknown"""
        logger.info("Attempting auto-detection of dataset format...")
        
        # First try loading as separate files
        df, meta = self._load_separate_files(metadata)
        if not df.empty:
            return df, meta
            
        # Then try loading as combined file
        df, meta = self._load_combined_file(metadata)
        if not df.empty:
            return df, meta
            
        # As a last resort, try all CSV files as potential combined files
        files = [f for f in os.listdir(self.data_dir) if f.lower().endswith('.csv')]
        
        for file in files:
            try:
                file_path = os.path.join(self.data_dir, file)
                logger.info(f"Trying to load {file} as a dataset...")
                
                try:
                    df = pd.read_csv(file_path)
                except UnicodeDecodeError:
                    df = pd.read_csv(file_path, encoding='latin1')
                    
                # If file has at least 2 columns, try to interpret as text + label
                if len(df.columns) >= 2:
                    # Try to identify text and label columns
                    text_col = self._identify_text_column(df)
                    
                    # If we can identify a text column, use first numeric column as label
                    if text_col:
                        numeric_cols = df.select_dtypes(include=['number']).columns
                        
                        if len(numeric_cols) > 0:
                            label_col = numeric_cols[0]
                            
                            # Keep only these columns
                            df_subset = df[[text_col, label_col]].copy()
                            df_subset.columns = ['text', 'label']
                            
                            # Standardize labels to 0/1
                            df_subset = self._standardize_labels(df_subset)
                            
                            if len(df_subset) > 0 and df_subset['label'].nunique() >= 2:
                                # Update metadata
                                metadata['format'] = 'auto_detected'
                                metadata['files_used'] = [file]
                                metadata['record_count'] = len(df_subset)
                                metadata['fake_count'] = len(df_subset[df_subset['label'] == 1])
                                metadata['real_count'] = len(df_subset[df_subset['label'] == 0])
                                
                                logger.info(f"Auto-detected dataset in {file} with {len(df_subset)} records")
                                return df_subset, metadata
            except Exception as e:
                logger.warning(f"Error processing {file}: {str(e)}")
                
        logger.error("Could not auto-detect any usable dataset format")
        return pd.DataFrame(), metadata
    
    def _identify_text_column(self, df: pd.DataFrame) -> Optional[str]:
        """
        Identify the column containing news text
        
        Args:
            df: DataFrame to analyze
            
        Returns:
            Name of the column containing text, or None if not found
        """
        # First check for exact named 'text' column as it's most likely
        if 'text' in df.columns:
            return 'text'
            
        # List of common column names for text
        text_column_candidates = ['text', 'content', 'article', 'news', 'title', 'headline', 'body']
        
        # Check for exact column name matches
        for col in text_column_candidates:
            if col in df.columns or col.lower() in [c.lower() for c in df.columns]:
                # Find the actual column name (case-insensitive)
                for c in df.columns:
                    if c.lower() == col.lower():
                        return c
                        
        # If no exact match, look for columns containing these terms
        for col in df.columns:
            for candidate in text_column_candidates:
                if candidate in col.lower():
                    return col
                    
        # If still no match, use heuristics: look for the column with the longest string values
        string_columns = df.select_dtypes(include=['object']).columns
        if len(string_columns) > 0:
            max_length = 0
            longest_col = None
            
            for col in string_columns:
                # Sample the first 5 non-null values
                sample = df[col].dropna().head(5)
                if len(sample) > 0:
                    avg_length = sample.astype(str).apply(len).mean()
                    if avg_length > max_length:
                        max_length = avg_length
                        longest_col = col
                        
            if longest_col and max_length > 20:  # Threshold for a text column
                return longest_col
                
        # If first column is a string, it might be the text
        if len(df.columns) > 0 and pd.api.types.is_string_dtype(df[df.columns[0]]):
            return df.columns[0]
                
        # Default to the first string column
        if len(string_columns) > 0:
            return string_columns[0]
            
        return None
    
    def _identify_label_column(self, df: pd.DataFrame) -> Optional[str]:
        """
        Identify the column containing fake/real labels
        
        Args:
            df: DataFrame to analyze
            
        Returns:
            Name of the column containing labels, or None if not found
        """
        # List of common column names for labels
        label_candidates = ['label', 'class', 'fake', 'real', 'is_fake', 'is_real', 'true', 'false']
        
        # First check for exact column name matches
        for col in label_candidates:
            if col in df.columns or col.lower() in [c.lower() for c in df.columns]:
                # Find the actual column name (case-insensitive)
                for c in df.columns:
                    if c.lower() == col.lower():
                        return c
                        
        # If no exact match, look for columns containing these terms
        for col in df.columns:
            for candidate in label_candidates:
                if candidate in col.lower():
                    return col
                    
        # If still no match, look for binary/categorical columns with few unique values
        categorical_cols = []
        
        for col in df.columns:
            if pd.api.types.is_numeric_dtype(df[col]) or pd.api.types.is_categorical_dtype(df[col]):
                num_unique = df[col].nunique()
                if 1 < num_unique <= 5:  # A reasonable range for a label column
                    categorical_cols.append((col, num_unique))
                    
        # Sort by number of unique values (prefer binary columns)
        categorical_cols.sort(key=lambda x: x[1])
        
        if categorical_cols:
            return categorical_cols[0][0]
            
        return None
    
    def _standardize_labels(self, df: pd.DataFrame) -> pd.DataFrame:
        """
        Standardize labels to 0 (real) and 1 (fake)
        
        Args:
            df: DataFrame with 'text' and 'label' columns
            
        Returns:
            DataFrame with standardized labels
        """
        # Make a copy to avoid modifying original
        df = df.copy()
        
        # If already numeric with only 0 and 1, we're good
        if pd.api.types.is_numeric_dtype(df['label']) and set(df['label'].unique()).issubset({0, 1}):
            return df
            
        # Convert to string first to handle various data types
        df['label'] = df['label'].astype(str).str.lower()
        
        # Look for fake news indicators
        fake_indicators = ['fake', 'false', '1', 'yes', 'y', 'fake news']
        real_indicators = ['real', 'true', '0', 'no', 'n', 'legitimate', 'genuine']
        
        # Map to binary
        df['label'] = df['label'].apply(
            lambda x: 1 if any(ind in x for ind in fake_indicators) else (
                0 if any(ind in x for ind in real_indicators) else None
            )
        )
        
        # Drop rows with unmapped labels
        df = df.dropna(subset=['label'])
        
        # Ensure label is integer
        df['label'] = df['label'].astype(int)
        
        return df
        
    def save_new_data(self, text: str, label: int) -> bool:
        """
        Save new data to a dataset for future training
        
        Args:
            text: The news text
            label: The label (0 for real, 1 for fake)
            
        Returns:
            bool: True if saved successfully
        """
        try:
            # Define the file path for the new data
            new_data_file = os.path.join(self.data_dir, 'collected_news.csv')
            
            # Create DataFrame with new entry
            new_entry = pd.DataFrame({
                'text': [text],
                'label': [label],
                'timestamp': [pd.Timestamp.now()]
            })
            
            # If file exists, append; otherwise create new
            if os.path.exists(new_data_file):
                new_entry.to_csv(new_data_file, mode='a', header=False, index=False)
            else:
                new_entry.to_csv(new_data_file, index=False)
                
            logger.info(f"Saved new {'fake' if label == 1 else 'real'} news entry to {new_data_file}")
            return True
            
        except Exception as e:
            logger.error(f"Error saving new data: {str(e)}")
            return False

if __name__ == "__main__":
    # Example usage
    import argparse
    
    parser = argparse.ArgumentParser(description="Load and process fake news datasets")
    parser.add_argument('--data_dir', type=str, default='data', help="Directory containing datasets")
    args = parser.parse_args()
    
    loader = DatasetLoader(args.data_dir)
    df, metadata = loader.load_data()
    
    print("\nDataset Summary:")
    print(f"Format detected: {metadata['format']}")
    print(f"Files used: {', '.join(metadata['files_used'])}")
    print(f"Total records: {metadata['record_count']}")
    print(f"Fake news: {metadata['fake_count']}")
    print(f"Real news: {metadata['real_count']}")
    
    if not df.empty:
        print("\nSample data:")
        print(df.head())
    else:
        print("\nFailed to load any usable dataset.")