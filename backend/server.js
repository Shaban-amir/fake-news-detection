const express = require('express');
const session = require('express-session');
const mongoose = require('mongoose');
const dotenv = require('dotenv');
const path = require('path');
const fs = require('fs');
const passport = require('./config/passport');
const authRoutes = require('./routes/authRoutes');
const enhancedRoutes = require('./routes/enhancedRoutes');
const searchHistoryRoutes = require('./routes/searchHisRoutes');
const newsDetectionRoutes = require('./routes/newsDetectionRoutes');
const adminRoutes = require('./routes/adminRoutes');
const feedbackRoutes = require('./routes/feedbackRoutes');
const schedulerService = require('./services/schedulerService');
const crossVerificationService = require('./services/crossVerificationService');
const ensembleRoutes = require('./routes/ensembleRoutes');
const { loadModel } = require('./ml/detector');
const { initialize: initializeEnsemble } = require('./ml/ensemble');

dotenv.config();
require("dotenv").config();
// Ensure PYTHON_PATH is set
if (!process.env.PYTHON_PATH) {
  console.warn('PYTHON_PATH not set in environment variables, falling back to system defaults');
}

// Configure console logging - completely disable in production
if (process.env.NODE_ENV === 'production') {
  // Suppress all console output in production
  console.log = function() {};
  console.info = function() {};
  console.debug = function() {};
  
  // Keep only critical error logging
  const originalConsoleError = console.error;
  console.error = function() {
    const args = Array.from(arguments);
    const firstArg = args[0];
    
    if (typeof firstArg === 'string' && 
        (firstArg.includes('critical') || 
         firstArg.includes('fatal'))) {
      originalConsoleError.apply(console, args);
    }
  };
}

// Initialize Express App
const app = express();

// MongoDB Connection
mongoose.connect(process.env.MONGO_URI, {}).then(() => {
  if (process.env.NODE_ENV !== 'production') {
    console.log('MongoDB connected');
  }
}).catch(err => {
  if (process.env.NODE_ENV !== 'production') {
    console.log(err);
  }
});

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(
  session({
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
  })
);

app.use(passport.initialize());
app.use(passport.session());

// Static Files
app.use(express.static(path.join(__dirname, '../frontend/public')));

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/search', searchHistoryRoutes);
app.use('/api/news', newsDetectionRoutes);
app.use('/api/ensemble', ensembleRoutes);
app.use('/api/enhanced', enhancedRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/feedback', feedbackRoutes);

// Serve login page correctly
app.get('/login.html', (req, res) => {
  res.sendFile(path.join(__dirname, '../frontend/views/login.html'));
});

// Default Login Page
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, '../frontend/views/login.html'));
});

// Signup Page
app.get('/signup', (req, res) => {
  res.sendFile(path.join(__dirname, '../frontend/views/signup.html'));
});

// Dashboard Page
app.get('/dashboard.html', (req, res) => {
  res.sendFile(path.join(__dirname, '../frontend/views/dashboard.html'));
});

app.get('/verify-otp.html', (req, res) => {
  res.sendFile(path.join(__dirname, '../frontend/views/verify-otp.html'));
});

// Add this to your server.js where you define other routes
app.get('/admin-review.html', (req, res) => {
  res.sendFile(path.join(__dirname, '../frontend/views/admin-review.html'));
});

app.get('/model-monitor.html', (req, res) => {
  res.sendFile(path.join(__dirname, '../frontend/views/model-monitor.html'));
});

// Initialize ML models with enhanced checking for first-time setup
(async () => {
  try {
    console.log('Starting ML model initialization...');
    
    // Check model directory and list files
    const modelDir = path.join(__dirname, 'ml/model');
    if (fs.existsSync(modelDir)) {
      console.log('Model directory exists. Contents:');
      const files = fs.readdirSync(modelDir);
      console.log(files.join(', '));
      
      // Check if any model files exist
      const modelFiles = files.filter(file => file.endsWith('.pkl'));
      
      if (modelFiles.length === 0) {
        console.log('No model files found! System needs initial training.');
        console.log('Please run the training process before using the system:');
        console.log('1. Make sure your Fake.csv and True.csv files are in the data directory');
        console.log('2. Call the retrain endpoint: POST /api/admin/trigger-retraining');
      } else {
        console.log(`Found ${modelFiles.length} model files. System is ready for use.`);
        
        // Initialize legacy model (for backward compatibility)
        console.log('Initializing legacy ML model...');
        await loadModel();
        console.log('Legacy ML model initialized successfully');
        
        // Initialize new ensemble model
        console.log('Initializing ensemble ML model...');
        const ensembleResult = await initializeEnsemble();
        console.log('Ensemble ML model initialization result:', ensembleResult);
      }
    } else {
      console.log('Model directory does not exist! Creating it...');
      fs.mkdirSync(modelDir, { recursive: true });
      console.log('Please train the model before using the system.');
    }
  } catch (error) {
    console.error('Error initializing ML models:', error);
    console.error('Stack trace:', error.stack);
  }
})();

// Initialize sample data for active learning
if (process.env.ACTIVE_LEARNING_ENABLED === 'true') {
  try {
    console.log('Active learning enabled, initializing sample data...');
    const activeLearningService = require('./services/activeLearningService');
    activeLearningService.ensureSampleItems();
    console.log('Sample data initialization complete');
  } catch (error) {
    console.error('Error initializing sample data:', error);
    console.error('Stack trace:', error.stack);
  }
}

// Start Server
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  if (process.env.NODE_ENV !== 'production') {
    console.log(`Server running on port ${PORT}`);
  }
});