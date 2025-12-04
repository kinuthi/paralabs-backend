const express = require('express');
const router = express.Router();
const Payment = require('../models/Payment');
const auth = require('../middleware/auth');

// Get all payments (Admin only)
router.get('/', auth, async (req, res) => {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Not authorized' });
    }

    const payments = await Payment.find()
      .populate('user', 'name email')
      .populate('course', 'title')
      .sort({ createdAt: -1 });

    res.json({ payments });
  } catch (error) {
    console.error('Error fetching payments:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Get user's payments
router.get('/my-payments', auth, async (req, res) => {
  try {
    const payments = await Payment.find({ user: req.user.userId })
      .populate('course', 'title')
      .sort({ createdAt: -1 });

    res.json({ payments });
  } catch (error) {
    console.error('Error fetching user payments:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Initiate M-Pesa payment
router.post('/mpesa/initiate', auth, async (req, res) => {
  try {
    const { courseId, amount, phoneNumber } = req.body;

    // Validate input
    if (!courseId || !amount || !phoneNumber) {
      return res.status(400).json({ message: 'Missing required fields' });
    }

    // Create payment record
    const payment = await Payment.create({
      user: req.user.userId,
      course: courseId,
      amount,
      paymentMethod: 'mpesa',
      phoneNumber,
      status: 'pending',
    });

    // TODO: Integrate with M-Pesa API
    // For now, return mock response
    res.json({
      success: true,
      message: 'Payment initiated',
      paymentId: payment._id,
      checkoutRequestId: 'mock_checkout_request_id',
    });
  } catch (error) {
    console.error('Error initiating M-Pesa payment:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// M-Pesa callback
router.post('/mpesa/callback', async (req, res) => {
  try {
    console.log('M-Pesa callback received:', req.body);

    // TODO: Process M-Pesa callback
    // Update payment status based on callback

    res.json({ success: true });
  } catch (error) {
    console.error('Error processing M-Pesa callback:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Create manual payment (Admin only)
router.post('/', auth, async (req, res) => {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Not authorized' });
    }

    const payment = await Payment.create(req.body);
    await payment.populate('user', 'name email');
    await payment.populate('course', 'title');

    res.status(201).json({ message: 'Payment created', payment });
  } catch (error) {
    console.error('Error creating payment:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Update payment status
router.put('/:id', auth, async (req, res) => {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Not authorized' });
    }

    const payment = await Payment.findById(req.params.id);

    if (!payment) {
      return res.status(404).json({ message: 'Payment not found' });
    }

    const { status, transactionId } = req.body;

    if (status) payment.status = status;
    if (transactionId) payment.transactionId = transactionId;

    await payment.save();
    await payment.populate('user', 'name email');
    await payment.populate('course', 'title');

    res.json({ message: 'Payment updated', payment });
  } catch (error) {
    console.error('Error updating payment:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

module.exports = router;
