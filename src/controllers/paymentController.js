const Payment = require('../models/Payment');
const Enrollment = require('../models/Enrollment');
const Course = require('../models/Course');
const axios = require('axios');
const { sendNotification } = require('../utils/notificationHelper');

// MyPayD Configuration
const MYPAYD_BASE_URL = 'https://api.mypayd.app/api/v2/payments';
const MYPAYD_USERNAME = process.env.MYPAYD_USERNAME;
const MYPAYD_ACC_USERNAME = process.env.MYPAYD_ACC_USERNAME;
const MYPAYD_PASSWORD = process.env.MYPAYD_PASSWORD;
const MYPAYD_CALLBACK_URL = process.env.API_URL;

if (!MYPAYD_USERNAME || !MYPAYD_PASSWORD) {
    console.warn('⚠️ Warning: MyPayD username/password not set. Payments will fail.');
}

// Generate Basic Auth headers
function getMyPayDHeaders() {
    return {
        'Authorization': `Basic ${Buffer.from(`${MYPAYD_USERNAME}:${MYPAYD_PASSWORD}`).toString('base64')}`,
        'Content-Type': 'application/json',
        'Accept': 'application/json'
    };
}

// Generate unique transaction ID
function generateTransactionId() {
    const timestamp = Date.now();
    const random = Math.random().toString(36).substr(2, 9).toUpperCase();
    return `CSK-${timestamp}-${random}`;
}

// Format phone number to 254 format
function formatPhoneNumber(phone) {
    if (!phone) return '';
    phone = phone.replace(/\D/g, '');
    if (phone.startsWith('0')) phone = phone.substring(1);
    if (!phone.startsWith('254')) phone = `254${phone}`;
    return phone;
}

// 1️⃣ Initiate M-PESA STK Push
exports.initiatePayment = async (req, res) => {
    try {
        const { courseId, phoneNumber } = req.body;

        if (!courseId || !phoneNumber) {
            return res.status(400).json({
                success: false,
                message: 'Course ID and phone number required'
            });
        }

        const course = await Course.findById(courseId);
        if (!course) {
            return res.status(404).json({
                success: false,
                message: 'Course not found'
            });
        }

        const existingEnrollment = await Enrollment.findOne({
            student: req.user.id,
            course: courseId
        });
        if (existingEnrollment) {
            return res.status(400).json({
                success: false,
                message: 'Already enrolled in this course'
            });
        }

        const transactionId = generateTransactionId();
        const formattedPhone = formatPhoneNumber(phoneNumber);

        const payload = {
            username: MYPAYD_ACC_USERNAME,
            channel: "MPESA",
            amount: Math.round(course.price),
            phone_number: formattedPhone,
            narration: `Payment for course: ${course.title}`,
            currency: "KES",
            callback_url: MYPAYD_CALLBACK_URL
        };

        console.log('📤 Initiating M-PESA payment:', {
            amount: payload.amount,
            phone: formattedPhone,
            callback: MYPAYD_CALLBACK_URL
        });

        const response = await axios.post(
            MYPAYD_BASE_URL,
            payload,
            {
                headers: getMyPayDHeaders(),
                timeout: 30000
            }
        );

        console.log('✅ MyPayD M-PESA response:', response.data);

        const payment = await Payment.create({
            student: req.user.id,
            course: courseId,
            amount: course.price,
            paymentMethod: 'mpesa',
            transactionId,
            mypaydReference: response.data.transaction_reference || response.data.ref_id,
            phoneNumber: formattedPhone,
            createdBy: req.user.userId || req.user.id,
            status: 'pending',
            metadata: {
                checkoutRequestId: response.data.checkout_request_id,
                merchantRequestId: response.data.merchant_request_id,
                rawResponse: response.data
            }
        });

        return res.status(200).json({
            success: true,
            message: 'Payment initiated. Check your phone to complete M-PESA payment',
            payment: {
                id: payment._id,
                transactionId: payment.transactionId,
                amount: payment.amount,
                status: payment.status,
                reference: payment.mypaydReference,
                createdAt: payment.createdAt
            },
            transactionReference: payment.transactionId
        });

    } catch (error) {
        console.error('❌ M-PESA payment initiation error:', error.response?.data || error.message);
        return res.status(error.response?.status || 500).json({
            success: false,
            message: error.response?.data?.message || 'Failed to initiate M-PESA payment',
            details: error.response?.data
        });
    }
};

