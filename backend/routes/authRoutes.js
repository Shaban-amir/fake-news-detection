const express = require('express');
const bcrypt = require('bcrypt');
const passport = require('passport');
const jwt = require('jsonwebtoken');
const User = require('../models/user');
const SearchHistory = require('../models/searchHistory');
const authMiddleware = require('../middleware/auth');
const { registerUser, loginUser, verifyOTP, resendOTP } = require('../controllers/authentication');

const router = express.Router();

// Signup Route
router.post('/register', async (req, res) => {
  return registerUser(req, res);
});

// Login Route
router.post('/login', async (req, res) => {
  return loginUser(req, res);
});

// Verify OTP Route
router.post('/verify-otp', async (req, res) => {
  return verifyOTP(req, res);
});

// Resend OTP Route
router.post('/resend-otp', async (req, res) => {
  return resendOTP(req, res);
});

// Profile Route
router.get('/profile', authMiddleware.isAuthenticated, async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select('-password');
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }
    res.json(user);
  } catch (err) {
    res.status(500).json({ message: "Server error", error: err.message });
  }
});

// Google Auth Route - Updated to include prompt parameter
router.get('/google', passport.authenticate('google', { 
  scope: ['profile', 'email'],
  prompt: 'select_account' // Forces Google to show the account selector
}));

// Google Auth Callback - Updated with debugging log
router.get('/google/callback', passport.authenticate('google', { failureRedirect: '/' }), async (req, res) => {
  if (!req.user) {
    return res.status(401).json({ message: "Google authentication failed" });
  }

  // Generate JWT token for the user
  const token = jwt.sign({ id: req.user._id }, process.env.JWT_SECRET, { expiresIn: "1h" });

  // Log the authentication flow for debugging
  console.log("Google authentication successful, redirecting to dashboard");
  
  // Redirect to the dashboard with the token stored in localStorage
  res.redirect(`/dashboard.html?token=${token}`);
});

// Logout Route
router.get('/logout', (req, res) => {
  req.logout((err) => {
    if (err) return res.status(500).json({ message: "Error during logout", error: err.message });
    req.session.destroy();
    res.redirect('/');
  });
});

// Update user preferences
router.post('/update-preferences', authMiddleware.isAuthenticated, async (req, res) => {
  try {
    const { language, theme } = req.body;
    await User.findByIdAndUpdate(req.user.id, { preferences: { language, theme } });
    res.json({ message: "Preferences updated" });
  } catch (err) {
    res.status(500).json({ message: "Server error", error: err.message });
  }
});

// Delete Account Route
router.delete('/delete-user', authMiddleware.isAuthenticated, async (req, res) => {
  try {
    const userId = req.user.id;

    // Check if user exists
    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    // First, delete all search history records for this user
    await SearchHistory.deleteMany({ userId: userId });
    console.log(`User data deleted`);

    // Then delete the user
    await User.findByIdAndDelete(userId);

    // Clear session and logout
    req.logout((err) => {
      if (err) return res.status(500).json({ message: "Error during logout", error: err.message });
      req.session.destroy();
      res.json({ message: "User and all associated data deleted successfully" });
    });
  } catch (err) {
    console.error('Error deleting user');
    res.status(500).json({ message: "Server error", error: err.message });
  }
});

module.exports = router;