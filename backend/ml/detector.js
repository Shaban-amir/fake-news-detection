const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

// Initialize model status
let modelReady = false;

// Initialize model (check if Python files exist)
async function loadModel() {
    try {
        // Check if the Python prediction script exists
        const pythonScriptPath = path.join(__dirname, 'model', 'predict.py');
        const modelPath = path.join(__dirname, 'model', 'model.pkl');
        const vectorizerPath = path.join(__dirname, 'model', 'vectorizer.pkl');
        
        if (!fs.existsSync(pythonScriptPath)) {
            console.error('Python script not found');
            return false;
        }
        
        if (!fs.existsSync(modelPath)) {
            console.error('Model file not found');
            return false;
        }
        
        if (!fs.existsSync(vectorizerPath)) {
            console.error('Vectorizer file not found');
            return false;
        }
        
        // Test Python script by calling it with a simple input
        try {
            await detectFakeNewsPython("Test message");
            modelReady = true;
            console.log('Fake news detection model ready');
            return true;
        } catch (error) {
            console.error('Python script test failed');
            return false;
        }
    } catch (error) {
        console.error('Error loading model');
        return false;
    }
}

// Main function to detect fake news
async function detectFakeNews(text) {
    if (!modelReady) {
        console.log('Model not ready, attempting to load...');
        const loaded = await loadModel();
        if (!loaded) {
            throw new Error('Model not available');
        }
    }

    try {
        // Use the Python script for prediction
        const result = await detectFakeNewsPython(text);
        return result;
    } catch (error) {
        console.error('Error in fake news detection');
        throw new Error('Failed to process news content');
    }
}

// Implementation using Python child process
function detectFakeNewsPython(text) {
    return new Promise((resolve, reject) => {
        // Create a Python process
        const pythonPath = process.env.PYTHON_PATH || 'python3'; // Use environment variable if set
        const scriptPath = path.join(__dirname, 'model', 'predict.py');
        
        const pythonProcess = spawn(pythonPath, [scriptPath, text]);
        
        let result = '';
        let errorOutput = '';
        
        // Collect data from Python script
        pythonProcess.stdout.on('data', (data) => {
            result += data.toString();
        });
        
        // Handle errors
        pythonProcess.stderr.on('data', (data) => {
            errorOutput += data.toString();
        });
        
        // Process completed
        pythonProcess.on('close', (code) => {
            if (code !== 0) {
                reject(new Error(`Python process exited with code ${code}`));
                return;
            }
            
            try {
                const prediction = JSON.parse(result);
                resolve(prediction);
            } catch (e) {
                reject(new Error(`Invalid result from Python script`));
            }
        });
    });
}

module.exports = {
    loadModel,
    detectFakeNews
};