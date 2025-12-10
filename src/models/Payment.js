const mongoose = require('mongoose');

const paymentSchema = new mongoose.Schema({
    student: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    course: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Course',
        required: true
    },
    amount: {
        type: Number,
        required: true,
        min: [0, 'Amount cannot be negative']
    },
    currency: {
        type: String,
        default: 'KES',
        enum: ['KES', 'USD', 'EUR', 'GBP']
    },
    paymentMethod: {
        type: String,
        enum: ['mpesa', 'card'],
        default: 'mpesa',
        required: true
    },
    paymentProvider: {
        type: String,
        enum: ['mypayd', 'peach', 'stripe', 'paypal', null],
        default: null
    },
    transactionId: {
        type: String,
        required: true,
        unique: true
    },
    mypaydReference: {
        type: String,
        unique: true,
        sparse: true,
        index: true
    },
    // For M-Pesa payments
    phoneNumber: {
        type: String,
        validate: {
            validator: function (v) {
                // Only validate if payment method is mpesa
                if (this.paymentMethod !== 'mpesa') return true;
                return /^(254|0)[0-9]{9}$/.test(v);
            },
            message: props => `${props.value} is not a valid phone number for Kenya`
        }
    },
    // For card payments
    cardDetails: {
        lastFour: String,
        brand: {
            type: String,
            enum: ['visa', 'mastercard', 'amex', 'discover', 'other', null],
            default: null
        },
        expiryMonth: String,
        expiryYear: String,
        holderName: String,
        country: String,
        funding: {
            type: String,
            enum: ['credit', 'debit', 'prepaid', 'unknown', null],
            default: null
        }
    },
    status: {
        type: String,
        enum: ['pending', 'processing', 'completed', 'failed', 'refunded', 'cancelled', 'requires_action'],
        default: 'pending'
    },
    statusHistory: [{
        status: {
            type: String,
            enum: ['pending', 'processing', 'completed', 'failed', 'refunded', 'cancelled', 'requires_action']
        },
        timestamp: {
            type: Date,
            default: Date.now
        },
        reason: String,
        source: {
            type: String,
            enum: ['user', 'system', 'webhook', 'manual', 'gateway']
        }
    }],
    paymentLink: String,
    redirectUrl: String,
    requiresRedirect: {
        type: Boolean,
        default: false
    },
    // For 3D Secure or additional verification
    nextAction: {
        type: {
            type: String,
            enum: ['redirect_to_url', 'use_stripe_sdk', 'wechat_pay_display_qr_code', 'alipay_handle_redirect', null],
            default: null
        },
        url: String,
        data: mongoose.Schema.Types.Mixed
    },
    // Metadata for storing payment gateway responses
    gatewayResponse: mongoose.Schema.Types.Mixed,

    // Webhook data from payment providers
    webhookData: [{
        event: String,
        data: mongoose.Schema.Types.Mixed,
        receivedAt: {
            type: Date,
            default: Date.now
        },
        signature: String,
        verified: Boolean
    }],

    // For refunds
    refund: {
        amount: Number,
        reason: String,
        processedAt: Date,
        refundedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User'
        },
        gatewayReference: String,
        status: {
            type: String,
            enum: ['pending', 'processing', 'completed', 'failed', null],
            default: null
        }
    },

    // Analytics and tracking
    ipAddress: String,
    userAgent: String,
    deviceInfo: {
        type: {
            type: String,
            enum: ['mobile', 'tablet', 'desktop', 'unknown']
        },
        os: String,
        browser: String
    },

    // Admin notes
    notes: String,

    // Audit trail
    createdBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    updatedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
    }
}, {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true }
});

// Virtual property for formatted amount
paymentSchema.virtual('formattedAmount').get(function () {
    return new Intl.NumberFormat('en-KE', {
        style: 'currency',
        currency: this.currency || 'KES'
    }).format(this.amount);
});

// Virtual property for display status
paymentSchema.virtual('displayStatus').get(function () {
    const statusMap = {
        'pending': { label: 'Pending', color: 'warning', icon: 'clock' },
        'processing': { label: 'Processing', color: 'info', icon: 'sync' },
        'completed': { label: 'Completed', color: 'success', icon: 'check-circle' },
        'failed': { label: 'Failed', color: 'danger', icon: 'x-circle' },
        'refunded': { label: 'Refunded', color: 'secondary', icon: 'refresh-cw' },
        'cancelled': { label: 'Cancelled', color: 'dark', icon: 'slash' },
        'requires_action': { label: 'Action Required', color: 'warning', icon: 'alert-circle' }
    };
    return statusMap[this.status] || { label: this.status, color: 'secondary', icon: 'help-circle' };
});

