const express = require('express');
const router = express.Router();
const { auth } = require('../middleware/auth');
const paymentController = require('../controllers/paymentController');

const rawBodyMiddleware = express.raw({ type: 'application/json' });

// Webhook (no auth)
router.post('/webhook', rawBodyMiddleware, paymentController.mypaydWebhook);

// Specific routes FIRST (before parameterized routes)
router.post('/mpesa/initiate', auth, paymentController.initiatePayment);
router.post('/initiate', auth, paymentController.initiatePayment);
router.post('/card', auth, paymentController.initiateCardPayment);
router.get('/verify/:reference', auth, paymentController.verifyPayment);
router.get('/my-payments', auth, paymentController.getPaymentHistory);
router.get('/poll/:reference', auth, paymentController.pollPaymentStatus);
router.get('/test-connection', auth, paymentController.testConnection);
router.get('/stats', auth, paymentController.getPaymentStats);
router.get('/analytics', auth, paymentController.getPaymentAnalytics);
router.post('/simulate-webhook', auth, paymentController.simulateWebhook);

// General listing route
router.get('/', auth, paymentController.getAllPayments);

// Parameterized routes LAST (most generic)
router.get('/:id', auth, paymentController.getPaymentById);
router.post('/:id/refund', auth, paymentController.refundPayment);
router.get('/:id/check-status', auth, paymentController.checkPaymentStatus);

module.exports = router;