// 2️⃣ Initiate Card Payment
exports.initiateCardPayment = async (req, res) => {
    try {
        const { courseId } = req.body;

        if (!courseId) {
            return res.status(400).json({
                success: false,
                message: 'Course ID required'
            });
        }

        const course = await Course.findById(courseId);
        if (!course) {
            return res.status(404).json({
                success: false,
                message: 'Course not found'
            });
        }

        const existingEnrollment = await Enrollment.findOne({
            student: req.user.id,
            course: courseId
        });
        if (existingEnrollment) {
            return res.status(400).json({
                success: false,
                message: 'Already enrolled'
            });
        }

        const transactionId = generateTransactionId();

        const payload = {
            amount: Math.round(course.price),
            email: req.user.email,
            first_name: req.user.firstName || req.user.name?.split(' ')[0] || 'Customer',
            last_name: req.user.lastName || req.user.name?.split(' ')[1] || 'Name',
            location: req.user.location || "Nairobi",
            username: MYPAYD_ACC_USERNAME,
            payment_method: "card",
            provider: "peach",
            callback_url: MYPAYD_CALLBACK_URL,
            reason: `Payment for course: ${course.title}`,
            phone: req.user.phone || "0712345678",
            currency: "KES"
        };

        console.log("📤 Initiating card payment:", {
            amount: payload.amount,
            email: payload.email,
            callback: MYPAYD_CALLBACK_URL
        });

        const response = await axios.post(
            MYPAYD_BASE_URL,
            payload,
            {
                headers: getMyPayDHeaders(),
                timeout: 30000
            }
        );

        console.log('✅ Card payment response:', response.data);

        const payment = await Payment.create({
            student: req.user.id,
            course: courseId,
            amount: course.price,
            paymentMethod: 'card',
            transactionId,
            mypaydReference: response.data.transaction_reference || response.data.ref_id,
            status: 'pending',
            paymentLink: response.data.payment_url || response.data.checkout_url,
            metadata: response.data,
            createdBy: req.user.userId || req.user.id,
        });

        return res.status(200).json({
            success: true,
            message: 'Card payment initiated successfully',
            payment: {
                id: payment._id,
                transactionId: payment.transactionId,
                amount: payment.amount,
                status: payment.status,
                paymentLink: payment.paymentLink,
                reference: payment.mypaydReference,
                createdAt: payment.createdAt
            },
            transactionReference: payment.transactionId
        });

    } catch (error) {
        console.error('❌ Card payment initiation error:', error.response?.data || error.message);
        return res.status(error.response?.status || 500).json({
            success: false,
            message: error.response?.data?.message || 'Failed to process card payment',
            details: error.response?.data
        });
    }
};

// 3️⃣ Webhook Handler - SOURCE OF TRUTH
exports.mypaydWebhook = async (req, res) => {
    try {
        const payload = req.body;
        console.log("📥 MyPayD Webhook Payload:", JSON.stringify(payload, null, 2));

        // Extract reference - MyPayD sends transaction_reference
        const reference =
            payload.transaction_reference ||
            payload.tx_ref ||
            payload.ref_id ||
            payload.payment_reference;

        if (!reference) {
            console.log("❌ No valid reference in webhook:", payload);
            return res.status(400).json({
                success: false,
                message: "Missing payment reference"
            });
        }

        console.log("🔍 Looking for payment with reference:", reference);

        // Find the payment and populate course
        const payment = await Payment.findOne({
            $or: [
                { mypaydReference: reference },
                { transactionId: reference }
            ]
        }).populate('course', 'title');

        if (!payment) {
            console.log("❌ Payment not found for reference:", reference);
            // Still return 200 to prevent webhook retries
            return res.status(200).json({
                success: false,
                message: "Payment not found - may be processed on retry"
            });
        }

        console.log("✅ Payment found:", {
            id: payment._id,
            currentStatus: payment.status
        });

        // Determine status from webhook
        let newStatus = "processing";

        // Check various success indicators from MyPayD
        if (
            payload.status === 'success' ||
            payload.status === 'completed' ||
            payload.success === true ||
            payload.result_code === 0 ||
            payload.result_code === '0'
        ) {
            newStatus = "completed";
        } else if (
            payload.status === 'failed' ||
            payload.success === false ||
            (payload.result_code && payload.result_code !== 0 && payload.result_code !== '0')
        ) {
            newStatus = "failed";
        }

        console.log(`📊 Status update: ${payment.status} → ${newStatus}`);

        // Update payment if status changed
        if (newStatus !== payment.status) {
            payment.status = newStatus;
            payment.webhookData = payload;
            payment.updatedAt = new Date();
            await payment.save();

            console.log(`✅ Payment ${payment._id} updated to ${newStatus}`);

            // Handle payment completion
            if (newStatus === "completed") {
                console.log("🎓 Attempting to enroll student...");

                const exists = await Enrollment.findOne({
                    student: payment.student,
                    course: payment.course._id
                });

                if (!exists) {
                    await Enrollment.create({
                        student: payment.student,
                        course: payment.course._id,
                        enrolledAt: new Date()
                    });

                    await Course.findByIdAndUpdate(payment.course._id, {
                        $inc: { totalEnrollments: 1 }
                    });

                    console.log("✅ Student enrolled successfully");
                } else {
                    console.log("ℹ️ Student already enrolled");
                }

                // Send success notification
                try {
                    await sendNotification(payment.student, 'payment_success', {
                        courseTitle: payment.course.title,
                        courseId: payment.course._id.toString(),
                        amount: payment.amount,
                        transactionReference: payment.transactionId,
                        reference: payment.mypaydReference,
                        paymentMethod: payment.paymentMethod
                    });
                    console.log("✅ Payment success notification sent");
                } catch (notifError) {
                    console.error("❌ Error sending success notification:", notifError);
                }
            }

            // Handle payment failure
            if (newStatus === "failed") {
                console.log("❌ Payment failed, sending notification...");

                try {
                    await sendNotification(payment.student, 'payment_failed', {
                        courseTitle: payment.course.title,
                        courseId: payment.course._id.toString(),
                        amount: payment.amount,
                        transactionReference: payment.transactionId,
                        reference: payment.mypaydReference,
                        reason: payload.result_desc || payload.message || 'Payment processing failed'
                    });
                    console.log("✅ Payment failure notification sent");
                } catch (notifError) {
                    console.error("❌ Error sending failure notification:", notifError);
                }
            }
        } else {
            console.log("ℹ️ No status change needed");
        }

        return res.status(200).json({
            success: true,
            message: "Webhook processed successfully"
        });

    } catch (error) {
        console.error("❌ Webhook error:", error);
        // Still return 200 to prevent endless retries
        return res.status(200).json({
            success: false,
            message: "Webhook processing failed",
            error: error.message
        });
    }
};

