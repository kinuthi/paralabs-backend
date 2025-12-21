const mongoose = require('mongoose');

const corporatePurchaseSchema = new mongoose.Schema({
    corporateAccount: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    course: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Course',
        required: true
    },

    // Purchase details
    numberOfSeats: {
        type: Number,
        required: true,
        min: 1
    },
    seatsUsed: {
        type: Number,
        default: 0
    },
    seatsAvailable: {
        type: Number
    },

    // Pricing information
    pricePerSeat: {
        type: Number,
        required: true
    },
    totalAmount: {
        type: Number,
        required: true
    },
    discountApplied: {
        type: Number,
        default: 0
    },
    discountType: {
        type: String,
        enum: ['percentage', 'fixed', 'bulk', 'coupon', null],
        default: null
    },
    discountCode: String,
    originalTotalAmount: {
        type: Number
    },

    // Payment tracking
    payment: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Payment'
    },
    paymentStatus: {
        type: String,
        enum: ['pending', 'completed', 'failed', 'refunded'],
        default: 'pending'
    },

    // Purchase metadata
    batchId: {
        type: String,
        required: true,
        unique: true,
        index: true
    },
    status: {
        type: String,
        enum: ['active', 'expired', 'depleted', 'cancelled'],
        default: 'active'
    },
    purchasedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },

    // Validity period
    validFrom: {
        type: Date,
        default: Date.now
    },
    validUntil: {
        type: Date,
        default: function () {
            // Default to 1 year from purchase
            const date = new Date();
            date.setFullYear(date.getFullYear() + 1);
            return date;
        }
    },

    // Assigned employees
    assignedTo: [{
        user: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User'
        },
        enrollment: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Enrollment'
        },
        assignedAt: {
            type: Date,
            default: Date.now
        },
        assignedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User'
        }
    }],

    // Invoice details
    invoiceNumber: {
        type: String,
        unique: true,
        sparse: true
    },
    invoiceUrl: String,

    // Notes and communication
    notes: String,
    internalNotes: String, // For admin use only

    // Auto-assignment settings
    autoAssign: {
        enabled: {
            type: Boolean,
            default: false
        },
        emailDomains: [String], // Auto-assign to users with these email domains
        departments: [String] // Auto-assign to users in these departments
    }
}, {
    timestamps: true
});

// Calculate seats available before save
corporatePurchaseSchema.pre('save', async function () {
    this.seatsAvailable = this.numberOfSeats - this.seatsUsed;

    // Check if depleted
    if (this.seatsAvailable <= 0 && this.status === 'active') {
        this.status = 'depleted';
    }

    // Check if expired
    if (this.validUntil && new Date() > this.validUntil && this.status === 'active') {
        this.status = 'expired';
    }

    return;
});

// Method to assign seat to user
corporatePurchaseSchema.methods.assignSeat = async function (userId, enrollmentId, assignedBy) {
    if (this.seatsAvailable <= 0) {
        throw new Error('No seats available');
    }

    if (this.status !== 'active') {
        throw new Error(`Purchase is ${this.status}`);
    }

    if (new Date() > this.validUntil) {
        throw new Error('Purchase has expired');
    }

    // Check if user already assigned
    const alreadyAssigned = this.assignedTo.some(
        assignment => assignment.user.toString() === userId.toString()
    );

    if (alreadyAssigned) {
        throw new Error('User already assigned to this course');
    }

    this.assignedTo.push({
        user: userId,
        enrollment: enrollmentId,
        assignedBy,
        assignedAt: new Date()
    });

    this.seatsUsed += 1;
    this.seatsAvailable = this.numberOfSeats - this.seatsUsed;

    if (this.seatsAvailable <= 0) {
        this.status = 'depleted';
    }

    return this.save();
};

// Method to unassign seat from user
corporatePurchaseSchema.methods.unassignSeat = async function (userId) {
    const assignmentIndex = this.assignedTo.findIndex(
        assignment => assignment.user.toString() === userId.toString()
    );

    if (assignmentIndex === -1) {
        throw new Error('User not assigned to this course');
    }

    this.assignedTo.splice(assignmentIndex, 1);
    this.seatsUsed -= 1;
    this.seatsAvailable = this.numberOfSeats - this.seatsUsed;

    if (this.status === 'depleted' && this.seatsAvailable > 0) {
        this.status = 'active';
    }

    return this.save();
};

// Static method to get corporate purchase statistics
corporatePurchaseSchema.statics.getCorporateStatistics = async function (corporateAccountId) {
    const stats = await this.aggregate([
        { $match: { corporateAccount: mongoose.Types.ObjectId(corporateAccountId) } },
        {
            $group: {
                _id: '$status',
                count: { $sum: 1 },
                totalSeats: { $sum: '$numberOfSeats' },
                usedSeats: { $sum: '$seatsUsed' },
                totalSpent: { $sum: '$totalAmount' }
            }
        }
    ]);

    const totalPurchases = await this.countDocuments({
        corporateAccount: corporateAccountId
    });

    return {
        totalPurchases,
        breakdown: stats
    };
};

// Static method to get active purchases for a course
corporatePurchaseSchema.statics.getActivePurchases = async function (corporateAccountId, courseId) {
    return this.find({
        corporateAccount: corporateAccountId,
        course: courseId,
        status: 'active',
        seatsAvailable: { $gt: 0 },
        validUntil: { $gt: new Date() }
    });
};

// Indexes
corporatePurchaseSchema.index({ corporateAccount: 1, status: 1 });
corporatePurchaseSchema.index({ course: 1, status: 1 });
corporatePurchaseSchema.index({ batchId: 1 });
corporatePurchaseSchema.index({ validUntil: 1 });
corporatePurchaseSchema.index({ 'assignedTo.user': 1 });

// Compound indexes
corporatePurchaseSchema.index({ corporateAccount: 1, course: 1 });
corporatePurchaseSchema.index({ status: 1, validUntil: 1 });

// Export with check to prevent duplicate model registration
module.exports = mongoose.models.CorporatePurchase || mongoose.model('CorporatePurchase', corporatePurchaseSchema);