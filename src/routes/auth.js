const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const OTP = require('../models/OTP');
const auth = require('../middleware/auth');
const authController = require('../controllers/authController');

// Register (supports both individual and corporate)
router.post('/register', async (req, res) => {
  try {
    const {
      name,
      email,
      password,
      role,
      phone,
      otp,
      deviceId,
      deviceName,
      deviceType,
      // Corporate fields
      isCorporate,
      companyName,
      companyEmail,
      companyPhone,
      companyAddress,
      taxId,
      registrationNumber,
      industry,
      website,
      billingEmail
    } = req.body;

    // Validate required fields
    if (!name || !email || !password) {
      return res.status(400).json({ message: 'Please provide all required fields' });
    }

    // Check if OTP is provided
    if (!otp) {
      return res.status(400).json({
        message: 'OTP verification required',
        requiresOTP: true
      });
    }

    // Verify OTP
    const otpRecord = await OTP.findOne({
      email: email.toLowerCase(),
      type: 'registration',
      verified: true,
      expiresAt: { $gt: new Date() }
    });

    if (!otpRecord) {
      return res.status(400).json({ message: 'Invalid or expired OTP. Please request a new one.' });
    }

    // Check if user already exists
    const existingUser = await User.findOne({ email: email.toLowerCase() });
    if (existingUser) {
      return res.status(400).json({ message: 'User already exists' });
    }

    // Prepare user data
    const userData = {
      name,
      email: email.toLowerCase(),
      password,
      role: isCorporate ? 'corporate' : (role || 'student'),
      phone,
      emailVerified: true,
      isActive: true,
      isCorporate: isCorporate || false
    };

    // Add corporate details if registering as corporate
    if (isCorporate) {
      if (!companyName) {
        return res.status(400).json({ message: 'Company name is required for corporate accounts' });
      }

      userData.corporateDetails = {
        companyName,
        companyEmail: companyEmail || email,
        companyPhone: companyPhone || phone,
        companyAddress,
        taxId,
        registrationNumber,
        industry,
        website,
        billingEmail: billingEmail || email
      };
    }

    // Create user
    const user = await User.create(userData);

    // For students (non-corporate), register device
    if (user.role === 'student' && !user.isCorporate && deviceId) {
      try {
        await user.addDevice({
          deviceId,
          deviceName: deviceName || 'Unknown Device',
          deviceType: deviceType || 'unknown',
          ipAddress: req.ip,
          userAgent: req.headers['user-agent']
        });
      } catch (error) {
        console.error('Device registration error:', error);
      }
    }

    // Delete the used OTP
    await OTP.deleteOne({ _id: otpRecord._id });

    // Generate JWT token
    const token = jwt.sign(
      {
        id: user._id,
        userId: user._id,
        email: user.email,
        role: user.role,
        deviceId: deviceId,
        isCorporate: user.isCorporate || false
      },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    );

    const responseData = {
      success: true,
      message: 'Registration successful',
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        phone: user.phone,
        emailVerified: user.emailVerified,
        phoneVerified: user.phoneVerified,
        devices: (user.role === 'student' && !user.isCorporate) ? user.devices : undefined,
        isCorporate: user.isCorporate || false
      }
    };

    // Add corporate details if corporate account
    if (user.isCorporate && user.corporateDetails) {
      responseData.user.corporateDetails = {
        companyName: user.corporateDetails.companyName,
        companyEmail: user.corporateDetails.companyEmail
      };
    }

    res.status(201).json(responseData);
  } catch (error) {
    console.error('Registration error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Login - Use controller method (supports corporate)
router.post('/login', authController.login);

// Get current user (enhanced with corporate info)
router.get('/me', auth, async (req, res) => {
  try {
    const user = await User.findById(req.user.userId).select('-password');

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const responseData = {
      success: true,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        phone: user.phone,
        emailVerified: user.emailVerified,
        phoneVerified: user.phoneVerified,
        isActive: user.isActive,
        devices: (user.role === 'student' && !user.corporateAccount) ? user.devices : undefined,
        maxDevices: (user.role === 'student' && !user.corporateAccount) ? user.maxDevices : undefined,
        isCorporate: user.isCorporate || false
      }
    };

    // Add corporate details if corporate account
    if (user.isCorporate && user.corporateDetails) {
      responseData.user.corporateDetails = {
        companyName: user.corporateDetails.companyName,
        companyEmail: user.corporateDetails.companyEmail,
        industry: user.corporateDetails.industry
      };
    }

    // Add corporate employee details if applicable
    if (user.corporateAccount) {
      const corporateAccount = await User.findById(user.corporateAccount)
        .select('corporateDetails.companyName');

      responseData.user.corporateEmployee = true;
      responseData.user.department = user.department;
      responseData.user.position = user.position;
      responseData.user.employeeId = user.employeeId;
      responseData.user.companyName = corporateAccount?.corporateDetails?.companyName;
    }

    res.json(responseData);
  } catch (error) {
    console.error('Error fetching user:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Reset password
router.post('/reset-password', async (req, res) => {
  try {
    const { email, otp, newPassword } = req.body;

    if (!email || !otp || !newPassword) {
      return res.status(400).json({ message: 'Email, OTP, and new password are required' });
    }

    // Verify OTP
    const otpRecord = await OTP.findOne({
      email: email.toLowerCase(),
      type: 'forgot_password',
      verified: true,
      expiresAt: { $gt: new Date() }
    });

    if (!otpRecord) {
      return res.status(400).json({ message: 'Invalid or expired OTP' });
    }

    // Find user and update password
    const user = await User.findOne({ email: email.toLowerCase() });
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    user.password = newPassword;
    await user.save();

    // Delete the used OTP
    await OTP.deleteOne({ _id: otpRecord._id });

    res.json({
      success: true,
      message: 'Password reset successful',
    });
  } catch (error) {
    console.error('Password reset error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Device management routes
router.get('/devices', auth, authController.getDevices);
router.delete('/devices/:deviceId', auth, authController.removeDevice);
router.post('/logout', auth, authController.logout);

module.exports = router;