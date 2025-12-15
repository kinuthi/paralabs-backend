const express = require('express');
const router = express.Router();
const { auth } = require('../middleware/auth');
const paymentController = require('../controllers/paymentController');

const rawBodyMiddleware = express.raw({ type: 'application/json' });

// ============================================================================
// WEBHOOK (no auth - called by MyPayD)
// ============================================================================
router.post('/webhook', rawBodyMiddleware, paymentController.mypaydWebhook);

// ============================================================================
// INDIVIDUAL PAYMENTS
// ============================================================================

// M-Pesa payment with optional discount code
router.post('/mpesa/initiate', auth, paymentController.initiatePayment);
router.post('/initiate', auth, paymentController.initiatePayment);

// Card payment with optional discount code
router.post('/card', auth, paymentController.initiateCardPayment);

// Payment verification and status
router.get('/verify/:reference', auth, paymentController.verifyPayment);
router.get('/my-payments', auth, paymentController.getPaymentHistory);
router.get('/poll/:reference', auth, paymentController.pollPaymentStatus);

// ============================================================================
// CORPORATE BULK PURCHASES
// ============================================================================

// Initiate corporate bulk purchase (Corporate accounts only)
router.post('/corporate-purchase', auth, paymentController.initiateCorporatePurchase);

// ============================================================================
// ADMIN PAYMENT MANAGEMENT
// ============================================================================

// Testing and utilities
router.get('/test-connection', auth, paymentController.testConnection);
router.post('/simulate-webhook', auth, paymentController.simulateWebhook);

// Statistics and analytics
router.get('/stats', auth, paymentController.getPaymentStats);
router.get('/analytics', auth, paymentController.getPaymentAnalytics);

// Payment listing (Admin only)
router.get('/', auth, paymentController.getAllPayments);

// ============================================================================
// SPECIFIC PAYMENT OPERATIONS (parameterized routes last)
// ============================================================================

router.get('/:id', auth, paymentController.getPaymentById);
router.post('/:id/refund', auth, paymentController.refundPayment);
router.get('/:id/check-status', auth, paymentController.checkPaymentStatus);

module.exports = router;