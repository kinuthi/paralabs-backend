const Payment = require('../models/Payment');
const Enrollment = require('../models/Enrollment');
const Course = require('../models/Course');
const axios = require('axios');

exports.initiateMpesaPayment = async (req, res) => {
    try {
        const { courseId, phoneNumber } = req.body;

        const course = await Course.findById(courseId);
        if (!course) {
            return res.status(404).json({ message: 'Course not found' });
        }

        const existingEnrollment = await Enrollment.findOne({
            student: req.user.id,
            course: courseId
        });

        if (existingEnrollment) {
            return res.status(400).json({ message: 'Already enrolled in this course' });
        }

        const timestamp = new Date().toISOString().replace(/[^0-9]/g, '').slice(0, -3);
        const password = Buffer.from(
            `${process.env.MPESA_SHORTCODE}${process.env.MPESA_PASSKEY}${timestamp}`
        ).toString('base64');

        const transactionId = `CSK${Date.now()}`;

        const mpesaResponse = await axios.post(
            'https://sandbox.safaricom.co.ke/mpesa/stkpush/v1/processrequest',
            {
                BusinessShortCode: process.env.MPESA_SHORTCODE,
                Password: password,
                Timestamp: timestamp,
                TransactionType: 'CustomerPayBillOnline',
                Amount: course.price,
                PartyA: phoneNumber,
                PartyB: process.env.MPESA_SHORTCODE,
                PhoneNumber: phoneNumber,
                CallBackURL: process.env.MPESA_CALLBACK_URL,
                AccountReference: transactionId,
                TransactionDesc: `Payment for ${course.title}`
            },
            {
                headers: {
                    Authorization: `Bearer ${await getMpesaAccessToken()}`
                }
            }
        );

        const payment = await Payment.create({
            student: req.user.id,
            course: courseId,
            amount: course.price,
            paymentMethod: 'mpesa',
            transactionId,
            phoneNumber,
            status: 'processing',
            metadata: mpesaResponse.data
        });

        res.json({
            success: true,
            message: 'Payment initiated. Please complete on your phone',
            payment
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.mpesaCallback = async (req, res) => {
    try {
        const { Body } = req.body;

        if (Body.stkCallback.ResultCode === 0) {
            const metadata = Body.stkCallback.CallbackMetadata;
            const mpesaReceiptNumber = metadata.Item.find(item => item.Name === 'MpesaReceiptNumber').Value;

            const payment = await Payment.findOne({
                transactionId: Body.stkCallback.CheckoutRequestID
            });

            if (payment) {
                payment.status = 'completed';
                payment.mpesaReceiptNumber = mpesaReceiptNumber;
                await payment.save();

                await Enrollment.create({
                    student: payment.student,
                    course: payment.course
                });

                await Course.findByIdAndUpdate(payment.course, {
                    $inc: { totalEnrollments: 1 }
                });
            }
        }

        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.initiatePaystackPayment = async (req, res) => {
    try {
        const { courseId } = req.body;

        const course = await Course.findById(courseId);
        if (!course) {
            return res.status(404).json({ message: 'Course not found' });
        }

        const transactionId = `CSK${Date.now()}`;

        const paystackResponse = await axios.post(
            'https://api.paystack.co/transaction/initialize',
            {
                email: req.user.email,
                amount: course.price * 100,
                reference: transactionId,
                callback_url: `${process.env.CLIENT_URL}/payment/verify`
            },
            {
                headers: {
                    Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`
                }
            }
        );

        const payment = await Payment.create({
            student: req.user.id,
            course: courseId,
            amount: course.price,
            paymentMethod: 'paystack',
            transactionId,
            status: 'processing',
            paystackReference: transactionId
        });

        res.json({
            success: true,
            authorizationUrl: paystackResponse.data.data.authorization_url,
            payment
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.verifyPaystackPayment = async (req, res) => {
    try {
        const { reference } = req.params;

        const verifyResponse = await axios.get(
            `https://api.paystack.co/transaction/verify/${reference}`,
            {
                headers: {
                    Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`
                }
            }
        );

        if (verifyResponse.data.data.status === 'success') {
            const payment = await Payment.findOne({ transactionId: reference });

            if (payment) {
                payment.status = 'completed';
                await payment.save();

                await Enrollment.create({
                    student: payment.student,
                    course: payment.course
                });

                await Course.findByIdAndUpdate(payment.course, {
                    $inc: { totalEnrollments: 1 }
                });
            }

            res.json({
                success: true,
                message: 'Payment verified successfully',
                payment
            });
        } else {
            res.status(400).json({ message: 'Payment verification failed' });
        }
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.getPaymentHistory = async (req, res) => {
    try {
        const payments = await Payment.find({ student: req.user.id })
            .populate('course', 'title price')
            .sort('-createdAt');

        res.json({
            success: true,
            count: payments.length,
            payments
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

async function getMpesaAccessToken() {
    const auth = Buffer.from(
        `${process.env.MPESA_CONSUMER_KEY}:${process.env.MPESA_CONSUMER_SECRET}`
    ).toString('base64');

    const response = await axios.get(
        'https://sandbox.safaricom.co.ke/oauth/v1/generate?grant_type=client_credentials',
        {
            headers: {
                Authorization: `Basic ${auth}`
            }
        }
    );

    return response.data.access_token;
}