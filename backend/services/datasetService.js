// backend/services/datasetService.js
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const UserFeedback = require('../models/userFeedback');

// Path to dataset directory
const DATA_DIR = path.join(__dirname, '../data/active_learning');
const MAIN_DATA_DIR = path.join(__dirname, '../data');

// Ensure data directory exists
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

/**
 * Calculate similarity between two text strings using Jaccard similarity
 */
function calculateSimilarity(text1, text2) {
    try {
        // Simple Jaccard similarity for basic implementation
        const words1 = new Set(text1.toLowerCase().split(/\W+/).filter(w => w.length > 3));
        const words2 = new Set(text2.toLowerCase().split(/\W+/).filter(w => w.length > 3));
        
        // Calculate intersection and union sizes
        const intersection = [...words1].filter(word => words2.has(word));
        const union = new Set([...words1, ...words2]);
        
        return intersection.length / union.size;
    } catch (error) {
        console.error('Error calculating similarity:', error);
        return 0;
    }
}

// Helper function to escape regex special characters
function escapeRegExp(string) {
  return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Helper function to count entries in both JSON files
function countEntriesInFiles() {
  let count = 0;
  
  try {
    // Count fake news entries
    const fakeFilePath = path.join(DATA_DIR, 'new_fake.json');
    if (fs.existsSync(fakeFilePath)) {
      const fakeEntries = JSON.parse(fs.readFileSync(fakeFilePath, 'utf8'));
      count += fakeEntries.length;
    }
    
    // Count real news entries
    const realFilePath = path.join(DATA_DIR, 'new_real.json');
    if (fs.existsSync(realFilePath)) {
      const realEntries = JSON.parse(fs.readFileSync(realFilePath, 'utf8'));
      count += realEntries.length;
    }
  } catch (error) {
    console.error('Error counting entries:', error);
  }
  
  return count;
}

// Save verified feedback to dataset
async function queueForTrainingDataset(feedback) {
  try {
    // Create a dataset entry
    const datasetEntry = {
      id: feedback._id.toString(),
      content: feedback.newsContent,
      label: feedback.expertVerdict || feedback.userVerdict || feedback.consensusVerdict,
      timestamp: new Date().toISOString(),
      source: 'user_feedback',
      verified: !!(feedback.expertVerdict || feedback.consensusVerdict)
    };
    
    // Validate the label - must be 'Fake' or 'Real'
    if (datasetEntry.label !== 'Fake' && datasetEntry.label !== 'Real') {
      console.log(`Invalid label "${datasetEntry.label}" for entry ID ${datasetEntry.id}, skipping`);
      return false;
    }
    
    // Determine dataset file
    const filename = datasetEntry.label.toLowerCase() === 'fake' ? 'new_fake.json' : 'new_real.json';
    const filePath = path.join(DATA_DIR, filename);
    
    // Ensure the directory exists
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      console.log(`Created directory: ${DATA_DIR}`);
    }
    
    // Append to file
    let entries = [];
    if (fs.existsSync(filePath)) {
      try {
        const fileContent = fs.readFileSync(filePath, 'utf8');
        entries = JSON.parse(fileContent);
        // Check if this ID already exists
        const existingIndex = entries.findIndex(entry => entry.id === datasetEntry.id);
        if (existingIndex >= 0) {
          entries[existingIndex] = datasetEntry; // Update if exists
          console.log(`Updated existing entry with ID ${datasetEntry.id} in ${filename}`);
        } else {
          entries.push(datasetEntry); // Add if new
          console.log(`Added new entry with ID ${datasetEntry.id} to ${filename}`);
        }
      } catch (parseError) {
        console.error(`Error parsing ${filename}:`, parseError);
        entries = [datasetEntry]; // Reset if corrupted
      }
    } else {
      entries = [datasetEntry];
      console.log(`Created new file ${filename} with entry ID ${datasetEntry.id}`);
    }
    
    fs.writeFileSync(filePath, JSON.stringify(entries, null, 2));
    
    console.log(`Added entry to ${filename}`);
    
    // Check if this is the same content as any items that might have been previously misclassified
    const oppositeFileName = datasetEntry.label.toLowerCase() === 'fake' ? 'new_real.json' : 'new_fake.json';
    const oppositeFilePath = path.join(DATA_DIR, oppositeFileName);
    
    // Check if the content exists in the opposite classification and remove it
    if (fs.existsSync(oppositeFilePath)) {
      try {
        const oppositeContent = fs.readFileSync(oppositeFilePath, 'utf8');
        const oppositeEntries = JSON.parse(oppositeContent);
        
        // Use semantic similarity instead of simple text matching
        const similarityThreshold = 0.6; // Adjust as needed
        const similarEntries = oppositeEntries.filter(entry => {
            return calculateSimilarity(datasetEntry.content, entry.content) > similarityThreshold;
        });
        
        if (similarEntries.length > 0) {
          console.log(`Found ${similarEntries.length} conflicting entries in ${oppositeFileName}`);
          
          // Remove conflicting entries
          const newOppositeEntries = oppositeEntries.filter(entry => {
            return calculateSimilarity(datasetEntry.content, entry.content) <= similarityThreshold;
          });
          
          // Write back the filtered list
          fs.writeFileSync(oppositeFilePath, JSON.stringify(newOppositeEntries, null, 2));
          console.log(`Removed conflicting entries from ${oppositeFileName}`);
        }
      } catch (error) {
        console.error(`Error checking for conflicts in ${oppositeFileName}:`, error);
      }
    }
    
    // Check if we should retrain model (e.g., every few new entries)
    const threshold = parseInt(process.env.MODEL_RETRAIN_THRESHOLD) || 5; 
    
    // Count all entries in both files
    const totalEntries = countEntriesInFiles();
    console.log(`Total entries in training files: ${totalEntries}`);
    
    if (totalEntries % threshold === 0 && totalEntries > 0) {
      console.log(`Reached ${totalEntries} entries, scheduling model retraining`);
      scheduleModelRetraining();
    } else {
      // Force retraining for expert-verified feedback
      if (feedback.expertVerdict) {
        console.log(`Expert-verified feedback received, scheduling immediate retraining`);
        scheduleModelRetraining(true);
      }
    }
    
    return true;
  } catch (error) {
    console.error('Error saving to dataset:', error);
    return false;
  }
}