// Virtual property for display payment method
paymentSchema.virtual('displayMethod').get(function () {
    const methodMap = {
        'mpesa': { label: 'M-Pesa', icon: 'phone', color: 'green' },
        'card': { label: 'Card Payment', icon: 'credit-card', color: 'blue' }
    };
    return methodMap[this.paymentMethod] || { label: this.paymentMethod, icon: 'dollar-sign', color: 'gray' };
});

// Method to update status with history tracking
paymentSchema.methods.updateStatus = function (newStatus, reason = '', source = 'system') {
    const oldStatus = this.status;
    this.status = newStatus;

    this.statusHistory.push({
        status: newStatus,
        reason,
        source,
        previousStatus: oldStatus
    });

    return this.save();
};

// Method to add webhook data
paymentSchema.methods.addWebhook = function (event, data, signature, verified = false) {
    this.webhookData.push({
        event,
        data,
        signature,
        verified,
        receivedAt: new Date()
    });

    return this.save();
};

// Method to check if payment is successful
paymentSchema.methods.isSuccessful = function () {
    return this.status === 'completed';
};

// Method to check if payment can be refunded
paymentSchema.methods.canRefund = function () {
    return this.status === 'completed' && !this.refund;
};

// Static method to get total revenue
paymentSchema.statics.getTotalRevenue = async function () {
    const result = await this.aggregate([
        { $match: { status: 'completed' } },
        { $group: { _id: null, total: { $sum: '$amount' } } }
    ]);

    return result.length > 0 ? result[0].total : 0;
};

// Static method to get payment statistics
paymentSchema.statics.getStatistics = async function (startDate, endDate) {
    const matchStage = {
        createdAt: {
            $gte: startDate || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000), // Default: last 30 days
            $lte: endDate || new Date()
        }
    };

    const stats = await this.aggregate([
        { $match: matchStage },
        {
            $facet: {
                totalPayments: [
                    { $count: 'count' }
                ],
                revenueByMethod: [
                    { $match: { status: 'completed' } },
                    {
                        $group: {
                            _id: '$paymentMethod',
                            count: { $sum: 1 },
                            total: { $sum: '$amount' },
                            average: { $avg: '$amount' }
                        }
                    },
                    { $sort: { total: -1 } }
                ],
                statusDistribution: [
                    {
                        $group: {
                            _id: '$status',
                            count: { $sum: 1 }
                        }
                    }
                ],
                dailyRevenue: [
                    { $match: { status: 'completed' } },
                    {
                        $group: {
                            _id: {
                                $dateToString: {
                                    format: '%Y-%m-%d',
                                    date: '$createdAt'
                                }
                            },
                            count: { $sum: 1 },
                            total: { $sum: '$amount' }
                        }
                    },
                    { $sort: { _id: 1 } },
                    { $limit: 30 }
                ],
                topCourses: [
                    { $match: { status: 'completed' } },
                    {
                        $group: {
                            _id: '$course',
                            count: { $sum: 1 },
                            total: { $sum: '$amount' }
                        }
                    },
                    { $sort: { total: -1 } },
                    { $limit: 10 }
                ]
            }
        }
    ]);

    return stats[0];
};

// Indexes for optimized queries
paymentSchema.index({ student: 1, createdAt: -1 });
paymentSchema.index({ mypaydReference: 1 });
paymentSchema.index({ status: 1 });
paymentSchema.index({ paymentMethod: 1 });
paymentSchema.index({ 'cardDetails.lastFour': 1 });
paymentSchema.index({ createdAt: 1 });
paymentSchema.index({ amount: 1 });
paymentSchema.index({ 'statusHistory.timestamp': 1 });
paymentSchema.index({ course: 1, status: 1 });

// Compound indexes
paymentSchema.index({ student: 1, status: 1 });
paymentSchema.index({ paymentMethod: 1, status: 1 });
paymentSchema.index({ createdAt: 1, status: 1 });

// Pre-save middleware to ensure createdBy is set
paymentSchema.pre('save', async function () {
    if (this.isNew && !this.createdBy) {
        this.createdBy = this.student;
    }

    // Automatically set requiresRedirect for card payments that need 3DS
    if (this.paymentMethod === 'card' && this.nextAction && this.nextAction.type === 'redirect_to_url') {
        this.requiresRedirect = true;
        this.redirectUrl = this.nextAction.url;
    }

    // Track status changes
    if (this.isModified('status') && !this.isNew) {
        this.statusHistory.push({
            status: this.status,
            timestamp: new Date(),
            source: 'system'
        });
    }

    return;
});

// Post-save middleware for analytics
paymentSchema.post('save', function (doc) {
    // You could add analytics logging here
    console.log(`Payment ${doc.transactionId} saved with status: ${doc.status}`);
});

module.exports = mongoose.model('Payment', paymentSchema);