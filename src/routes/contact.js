const express = require('express');
const router = express.Router();
const User = require('../models/User');
const { sendNotification } = require('../utils/notificationHelper');

// Send contact message
router.post('/send', async (req, res) => {
  try {
    const { name, email, subject, message } = req.body;

    // Validate required fields
    if (!name || !email || !subject || !message) {
      return res.status(400).json({
        success: false,
        message: 'All fields are required'
      });
    }

    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid email format'
      });
    }

    // Get all admins
    const admins = await User.find({ role: 'admin' });

    if (admins.length === 0) {
      return res.status(500).json({
        success: false,
        message: 'No administrators found'
      });
    }

    // Send notification to all admins
    for (const admin of admins) {
      await sendNotification(admin._id, 'contact_message', {
        name,
        email,
        subject,
        message
      });
    }

    console.log(`✅ Contact message notification sent to ${admins.length} admins`);

    res.status(201).json({
      success: true,
      message: 'Message sent successfully! We will get back to you soon.'
    });
  } catch (error) {
    console.error('Error sending contact message:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to send message. Please try again later.',
      error: error.message
    });
  }
});

module.exports = router;
