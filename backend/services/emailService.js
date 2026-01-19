const nodemailer = require('nodemailer');

// Create a test transporter for development
// For production, use your actual email service
const transporter = nodemailer.createTransport({
  host: 'smtp.gmail.com',
  port: 587,
  secure: false,
  auth: {
    user: process.env.EMAIL_USER || 'youremail@gmail.com', // your email
    pass: process.env.EMAIL_PASSWORD || 'yourpassword' // your email password or app password
  },
  tls: {
    rejectUnauthorized: false // Only use this for development
  }
});

// Send verification email
const sendVerificationEmail = async (email, token, name) => {
  try {
    const baseUrl = process.env.BASE_URL || 'http://localhost:5000';
    const verificationUrl = `${baseUrl}/api/auth/verify/${token}`;
    
    const mailOptions = {
      from: process.env.EMAIL_USER || 'Fake News Detection <youremail@gmail.com>',
      to: email,
      subject: 'Verify Your Email - Fake News Detection System',
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #eee; border-radius: 10px; background-color: #f9f9f9;">
          <div style="text-align: center; margin-bottom: 20px;">
            <h2 style="color: #007bff;">Fake News Detection System</h2>
          </div>
          <div style="padding: 20px; background-color: white; border-radius: 5px; box-shadow: 0 2px 5px rgba(0,0,0,0.1);">
            <h3>Hello ${name},</h3>
            <p>Thank you for registering with the Fake News Detection System. To complete your registration, please verify your email address by clicking the button below:</p>
            <div style="text-align: center; margin: 30px 0;">
              <a href="${verificationUrl}" style="background-color: #007bff; color: white; padding: 12px 25px; text-decoration: none; border-radius: 5px; font-weight: bold;">Verify Email Address</a>
            </div>
            <p>If the button doesn't work, you can also copy and paste the following link into your browser:</p>
            <p style="word-break: break-all; background-color: #f5f5f5; padding: 10px; border-radius: 5px;">${verificationUrl}</p>
            <p>This verification link will expire in 24 hours.</p>
            <p>If you did not create an account, please ignore this email.</p>
          </div>
          <div style="text-align: center; margin-top: 20px; color: #666; font-size: 12px;">
            <p>© 2025 Fake News Detection System</p>
          </div>
        </div>
      `
    };

    const info = await transporter.sendMail(mailOptions);
    console.log('Verification email sent:', info.messageId);
    return true;
  } catch (error) {
    console.error('Error sending verification email:', error);
    return false;
  }
};

// Send OTP verification email
const sendOtpEmail = async (email, otp, name) => {
  try {
    const mailOptions = {
      from: process.env.EMAIL_USER || 'Fake News Detection <youremail@gmail.com>',
      to: email,
      subject: 'Your OTP Code - Fake News Detection System',
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #eee; border-radius: 10px; background-color: #f9f9f9;">
          <div style="text-align: center; margin-bottom: 20px;">
            <h2 style="color: #007bff;">Fake News Detection System</h2>
          </div>
          <div style="padding: 20px; background-color: white; border-radius: 5px; box-shadow: 0 2px 5px rgba(0,0,0,0.1);">
            <h3>Hello ${name},</h3>
            <p>Your One-Time Password (OTP) for the Fake News Detection System is:</p>
            <div style="text-align: center; margin: 30px 0;">
              <div style="font-size: 32px; letter-spacing: 8px; font-weight: bold; padding: 15px; background-color: #f5f5f5; border-radius: 5px;">${otp}</div>
            </div>
            <p>This OTP is valid for 10 minutes.</p>
            <p>If you did not request this OTP, please ignore this email.</p>
          </div>
          <div style="text-align: center; margin-top: 20px; color: #666; font-size: 12px;">
            <p>© 2025 Fake News Detection System</p>
          </div>
        </div>
      `
    };

    const info = await transporter.sendMail(mailOptions);
    console.log('OTP email sent:', info.messageId);
    return true;
  } catch (error) {
    console.error('Error sending OTP email:', error);
    return false;
  }
};

module.exports = {
  sendVerificationEmail,
  sendOtpEmail
};