// 4️⃣ Verify Payment - Just check database (updated by webhook)
exports.verifyPayment = async (req, res) => {
    try {
        const { reference } = req.params;

        console.log('🔍 Verifying payment with reference:', reference);

        const payment = await Payment.findOne({
            $or: [
                { transactionId: reference },
                { mypaydReference: reference }
            ]
        }).populate('course', 'title price thumbnail');

        if (!payment) {
            return res.status(404).json({
                success: false,
                message: 'Payment not found'
            });
        }

        console.log('✅ Payment found:', {
            id: payment._id,
            status: payment.status,
            amount: payment.amount
        });

        // Just return the payment - webhook handles updates
        return res.json({
            success: true,
            payment: {
                id: payment._id,
                transactionId: payment.transactionId,
                mypaydReference: payment.mypaydReference,
                amount: payment.amount,
                status: payment.status,
                paymentMethod: payment.paymentMethod,
                phoneNumber: payment.phoneNumber,
                paymentLink: payment.paymentLink,
                course: payment.course,
                createdAt: payment.createdAt,
                updatedAt: payment.updatedAt
            }
        });

    } catch (error) {
        console.error('❌ Verify payment error:', error.message);
        return res.status(500).json({
            success: false,
            message: 'Failed to verify payment',
            error: error.message
        });
    }
};

