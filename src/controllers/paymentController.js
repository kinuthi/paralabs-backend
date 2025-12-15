const Payment = require('../models/Payment');
const Enrollment = require('../models/Enrollment');
const Course = require('../models/Course');
const CorporatePurchase = require('../models/CorporatePurchase');
const User = require('../models/User');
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
function generateTransactionId(prefix = 'CSK') {
    const timestamp = Date.now();
    const random = Math.random().toString(36).substr(2, 9).toUpperCase();
    return `${prefix}-${timestamp}-${random}`;
}

// Format phone number to 254 format
function formatPhoneNumber(phone) {
    if (!phone) return '';
    phone = phone.replace(/\D/g, '');
    if (phone.startsWith('0')) phone = phone.substring(1);
    if (!phone.startsWith('254')) phone = `254${phone}`;
    return phone;
}

// ============================================================================
// INDIVIDUAL PURCHASE WITH DISCOUNT
// ============================================================================

// 1️⃣ Initiate Individual M-PESA Payment with Discount
exports.initiatePayment = async (req, res) => {
    try {
        const { courseId, phoneNumber, discountCode } = req.body;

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

        // Calculate price with discount
        let finalPrice = course.getEffectivePrice();
        let originalPrice = course.price;
        let discountInfo = null;

        if (discountCode) {
            try {
                discountInfo = await course.applyDiscountCode(discountCode);
                finalPrice = discountInfo.finalPrice;
            } catch (discountError) {
                return res.status(400).json({
                    success: false,
                    message: discountError.message
                });
            }
        }

        const transactionId = generateTransactionId();
        const formattedPhone = formatPhoneNumber(phoneNumber);

        const payload = {
            username: MYPAYD_ACC_USERNAME,
            channel: "MPESA",
            amount: Math.round(finalPrice),
            phone_number: formattedPhone,
            narration: `Payment for course: ${course.title}`,
            currency: "KES",
            callback_url: MYPAYD_CALLBACK_URL
        };

        console.log('📤 Initiating M-PESA payment:', {
            amount: payload.amount,
            originalPrice,
            discount: discountInfo ? discountInfo.discountAmount : 0,
            phone: formattedPhone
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
            amount: finalPrice,
            paymentMethod: 'mpesa',
            transactionId,
            mypaydReference: response.data.transaction_reference || response.data.ref_id,
            phoneNumber: formattedPhone,
            createdBy: req.user.userId || req.user.id,
            status: 'pending',
            gatewayResponse: response.data
        });

        // Create pending enrollment with discount info
        const enrollment = new Enrollment({
            student: req.user.id,
            course: courseId,
            payment: payment._id,
            amountPaid: finalPrice,
            originalPrice: originalPrice,
            status: 'pending',
            enrollmentSource: 'individual'
        });

        if (discountInfo) {
            enrollment.discountApplied = discountInfo.discountValue;
            enrollment.discountType = discountInfo.discountType;
            enrollment.discountCode = discountCode;
            enrollment.finalPrice = finalPrice;
        }

        await enrollment.save();

        return res.status(200).json({
            success: true,
            message: 'Payment initiated. Check your phone to complete M-PESA payment',
            payment: {
                id: payment._id,
                transactionId: payment.transactionId,
                amount: payment.amount,
                originalPrice,
                discountApplied: discountInfo ? discountInfo.discountAmount : 0,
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

// 2️⃣ Initiate Card Payment with Discount
exports.initiateCardPayment = async (req, res) => {
    try {
        const { courseId, discountCode } = req.body;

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

        // Calculate price with discount
        let finalPrice = course.getEffectivePrice();
        let originalPrice = course.price;
        let discountInfo = null;

        if (discountCode) {
            try {
                discountInfo = await course.applyDiscountCode(discountCode);
                finalPrice = discountInfo.finalPrice;
            } catch (discountError) {
                return res.status(400).json({
                    success: false,
                    message: discountError.message
                });
            }
        }

        const transactionId = generateTransactionId();

        const payload = {
            amount: Math.round(finalPrice),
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
            originalPrice,
            discount: discountInfo ? discountInfo.discountAmount : 0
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
            amount: finalPrice,
            paymentMethod: 'card',
            transactionId,
            mypaydReference: response.data.transaction_reference || response.data.ref_id,
            status: 'pending',
            paymentLink: response.data.payment_url || response.data.checkout_url,
            gatewayResponse: response.data,
            createdBy: req.user.userId || req.user.id,
        });

        // Create pending enrollment with discount info
        const enrollment = new Enrollment({
            student: req.user.id,
            course: courseId,
            payment: payment._id,
            amountPaid: finalPrice,
            originalPrice: originalPrice,
            status: 'pending',
            enrollmentSource: 'individual'
        });

        if (discountInfo) {
            enrollment.discountApplied = discountInfo.discountValue;
            enrollment.discountType = discountInfo.discountType;
            enrollment.discountCode = discountCode;
            enrollment.finalPrice = finalPrice;
        }

        await enrollment.save();

        return res.status(200).json({
            success: true,
            message: 'Card payment initiated successfully',
            payment: {
                id: payment._id,
                transactionId: payment.transactionId,
                amount: payment.amount,
                originalPrice,
                discountApplied: discountInfo ? discountInfo.discountAmount : 0,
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

// ============================================================================
// CORPORATE BULK PURCHASE
// ============================================================================

// 3️⃣ Initiate Corporate Bulk Purchase
exports.initiateCorporatePurchase = async (req, res) => {
    try {
        const { courseId, numberOfSeats, phoneNumber, paymentMethod = 'mpesa' } = req.body;

        if (!courseId || !numberOfSeats) {
            return res.status(400).json({
                success: false,
                message: 'Course ID and number of seats required'
            });
        }

        const user = await User.findById(req.user.id);
        if (!user.isCorporateAdmin()) {
            return res.status(403).json({
                success: false,
                message: 'Only corporate accounts can make bulk purchases'
            });
        }

        const course = await Course.findById(courseId);
        if (!course) {
            return res.status(404).json({
                success: false,
                message: 'Course not found'
            });
        }

        // Calculate corporate pricing
        const totalAmount = course.getCorporatePrice(numberOfSeats);
        const pricePerSeat = totalAmount / numberOfSeats;
        const originalTotal = course.getEffectivePrice() * numberOfSeats;
        const discountAmount = originalTotal - totalAmount;
        const discountPercentage = ((discountAmount / originalTotal) * 100).toFixed(2);

        const batchId = `CORP-${Date.now()}-${req.user.id}`;
        const transactionId = generateTransactionId('CORP');

        let paymentResponse;

        if (paymentMethod === 'mpesa') {
            if (!phoneNumber) {
                return res.status(400).json({
                    success: false,
                    message: 'Phone number required for M-PESA payment'
                });
            }

            const formattedPhone = formatPhoneNumber(phoneNumber);
            const payload = {
                username: MYPAYD_ACC_USERNAME,
                channel: "MPESA",
                amount: Math.round(totalAmount),
                phone_number: formattedPhone,
                narration: `Corporate purchase: ${numberOfSeats} seats for ${course.title}`,
                currency: "KES",
                callback_url: MYPAYD_CALLBACK_URL
            };

            paymentResponse = await axios.post(MYPAYD_BASE_URL, payload, {
                headers: getMyPayDHeaders(),
                timeout: 30000
            });
        } else if (paymentMethod === 'card') {
            const payload = {
                amount: Math.round(totalAmount),
                email: user.corporateDetails.billingEmail || user.email,
                first_name: user.name.split(' ')[0],
                last_name: user.name.split(' ')[1] || 'Company',
                location: user.corporateDetails.companyAddress?.city || "Nairobi",
                username: MYPAYD_ACC_USERNAME,
                payment_method: "card",
                provider: "peach",
                callback_url: MYPAYD_CALLBACK_URL,
                reason: `Corporate purchase: ${numberOfSeats} seats for ${course.title}`,
                phone: user.corporateDetails.companyPhone || user.phone,
                currency: "KES"
            };

            paymentResponse = await axios.post(MYPAYD_BASE_URL, payload, {
                headers: getMyPayDHeaders(),
                timeout: 30000
            });
        }

        // Create payment record
        const payment = await Payment.create({
            student: req.user.id,
            course: courseId,
            amount: totalAmount,
            paymentMethod,
            transactionId,
            mypaydReference: paymentResponse.data.transaction_reference || paymentResponse.data.ref_id,
            phoneNumber: paymentMethod === 'mpesa' ? formatPhoneNumber(phoneNumber) : null,
            paymentLink: paymentMethod === 'card' ? (paymentResponse.data.payment_url || paymentResponse.data.checkout_url) : null,
            status: 'pending',
            gatewayResponse: paymentResponse.data,
            createdBy: req.user.id
        });

        // Create corporate purchase record
        const corporatePurchase = new CorporatePurchase({
            corporateAccount: req.user.id,
            course: courseId,
            numberOfSeats,
            seatsUsed: 0,
            pricePerSeat,
            totalAmount,
            originalTotalAmount: originalTotal,
            discountApplied: parseFloat(discountPercentage),
            discountType: 'bulk',
            payment: payment._id,
            paymentStatus: 'pending',
            batchId,
            purchasedBy: req.user.id,
            invoiceNumber: `INV-${Date.now()}`
        });

        await corporatePurchase.save();

        return res.status(200).json({
            success: true,
            message: `Corporate purchase of ${numberOfSeats} seats initiated`,
            corporatePurchase: {
                id: corporatePurchase._id,
                batchId: corporatePurchase.batchId,
                numberOfSeats,
                pricePerSeat,
                totalAmount,
                originalAmount: originalTotal,
                savings: discountAmount,
                discountPercentage: parseFloat(discountPercentage)
            },
            payment: {
                id: payment._id,
                transactionId: payment.transactionId,
                amount: payment.amount,
                status: payment.status,
                paymentLink: payment.paymentLink,
                reference: payment.mypaydReference
            }
        });

    } catch (error) {
        console.error('❌ Corporate purchase error:', error.response?.data || error.message);
        return res.status(error.response?.status || 500).json({
            success: false,
            message: error.response?.data?.message || 'Failed to initiate corporate purchase',
            details: error.response?.data
        });
    }
};

// 3️⃣ Webhook Handler - Enhanced for Corporate Purchases
exports.mypaydWebhook = async (req, res) => {
    try {
        const payload = req.body;
        console.log("📥 MyPayD Webhook Payload:", JSON.stringify(payload, null, 2));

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

        const payment = await Payment.findOne({
            $or: [
                { mypaydReference: reference },
                { transactionId: reference }
            ]
        }).populate('course', 'title');

        if (!payment) {
            console.log("❌ Payment not found for reference:", reference);
            return res.status(200).json({
                success: false,
                message: "Payment not found"
            });
        }

        // Determine status
        let newStatus = "processing";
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

        if (newStatus !== payment.status) {
            await payment.updateStatus(newStatus, payload.result_desc || 'Webhook update', 'webhook');

            // Check if this is a corporate purchase
            const corporatePurchase = await CorporatePurchase.findOne({ payment: payment._id });

            if (newStatus === "completed") {
                if (corporatePurchase) {
                    // Handle corporate purchase completion
                    corporatePurchase.paymentStatus = 'completed';
                    corporatePurchase.status = 'active';
                    await corporatePurchase.save();

                    console.log("✅ Corporate purchase activated");

                    // Send notification to corporate admin
                    try {
                        await sendNotification(payment.student, 'corporate_purchase_success', {
                            courseTitle: payment.course.title,
                            numberOfSeats: corporatePurchase.numberOfSeats,
                            totalAmount: corporatePurchase.totalAmount,
                            batchId: corporatePurchase.batchId
                        });
                    } catch (notifError) {
                        console.error("❌ Error sending corporate notification:", notifError);
                    }
                } else {
                    // Handle individual enrollment
                    const enrollment = await Enrollment.findOne({
                        student: payment.student,
                        course: payment.course._id,
                        payment: payment._id
                    });

                    if (enrollment) {
                        enrollment.status = 'active';
                        await enrollment.save();

                        await Course.findByIdAndUpdate(payment.course._id, {
                            $inc: { totalEnrollments: 1 }
                        });

                        console.log("✅ Individual enrollment activated");
                    }

                    // Send success notification
                    try {
                        await sendNotification(payment.student, 'payment_success', {
                            courseTitle: payment.course.title,
                            courseId: payment.course._id.toString(),
                            amount: payment.amount,
                            transactionReference: payment.transactionId
                        });
                    } catch (notifError) {
                        console.error("❌ Error sending notification:", notifError);
                    }
                }
            }

            if (newStatus === "failed") {
                if (corporatePurchase) {
                    corporatePurchase.paymentStatus = 'failed';
                    corporatePurchase.status = 'cancelled';
                    await corporatePurchase.save();
                }

                // Send failure notification
                try {
                    await sendNotification(payment.student, 'payment_failed', {
                        courseTitle: payment.course.title,
                        amount: payment.amount,
                        reason: payload.result_desc || 'Payment failed'
                    });
                } catch (notifError) {
                    console.error("❌ Error sending failure notification:", notifError);
                }
            }
        }

        return res.status(200).json({
            success: true,
            message: "Webhook processed successfully"
        });

    } catch (error) {
        console.error("❌ Webhook error:", error);
        return res.status(200).json({
            success: false,
            message: "Webhook processing failed",
            error: error.message
        });
    }
};

// Continue with existing methods (verifyPayment, getPaymentHistory, etc.)
// They remain the same as in your original file...

// Export existing methods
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

exports.testConnection = async (req, res) => {
    try {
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
            error: error.response?.data || error.message
        });
    }
};

// Continue with admin methods...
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
                .populate('student', 'name email phone')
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

exports.getPaymentById = async (req, res) => {
    try {
        const { id } = req.params;

        const payment = await Payment.findById(id)
            .populate('student', 'name email phone')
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

        payment.status = 'refunded';
        payment.refund = {
            amount: payment.amount,
            reason: reason || 'Course enrollment refund',
            processedAt: new Date(),
            refundedBy: req.user.id,
            status: 'completed'
        };
        await payment.save();

        // Remove enrollment or handle corporate purchase refund
        const corporatePurchase = await CorporatePurchase.findOne({ payment: payment._id });

        if (corporatePurchase) {
            corporatePurchase.status = 'cancelled';
            corporatePurchase.paymentStatus = 'refunded';
            await corporatePurchase.save();

            // Remove all enrollments created from this purchase
            await Enrollment.deleteMany({ corporateBatchId: corporatePurchase.batchId });
        } else {
            await Enrollment.findOneAndDelete({
                student: payment.student,
                course: payment.course._id
            });

            await Course.findByIdAndUpdate(payment.course._id, {
                $inc: { totalEnrollments: -1 }
            });
        }

        return res.json({
            success: true,
            message: 'Refund processed successfully',
            payment
        });

    } catch (error) {
        console.error('Refund error:', error.message);
        return res.status(500).json({
            success: false,
            message: 'Failed to process refund',
            error: error.message
        });
    }
};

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
            payment
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: 'Failed to check payment status',
            error: error.message
        });
    }
};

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
        await payment.updateStatus(status, 'Simulated webhook', 'manual');

        // Handle enrollment based on status
        const corporatePurchase = await CorporatePurchase.findOne({ payment: payment._id });

        if (status === 'completed') {
            if (corporatePurchase) {
                corporatePurchase.paymentStatus = 'completed';
                corporatePurchase.status = 'active';
                await corporatePurchase.save();
            } else {
                const enrollment = await Enrollment.findOne({
                    student: payment.student,
                    course: payment.course._id,
                    payment: payment._id
                });

                if (enrollment) {
                    enrollment.status = 'active';
                    await enrollment.save();

                    await Course.findByIdAndUpdate(payment.course._id, {
                        $inc: { totalEnrollments: 1 }
                    });
                }
            }

            try {
                await sendNotification(payment.student, 'payment_success', {
                    courseTitle: payment.course.title,
                    amount: payment.amount
                });
            } catch (notifError) {
                console.error("Error sending notification:", notifError);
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