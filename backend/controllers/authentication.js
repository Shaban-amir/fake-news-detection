const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const User = require("../models/user.js");
const crypto = require('crypto');
const { sendVerificationEmail, sendOtpEmail } = require('../services/emailService');

// Generate JWT Token
const generateToken = (id) => {
  return jwt.sign({ id }, process.env.JWT_SECRET, { expiresIn: "30d" });
};

// Generate OTP
const generateOTP = () => {
  // Generate a 6-digit OTP
  return Math.floor(100000 + Math.random() * 900000).toString();
};

const isValidEmail = (email) => {
  // Update to accept any valid email format, not just Gmail
  const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
  return emailRegex.test(email);
};

// Function to validate email format (Gmail only)
//const isValidEmail = (email) => {
//  const emailRegex = /^[a-zA-Z0-9._%+-]+@gmail\.com$/;
 // return emailRegex.test(email);
//};

// Register a new user
const registerUser = async (req, res) => {
  const { name, email, password } = req.body;

  if (!name || !email || !password) {
    return res.status(400).json({ message: "Please fill all fields" });
  }

  if (!isValidEmail(email)) {
    return res.status(400).json({ message: "Invalid email format. Use a Gmail address." });
  }

  try {
    const userExists = await User.findOne({ email });
    if (userExists) {
      if (!userExists.isVerified) {
        return res.status(400).json({ 
          message: "You have already registered but not verified your email. Please check your inbox or request a new verification email." 
        });
      }
      return res.status(400).json({ message: "User already exists" });
    }

    // Generate OTP
    const otp = generateOTP();
    const hashedPassword = await bcrypt.hash(password, 10);
    
    // Create user with OTP
    const user = await User.create({ 
      name, 
      email, 
      password: hashedPassword,
      isVerified: false,
      otp,
      otpExpires: Date.now() + 10 * 60 * 1000 // 10 minutes
    });

    // Send OTP email
    const emailSent = await sendOtpEmail(email, otp, name);

    if (!emailSent) {
      // If email fails, still create the account but notify the user
      return res.status(201).json({
        _id: user.id,
        name: user.name,
        email: user.email,
        isVerified: false,
        message: "Account created, but we couldn't send the OTP email. Please contact support."
      });
    }

    res.status(201).json({
      _id: user.id,
      name: user.name,
      email: user.email,
      isVerified: false,
      message: "Account created successfully! Please check your email for your OTP code."
    });

  } catch (error) {
    res.status(500).json({ message: "Server error", error: error.message });
  }
};

// User login
const loginUser = async (req, res) => {
  const { email, password } = req.body;

  if (!isValidEmail(email)) {
    return res.status(400).json({ message: "Invalid email format. Use a Gmail address." });
  }

  try {
    const user = await User.findOne({ email });
    
    if (!user) {
      return res.status(400).json({ message: "Invalid credentials" });
    }
    
    // Check if user is verified
    if (!user.isVerified) {
      // Generate a new OTP for login attempt
      const otp = generateOTP();
      user.otp = otp;
      user.otpExpires = Date.now() + 10 * 60 * 1000; // 10 minutes
      await user.save();
      
      // Send OTP email
      await sendOtpEmail(email, otp, user.name);
      
      return res.status(401).json({ 
        message: "Account not verified. We've sent a new OTP to your email.",
        requiresOTP: true,
        email: user.email
      });
    }

    if (await bcrypt.compare(password, user.password)) {
      res.json({
        _id: user.id,
        name: user.name,
        email: user.email,
        token: generateToken(user.id),
      });
    } else {
      res.status(400).json({ message: "Invalid credentials" });
    }
  } catch (error) {
    res.status(500).json({ message: "Server error", error: error.message });
  }
};

// Verify OTP
const verifyOTP = async (req, res) => {
  const { email, otp } = req.body;
  
  if (!email || !otp) {
    return res.status(400).json({ message: "Email and OTP are required" });
  }
  
  try {
    const user = await User.findOne({ 
      email,
      otp,
      otpExpires: { $gt: Date.now() }
    });
    
    if (!user) {
      return res.status(400).json({ 
        message: "Invalid or expired OTP. Please request a new OTP." 
      });
    }
    
    // Mark user as verified and remove OTP
    user.isVerified = true;
    user.otp = undefined;
    user.otpExpires = undefined;
    await user.save();
    
    // Generate token for auto-login
    const token = generateToken(user.id);
    
    res.json({
      _id: user.id,
      name: user.name,
      email: user.email,
      token,
      message: "Email verified successfully!"
    });
    
  } catch (error) {
    console.error('OTP verification error:', error);
    res.status(500).json({ message: "Server error", error: error.message });
  }
};

// Resend OTP
const resendOTP = async (req, res) => {
  const { email } = req.body;
  
  if (!email || !isValidEmail(email)) {
    return res.status(400).json({ message: "Please provide a valid Gmail address" });
  }
  
  try {
    const user = await User.findOne({ email });
    
    if (!user) {
      // Don't reveal that the user doesn't exist for security
      return res.status(200).json({ 
        message: "If your account exists, an OTP has been sent." 
      });
    }
    
    if (user.isVerified) {
      return res.status(400).json({ message: "This email is already verified. Please login." });
    }
    
    // Generate new OTP
    const otp = generateOTP();
    user.otp = otp;
    user.otpExpires = Date.now() + 10 * 60 * 1000; // 10 minutes
    await user.save();
    
    // Send OTP email
    await sendOtpEmail(email, otp, user.name);
    
    res.status(200).json({ 
      message: "New OTP has been sent. Please check your inbox." 
    });
    
  } catch (error) {
    console.error('Resend OTP error:', error);
    res.status(500).json({ message: "Server error", error: error.message });
  }
};

module.exports = { 
  registerUser, 
  loginUser, 
  verifyOTP, 
  resendOTP 
};