// 5️⃣ GET PAYMENT HISTORY
exports.getPaymentHistory = async (req, res) => {
    try {
        const payments = await Payment.find({ student: req.user.id })
            .populate('course', 'title price thumbnail')
            .sort('-createdAt');

        return res.json({
            success: true,
            count: payments.length,
            payments
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

// 6️⃣ POLL PAYMENT STATUS (for real-time updates)
exports.pollPaymentStatus = async (req, res) => {
    try {
        const { reference } = req.params;

        const payment = await Payment.findOne({
            $or: [
                { transactionId: reference },
                { mypaydReference: reference }
            ]
        }).populate('course', 'title');

        if (!payment) {
            return res.status(404).json({
                success: false,
                message: 'Payment not found'
            });
        }

        const finalStates = ['completed', 'failed', 'cancelled', 'refunded'];
        const isFinalState = finalStates.includes(payment.status);

        return res.json({
            success: true,
            payment: {
                id: payment._id,
                transactionId: payment.transactionId,
                amount: payment.amount,
                status: payment.status,
                isFinalState,
                course: payment.course,
                createdAt: payment.createdAt
            }
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

// 7️⃣ TEST CONNECTION
exports.testConnection = async (req, res) => {
    try {
        // Just test authentication
        const response = await axios.get(
            MYPAYD_BASE_URL,
            {
                headers: getMyPayDHeaders(),
                timeout: 10000
            }
        );

        return res.json({
            success: true,
            message: 'Connected to MyPayD successfully',
            status: response.status,
            baseUrl: MYPAYD_BASE_URL
        });
    } catch (error) {
        console.error('❌ Connection test failed:', error.message);
        return res.status(500).json({
            success: false,
            message: 'Connection test failed',
            error: error.response?.data || error.message,
            suggestion: 'Check your MyPayD credentials in .env file'
        });
    }
};

// 8️⃣ GET ALL PAYMENTS (Admin)
exports.getAllPayments = async (req, res) => {
    try {
        const {
            status,
            paymentMethod,
            startDate,
            endDate,
            search,
            page = 1,
            limit = 20
        } = req.query;

        const query = {};

        if (status) query.status = status;
        if (paymentMethod) query.paymentMethod = paymentMethod;

        if (startDate || endDate) {
            query.createdAt = {};
            if (startDate) query.createdAt.$gte = new Date(startDate);
            if (endDate) query.createdAt.$lte = new Date(endDate);
        }

        if (search) {
            query.$or = [
                { transactionId: { $regex: search, $options: 'i' } },
                { mypaydReference: { $regex: search, $options: 'i' } },
                { phoneNumber: { $regex: search, $options: 'i' } }
            ];
        }

        const skip = (parseInt(page) - 1) * parseInt(limit);

        const [payments, total] = await Promise.all([
            Payment.find(query)
                .populate('student', 'name email phoneNumber')
                .populate('course', 'title price')
                .sort('-createdAt')
                .skip(skip)
                .limit(parseInt(limit)),
            Payment.countDocuments(query)
        ]);

        return res.json({
            success: true,
            payments,
            totalPages: Math.ceil(total / limit),
            currentPage: parseInt(page),
            total
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

// 9️⃣ GET PAYMENT BY ID
exports.getPaymentById = async (req, res) => {
    try {
        const { id } = req.params;

        const payment = await Payment.findById(id)
            .populate('student', 'name email phoneNumber')
            .populate('course', 'title price description');

        if (!payment) {
            return res.status(404).json({
                success: false,
                message: 'Payment not found'
            });
        }

        return res.json({
            success: true,
            payment
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

// 🔟 REFUND PAYMENT (Admin)
exports.refundPayment = async (req, res) => {
    try {
        const { id } = req.params;
        const { reason } = req.body;

        const payment = await Payment.findById(id).populate('course', 'title');
        if (!payment) {
            return res.status(404).json({
                success: false,
                message: 'Payment not found'
            });
        }

        if (payment.status !== 'completed') {
            return res.status(400).json({
                success: false,
                message: 'Only completed payments can be refunded'
            });
        }

        // Mark as refunded (MyPayD may not have refund API)
        payment.status = 'refunded';
        payment.metadata = {
            ...payment.metadata,
            refundReason: reason || 'Course enrollment refund',
            refundedAt: new Date(),
            refundedBy: req.user.id
        };
        await payment.save();

        // Remove enrollment
        await Enrollment.findOneAndDelete({
            student: payment.student,
            course: payment.course._id
        });

        await Course.findByIdAndUpdate(payment.course._id, {
            $inc: { totalEnrollments: -1 }
        });

        return res.json({
            success: true,
            message: 'Refund processed successfully',
            payment
        });

    } catch (error) {
        console.error('Refund error:', error.response?.data || error.message);
        return res.status(500).json({
            success: false,
            message: 'Failed to process refund',
            error: error.message
        });
    }
};

// 1️⃣1️⃣ GET PAYMENT STATS
exports.getPaymentStats = async (req, res) => {
    try {
        const { startDate, endDate } = req.query;

        const dateFilter = {};
        if (startDate || endDate) {
            dateFilter.createdAt = {};
            if (startDate) dateFilter.createdAt.$gte = new Date(startDate);
            if (endDate) dateFilter.createdAt.$lte = new Date(endDate);
        }

        const [
            totalPayments,
            completedPayments,
            pendingPayments,
            failedPayments,
            totalRevenue
        ] = await Promise.all([
            Payment.countDocuments(dateFilter),
            Payment.countDocuments({ ...dateFilter, status: 'completed' }),
            Payment.countDocuments({ ...dateFilter, status: { $in: ['pending', 'processing'] } }),
            Payment.countDocuments({ ...dateFilter, status: { $in: ['failed', 'cancelled'] } }),
            Payment.aggregate([
                { $match: { ...dateFilter, status: 'completed' } },
                { $group: { _id: null, total: { $sum: '$amount' } } }
            ])
        ]);

        const successRate = totalPayments > 0
            ? ((completedPayments / totalPayments) * 100).toFixed(2)
            : 0;

        return res.json({
            success: true,
            stats: {
                totalPayments,
                completedPayments,
                pendingPayments,
                failedPayments,
                totalRevenue: totalRevenue[0]?.total || 0,
                successRate: parseFloat(successRate)
            }
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

// 1️⃣2️⃣ GET PAYMENT ANALYTICS
exports.getPaymentAnalytics = async (req, res) => {
    try {
        const { period = '30d' } = req.query;

        let days = 30;
        if (period === '7d') days = 7;
        else if (period === '90d') days = 90;

        const startDate = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

        const [revenue, transactions, methodDistribution] = await Promise.all([
            Payment.aggregate([
                { $match: { status: 'completed', createdAt: { $gte: startDate } } },
                { $group: { _id: null, total: { $sum: '$amount' } } }
            ]),
            Payment.countDocuments({ createdAt: { $gte: startDate } }),
            Payment.aggregate([
                { $match: { createdAt: { $gte: startDate } } },
                { $group: { _id: '$paymentMethod', count: { $sum: 1 }, total: { $sum: '$amount' } } }
            ])
        ]);

        return res.json({
            success: true,
            analytics: {
                period: `${days} days`,
                revenue: revenue[0]?.total || 0,
                transactions,
                methodDistribution
            }
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

// 1️⃣3️⃣ CHECK PAYMENT STATUS (Admin) - Just checks DB
exports.checkPaymentStatus = async (req, res) => {
    try {
        const { id } = req.params;

        const payment = await Payment.findById(id)
            .populate('student', 'name email')
            .populate('course', 'title');

        if (!payment) {
            return res.status(404).json({
                success: false,
                message: 'Payment not found'
            });
        }

        return res.json({
            success: true,
            message: 'Payment status retrieved successfully',
            currentStatus: payment.status,
            payment: {
                id: payment._id,
                transactionId: payment.transactionId,
                mypaydReference: payment.mypaydReference,
                amount: payment.amount,
                status: payment.status,
                student: payment.student,
                course: payment.course,
                createdAt: payment.createdAt,
                updatedAt: payment.updatedAt
            }
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: 'Failed to check payment status',
            error: error.message
        });
    }
};

// 1️⃣4️⃣ SIMULATE WEBHOOK (Testing)
exports.simulateWebhook = async (req, res) => {
    try {
        const { paymentId, status } = req.body;

        if (!paymentId || !status) {
            return res.status(400).json({
                success: false,
                message: 'Payment ID and status are required'
            });
        }

        const payment = await Payment.findById(paymentId).populate('course', 'title');
        if (!payment) {
            return res.status(404).json({
                success: false,
                message: 'Payment not found'
            });
        }

        const oldStatus = payment.status;
        payment.status = status;
        payment.updatedAt = new Date();
        await payment.save();

        if (status === 'completed') {
            const existingEnrollment = await Enrollment.findOne({
                student: payment.student,
                course: payment.course._id
            });

            if (!existingEnrollment) {
                await Enrollment.create({
                    student: payment.student,
                    course: payment.course._id,
                    enrolledAt: new Date()
                });

                await Course.findByIdAndUpdate(payment.course._id, {
                    $inc: { totalEnrollments: 1 }
                });
            }

            // Send success notification
            try {
                await sendNotification(payment.student, 'payment_success', {
                    courseTitle: payment.course.title,
                    courseId: payment.course._id.toString(),
                    amount: payment.amount,
                    transactionReference: payment.transactionId,
                    reference: payment.mypaydReference,
                    paymentMethod: payment.paymentMethod
                });
                console.log("✅ Payment success notification sent (simulated)");
            } catch (notifError) {
                console.error("❌ Error sending success notification:", notifError);
            }
        }

        if (status === 'failed' && oldStatus !== 'failed') {
            // Send failure notification
            try {
                await sendNotification(payment.student, 'payment_failed', {
                    courseTitle: payment.course.title,
                    courseId: payment.course._id.toString(),
                    amount: payment.amount,
                    transactionReference: payment.transactionId,
                    reference: payment.mypaydReference,
                    reason: 'Simulated payment failure'
                });
                console.log("✅ Payment failure notification sent (simulated)");
            } catch (notifError) {
                console.error("❌ Error sending failure notification:", notifError);
            }
        }

        return res.json({
            success: true,
            message: 'Webhook simulated successfully',
            payment
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};