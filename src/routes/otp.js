const express = require('express');
const router = express.Router();
const { createAndSendOTP, verifyOTP, resendOTP } = require('../utils/otpHelper');

// Send OTP for registration
router.post('/send-registration-otp', async (req, res) => {
  try {
    const { email, phone, method } = req.body;

    if (!email) {
      return res.status(400).json({ message: 'Email is required' });
    }

    if (!method || !['email', 'sms'].includes(method)) {
      return res.status(400).json({ message: 'Valid method (email or sms) is required' });
    }

    if (method === 'sms' && !phone) {
      return res.status(400).json({ message: 'Phone number is required for SMS verification' });
    }

    const result = await createAndSendOTP(email, phone, 'registration', method);

    if (result.success) {
      res.json({ 
        success: true, 
        message: result.message,
        method: method
      });
    } else {
      res.status(500).json({ success: false, message: result.message });
    }
  } catch (error) {
    console.error('Error sending registration OTP:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Send OTP for forgot password
router.post('/send-forgot-password-otp', async (req, res) => {
  try {
    const { email, phone, method } = req.body;

    if (!email) {
      return res.status(400).json({ message: 'Email is required' });
    }

    if (!method || !['email', 'sms'].includes(method)) {
      return res.status(400).json({ message: 'Valid method (email or sms) is required' });
    }

    if (method === 'sms' && !phone) {
      return res.status(400).json({ message: 'Phone number is required for SMS verification' });
    }

    // Check if user exists (you might want to add this check to User model)
    const User = require('../models/User');
    const user = await User.findOne({ email });
    
    if (!user) {
      // Don't reveal if user exists or not for security
      return res.json({ 
        success: true, 
        message: 'If an account exists with this email, you will receive an OTP shortly.' 
      });
    }

    const result = await createAndSendOTP(email, phone || user.phone, 'forgot_password', method);

    if (result.success) {
      res.json({ 
        success: true, 
        message: result.message,
        method: method
      });
    } else {
      res.status(500).json({ success: false, message: result.message });
    }
  } catch (error) {
    console.error('Error sending forgot password OTP:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Verify OTP
router.post('/verify-otp', async (req, res) => {
  try {
    const { email, otp, type } = req.body;

    if (!email || !otp || !type) {
      return res.status(400).json({ message: 'Email, OTP, and type are required' });
    }

    if (!['registration', 'forgot_password'].includes(type)) {
      return res.status(400).json({ message: 'Invalid OTP type' });
    }

    const result = await verifyOTP(email, otp, type);

    if (result.success) {
      res.json({ success: true, message: result.message });
    } else {
      res.status(400).json({ 
        success: false, 
        message: result.message,
        attemptsLeft: result.attemptsLeft
      });
    }
  } catch (error) {
    console.error('Error verifying OTP:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Resend OTP
router.post('/resend-otp', async (req, res) => {
  try {
    const { email, type, method } = req.body;

    if (!email || !type || !method) {
      return res.status(400).json({ message: 'Email, type, and method are required' });
    }

    if (!['registration', 'forgot_password'].includes(type)) {
      return res.status(400).json({ message: 'Invalid OTP type' });
    }

    if (!['email', 'sms'].includes(method)) {
      return res.status(400).json({ message: 'Invalid method' });
    }

    const result = await resendOTP(email, type, method);

    if (result.success) {
      res.json({ success: true, message: result.message });
    } else {
      res.status(400).json({ 
        success: false, 
        message: result.message,
        waitTime: result.waitTime
      });
    }
  } catch (error) {
    console.error('Error resending OTP:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

module.exports = router;