// Schedule model retraining
function scheduleModelRetraining(immediate = false) {
  console.log(`Scheduling model retraining (immediate: ${immediate})...`);
  
  // Simple implementation that triggers retraining after a delay
  const delay = immediate ? 1000 : 10000; // 1 second or 10 seconds
  setTimeout(() => {
    triggerModelRetraining();
  }, delay);
}

// Trigger the actual retraining process using the ensemble model
function triggerModelRetraining() {
  try {
    if (process.env.ACTIVE_LEARNING_ENABLED !== 'true') {
      console.log('Active learning disabled, skipping retraining');
      return false;
    }
    
    console.log('Starting ensemble model retraining...');
    
    // Path to model directory
    const MODEL_DIR = path.join(__dirname, '../ml/model');
    
    // Prepare the dataset files
    const datasetPrepared = prepareTrainingData();
    if (!datasetPrepared) {
      console.error('Failed to prepare training data, aborting retraining');
      return false;
    }
    
    // Remove all existing model files to ensure clean state
    const modelFiles = fs.readdirSync(MODEL_DIR).filter(file => file.endsWith('.pkl'));
    modelFiles.forEach(file => {
      const filePath = path.join(MODEL_DIR, file);
      fs.unlinkSync(filePath);
      console.log(`Removed old model file: ${file}`);
    });
    
    // Path to the ensemble model script
    const scriptPath = path.join(MODEL_DIR, 'ensemble_model.py');
    
    // Check if the script exists
    if (!fs.existsSync(scriptPath)) {
      console.error(`Ensemble model script not found at: ${scriptPath}`);
      // Try alternative script
      const alternativeScript = path.join(MODEL_DIR, 'ensemble_model_train.ipynb');
      if (fs.existsSync(alternativeScript)) {
        console.log(`Using alternative script: ${alternativeScript}`);
        return runNotebookTraining(alternativeScript);
      }
      return false;
    }
    
    // Try multiple Python command possibilities
    const pythonCommands = process.platform === 'win32' 
      ? ['python', 'py', 'C:\\Python313\\python.exe', 'C:\\Python310\\python.exe', 'C:\\Python39\\python.exe'] 
      : ['python3', 'python'];
    
    // Add potential custom Python paths
    if (process.env.PYTHON_PATH) {
      pythonCommands.unshift(process.env.PYTHON_PATH);
    }
    
    let pythonFound = false;
    
    for (const cmd of pythonCommands) {
      try {
        console.log(`Trying Python command: ${cmd}`);
        // Test if command exists
        const testResult = require('child_process').spawnSync(cmd, ['--version']);
        if (testResult.status === 0) {
          pythonFound = true;
          console.log(`Found working Python command: ${cmd}`);
          
          // Create a child process to run the retraining
          const trainingProcess = spawn(cmd, [
            scriptPath,
            '--data_dir', MAIN_DATA_DIR,
            '--model_dir', MODEL_DIR
          ]);
          
          let outputData = '';
          let errorData = '';
          
          trainingProcess.stdout.on('data', (data) => {
            outputData += data.toString();
            console.log(`Training output: ${data}`);
          });
          
          trainingProcess.stderr.on('data', (data) => {
            errorData += data.toString();
            console.error(`Training error: ${data}`);
          });
          
          trainingProcess.on('close', (code) => {
            if (code === 0) {
              console.log('Ensemble model retraining completed successfully');
              // Update the production model
              updateProductionModel();
            } else {
              console.error(`Ensemble model retraining failed with code ${code}`);
              console.error(errorData);
              
              // Try with ensemble_predict as fallback
              console.log('Attempting to use ensemble_predict.py as fallback...');
              tryFallbackScript();
            }
          });
          
          break; // Exit the loop when a working Python command is found
        }
      } catch (error) {
        console.error(`Error testing Python command ${cmd}:`, error);
      }
    }
    
    if (!pythonFound) {
      console.error('No working Python command found. Please ensure Python is installed and in your PATH.');
      return false;
    }
    
    return true;
  } catch (error) {
    console.error('Error triggering retraining:', error);
    return false;
  }
}

