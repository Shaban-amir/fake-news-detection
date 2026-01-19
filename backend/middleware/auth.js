const jwt = require('jsonwebtoken');
const User = require('../models/user');

// Add this to auth.js
// In auth.js - modify the isAuthenticated middleware
exports.isAuthenticated = async (req, res, next) => {
  try {
    // Get token from header
    const authHeader = req.headers.authorization;
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ message: 'No token, authorization denied' });
    }
    
    const token = authHeader.split(' ')[1];
    
    // Verify token
    try {
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      
      // Find user by id
      const user = await User.findById(decoded.id).select('-password');
      if (!user) {
        return res.status(401).json({ message: 'User not found' });
      }
      
      // Set user in request object - Include isAdmin property
      req.user = {
        id: user._id,
        name: user.name,
        email: user.email,
        isAdmin: user.isAdmin || false  // Make sure isAdmin is included
      };
      
      next();
    } catch (err) {
      console.error('Token verification error:', err);
      return res.status(401).json({ message: 'Token is not valid' });
    }
  } catch (err) {
    console.error('Auth Middleware Error:', err);
    res.status(500).json({ message: 'Server error' });
  }
};

// Optional authentication - doesn't require token but uses it if present
exports.optionalAuth = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      // Continue without authentication
      req.user = null;
      return next();
    }
    
    const token = authHeader.split(' ')[1];
    
    try {
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      const user = await User.findById(decoded.id).select('-password');
      
      if (user) {
        req.user = {
          id: user._id,
          name: user.name,
          email: user.email
        };
      } else {
        req.user = null;
      }
    } catch (err) {
      // Invalid token, but continue without authentication
      console.log('Optional auth - invalid token');
      req.user = null;
    }
    
    next();
  } catch (err) {
    req.user = null;
    next(); // Continue without authentication on error
  }
};