// Prepare training data in correct format
function prepareTrainingData() {
  try {
    console.log('Preparing training data from original datasets and feedback');
    
    // Path to original files
    const fakeCSVPath = path.join(MAIN_DATA_DIR, 'Fake.csv');
    const trueCSVPath = path.join(MAIN_DATA_DIR, 'True.csv');
    
    // Create temporary files for training (to avoid modifying originals)
    const tempFakePath = path.join(MAIN_DATA_DIR, 'temp_fake.csv');
    const tempTruePath = path.join(MAIN_DATA_DIR, 'temp_true.csv');
    
    // Copy original files to temp files
    if (fs.existsSync(fakeCSVPath)) {
      fs.copyFileSync(fakeCSVPath, tempFakePath);
      console.log('Copied Fake.csv to temporary file');
    } else {
      console.log('Fake.csv does not exist - cannot prepare training data');
      return false;
    }
    
    if (fs.existsSync(trueCSVPath)) {
      fs.copyFileSync(trueCSVPath, tempTruePath);
      console.log('Copied True.csv to temporary file');
    } else {
      console.log('True.csv does not exist - cannot prepare training data');
      return false;
    }
    
    // Read headers from CSV files
    let fakeCSVHeader = '';
    let trueCSVHeader = '';
    
    if (fs.existsSync(tempFakePath)) {
      const fakeCSVContent = fs.readFileSync(tempFakePath, 'utf8');
      const lines = fakeCSVContent.split('\n');
      if (lines.length > 0) {
        fakeCSVHeader = lines[0];
        console.log('Fake CSV header:', fakeCSVHeader);
      }
    }
    
    if (fs.existsSync(tempTruePath)) {
      const trueCSVContent = fs.readFileSync(tempTruePath, 'utf8');
      const lines = trueCSVContent.split('\n');
      if (lines.length > 0) {
        trueCSVHeader = lines[0];
        console.log('True CSV header:', trueCSVHeader);
      }
    }
    
    // Append feedback data from JSON files
    const fakeJSONPath = path.join(DATA_DIR, 'new_fake.json');
    const realJSONPath = path.join(DATA_DIR, 'new_real.json');
    
    let fakeItems = [];
    let realItems = [];
    
    // Read the JSON files if they exist
    if (fs.existsSync(fakeJSONPath)) {
      try {
        fakeItems = JSON.parse(fs.readFileSync(fakeJSONPath, 'utf8'));
        console.log(`Loaded ${fakeItems.length} fake news items from JSON`);
      } catch (error) {
        console.error(`Error reading fake news JSON: ${error}`);
      }
    }
    
    if (fs.existsSync(realJSONPath)) {
      try {
        realItems = JSON.parse(fs.readFileSync(realJSONPath, 'utf8'));
        console.log(`Loaded ${realItems.length} real news items from JSON`);
      } catch (error) {
        console.error(`Error reading real news JSON: ${error}`);
      }
    }
    
    // Process and append fake news items
    if (fakeItems.length > 0) {
      let fakeCSV = '';
      
      for (const item of fakeItems) {
        const content = item.content || '';
        
        // Clean the text for CSV
        const title = content.substring(0, 50).replace(/"/g, "'").replace(/,/g, ";").replace(/\n/g, " ");
        const text = content.replace(/"/g, "'").replace(/,/g, ";").replace(/\n/g, " ");
        
        // Format according to your CSV structure (adjust based on your CSV format)
        if (fakeCSVHeader.includes('title') && fakeCSVHeader.includes('text')) {
          fakeCSV += `"${title}","${text}","News","${new Date().toISOString().split('T')[0]}"\n`;
        } else {
          fakeCSV += `"${text}"\n`;
        }
      }
      
      // Append to temp file
      fs.appendFileSync(tempFakePath, fakeCSV);
      console.log(`Appended ${fakeItems.length} entries to temporary Fake CSV`);
      
      // Update the original dataset with the new items
      fs.copyFileSync(tempFakePath, fakeCSVPath);
      console.log(`Updated original Fake.csv with new data (now includes feedback)`);
    }
    
    // Process and append real news items
    if (realItems.length > 0) {
      let realCSV = '';
      
      for (const item of realItems) {
        const content = item.content || '';
        
        // Clean the text for CSV
        const title = content.substring(0, 50).replace(/"/g, "'").replace(/,/g, ";").replace(/\n/g, " ");
        const text = content.replace(/"/g, "'").replace(/,/g, ";").replace(/\n/g, " ");
        
        // Format according to your CSV structure
        if (trueCSVHeader.includes('title') && trueCSVHeader.includes('text')) {
          realCSV += `"${title}","${text}","News","${new Date().toISOString().split('T')[0]}"\n`;
        } else {
          realCSV += `"${text}"\n`;
        }
      }
      
      // Append to temp file
      fs.appendFileSync(tempTruePath, realCSV);
      console.log(`Appended ${realItems.length} entries to temporary True CSV`);
      
      // Update the original dataset with the new items
      fs.copyFileSync(tempTruePath, trueCSVPath);
      console.log(`Updated original True.csv with new data (now includes feedback)`);
    }
    
    // Clean up temporary files
    if (fs.existsSync(tempFakePath)) {
      fs.unlinkSync(tempFakePath);
      console.log('Removed temporary fake CSV file');
    }
    
    if (fs.existsSync(tempTruePath)) {
      fs.unlinkSync(tempTruePath);
      console.log('Removed temporary true CSV file');
    }
    
    return true;
  } catch (error) {
    console.error(`Error preparing training data: ${error}`);
    return false;
  }
}

// Try to run a Jupyter notebook for training
function runNotebookTraining(notebookPath) {
  try {
    console.log(`Attempting to run notebook: ${notebookPath}`);
    
    // First try to use nbconvert to convert notebook to Python script
    const convertProcess = spawn('jupyter', [
      'nbconvert',
      '--to', 'python',
      notebookPath
    ]);
    
    convertProcess.on('close', (code) => {
      if (code === 0) {
        // Successfully converted, now run the Python script
        const scriptPath = notebookPath.replace('.ipynb', '.py');
        console.log(`Notebook converted to Python script: ${scriptPath}`);
        
        if (fs.existsSync(scriptPath)) {
          runPythonScript(scriptPath);
        } else {
          console.error(`Converted script not found at ${scriptPath}`);
          tryFallbackScript();
        }
      } else {
        console.error(`Failed to convert notebook, error code: ${code}`);
        // Try running the notebook directly with papermill if available
        runNotebookDirectly(notebookPath);
      }
    });
    
    return true;
  } catch (error) {
    console.error(`Error running notebook training: ${error}`);
    tryFallbackScript();
    return false;
  }
}

// Run a notebook directly using papermill if available
function runNotebookDirectly(notebookPath) {
  try {
    console.log(`Attempting to run notebook directly: ${notebookPath}`);
    
    // Try using papermill to execute the notebook
    const papermillProcess = spawn('papermill', [
      notebookPath,
      notebookPath.replace('.ipynb', '_output.ipynb')
    ]);
    
    papermillProcess.stdout.on('data', (data) => {
      console.log(`Notebook output: ${data}`);
    });
    
    papermillProcess.stderr.on('data', (data) => {
      console.error(`Notebook error: ${data}`);
    });
    
    papermillProcess.on('close', (code) => {
      if (code === 0) {
        console.log('Notebook executed successfully');
        updateProductionModel();
      } else {
        console.error(`Notebook execution failed with code ${code}`);
        tryFallbackScript();
      }
    });
    
    return true;
  } catch (error) {
    console.error(`Error running notebook directly: ${error}`);
    tryFallbackScript();
    return false;
  }
}

// Run a Python script for training
function runPythonScript(scriptPath) {
  try {
    console.log(`Running Python script: ${scriptPath}`);
    
    // Try multiple Python commands
    const pythonCommands = ['python', 'python3', 'py'];
    if (process.env.PYTHON_PATH) {
      pythonCommands.unshift(process.env.PYTHON_PATH);
    }
    
    // Try each command until one works
    for (const cmd of pythonCommands) {
      try {
        const testResult = require('child_process').spawnSync(cmd, ['--version']);
        if (testResult.status === 0) {
          // Command works, use it to run the script
          console.log(`Using Python command: ${cmd}`);
          
          const pythonProcess = spawn(cmd, [scriptPath]);
          
          pythonProcess.stdout.on('data', (data) => {
            console.log(`Script output: ${data}`);
          });
          
          pythonProcess.stderr.on('data', (data) => {
            console.error(`Script error: ${data}`);
          });
          
          pythonProcess.on('close', (code) => {
            if (code === 0) {
              console.log('Script execution successful');
              updateProductionModel();
            } else {
              console.error(`Script execution failed with code ${code}`);
              tryFallbackScript();
            }
          });
          
          return true;
        }
      } catch (error) {
        console.error(`Error with Python command ${cmd}: ${error}`);
      }
    }
    
    console.error('No working Python command found');
    return false;
  } catch (error) {
    console.error(`Error running Python script: ${error}`);
    return false;
  }
}

// Try a fallback script if the main one fails
function tryFallbackScript() {
  try {
    const MODEL_DIR = path.join(__dirname, '../ml/model');
    const fallbackScripts = [
      path.join(MODEL_DIR, 'ensemble_predict.py'),
      path.join(MODEL_DIR, 'extract_patterns.py')
    ];
    
    // Find the first script that exists
    let scriptPath = null;
    for (const script of fallbackScripts) {
      if (fs.existsSync(script)) {
        scriptPath = script;
        break;
      }
    }
    
    if (!scriptPath) {
      console.error('No fallback scripts found');
      return false;
    }
    
    console.log(`Using fallback script: ${scriptPath}`);
    
    // Find a working Python command
    const pythonCommands = ['python', 'python3', 'py'];
    if (process.env.PYTHON_PATH) {
      pythonCommands.unshift(process.env.PYTHON_PATH);
    }
    
    for (const cmd of pythonCommands) {
      try {
        const testResult = require('child_process').spawnSync(cmd, ['--version']);
        if (testResult.status === 0) {
          const fallbackProcess = spawn(cmd, [
            scriptPath,
            JSON.stringify({
              task: 'retrain',
              dataDir: DATA_DIR,
              modelDir: path.join(__dirname, '../ml/model')
            })
          ]);
          
          fallbackProcess.stdout.on('data', (data) => {
            console.log(`Fallback output: ${data}`);
          });
          
          fallbackProcess.stderr.on('data', (data) => {
            console.error(`Fallback error: ${data}`);
          });
          
          fallbackProcess.on('close', (code) => {
            if (code === 0) {
              console.log('Fallback retraining completed successfully');
              updateProductionModel();
            } else {
              console.error(`Fallback retraining failed with code ${code}`);
            }
          });
          
          return true;
        }
      } catch (error) {
        console.error(`Error with fallback Python command ${cmd}:`, error);
      }
    }
    
    return false;
  } catch (error) {
    console.error('Error in fallback script:', error);
    return false;
  }
}

// Update the production model
function updateProductionModel() {
  // Implement logic to load the new model for production use
  console.log('Updating production model...');
  
  try {
    // Force the ensemble.js module to reload the models
    const ensemble = require('../ml/ensemble');
    if (typeof ensemble.reloadModels === 'function') {
      ensemble.reloadModels();
      console.log('Ensemble models reloaded successfully');
    } else {
      console.log('No explicit reload method available. Models will be reloaded on next request.');
    }
    
    console.log('Production model updated successfully. The system is now using the retrained model.');
  } catch (error) {
    console.error('Error updating production model:', error);
  }
}

// Add user-checked news to the active learning collection
async function addNewsToActiveLearning(searchHistory) {
  try {
    // First check if this news content already exists in the UserFeedback collection
    // Use more robust content matching
    const existingFeedback = await UserFeedback.findOne({
      $or: [
        // Exact match on content
        { newsContent: searchHistory.searchQuery },
        // Match on source item ID
        { 'metadata.sourceItemId': searchHistory._id },
        // Match on content similarity (first 100 chars)
        { newsContent: { $regex: new RegExp('^' + escapeRegExp(searchHistory.searchQuery.substring(0, 100)), 'i') } }
      ]
    });
    
    if (existingFeedback) {
      console.log(`Similar news content already exists in UserFeedback (ID: ${existingFeedback._id})`);
      return existingFeedback;
    }
    
    // Create new feedback entry with default userVerdict of "Unsure"
    const feedback = new UserFeedback({
      userId: searchHistory.userId,
      newsContent: searchHistory.searchQuery,
      modelVerdict: searchHistory.result === 'Fake' ? 'Fake' : 'Real',
      userVerdict: 'Unsure', // To be updated by user during active learning
      confidence: searchHistory.confidence,
      status: 'Pending',
      metadata: {
        browser: searchHistory.metadata?.browser || '',
        platform: searchHistory.metadata?.platform || '',
        timestamp: new Date(),
        sourceItemId: searchHistory._id
      }
    });
    
    await feedback.save();
    console.log(`Created new UserFeedback entry (ID: ${feedback._id}) for active learning`);
    return feedback;
  } catch (error) {
    console.error('Error adding news to active learning:', error);
    return null;
  }
}

module.exports = {
  queueForTrainingDataset,
  scheduleModelRetraining,
  triggerModelRetraining,
  addNewsToActiveLearning
};