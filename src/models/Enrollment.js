const mongoose = require('mongoose');

// Quiz attempt schema to track quiz submissions
const quizAttemptSchema = new mongoose.Schema({
  lessonId: {
    type: String,
    required: true
  },
  moduleId: {
    type: String,
    required: true
  },
  answers: [{
    questionId: String,
    selectedAnswer: String, // For multiple choice
    textAnswer: String, // For short answer
    isCorrect: Boolean
  }],
  score: {
    type: Number,
    default: 0
  },
  totalPoints: {
    type: Number,
    default: 0
  },
  percentage: {
    type: Number,
    default: 0
  },
  passed: {
    type: Boolean,
    default: false
  },
  attemptNumber: {
    type: Number,
    default: 1
  },
  submittedAt: {
    type: Date,
    default: Date.now
  }
});

// Completed lesson schema with additional tracking
const completedLessonSchema = new mongoose.Schema({
  lessonId: {
    type: String,
    required: true
  },
  moduleId: {
    type: String,
    required: true
  },
  completedAt: {
    type: Date,
    default: Date.now
  },
  type: {
    type: String,
    enum: ['video', 'reading', 'quiz']
  },
  quizPassed: Boolean, // Track if quiz was passed
  quizScore: Number // Store quiz score
});

// Resource download tracking
const resourceDownloadSchema = new mongoose.Schema({
  resourceId: {
    type: String,
    required: true
  },
  downloadedAt: {
    type: Date,
    default: Date.now
  }
});

const enrollmentSchema = new mongoose.Schema({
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
  status: {
    type: String,
    enum: ['active', 'completed', 'dropped', 'pending'],
    default: 'active'
  },
  progress: {
    type: Number,
    default: 0,
    min: 0,
    max: 100
  },
  completedLessons: [completedLessonSchema],
  quizAttempts: [quizAttemptSchema],
  resourceDownloads: [resourceDownloadSchema], // Track resource downloads
  lastAccessedAt: {
    type: Date,
    default: Date.now
  },
  completedAt: Date, // Date when course was fully completed
  certificateIssued: {
    type: Boolean,
    default: false
  },
  certificateId: String,

  // Corporate enrollment fields
  isCorporatePurchase: {
    type: Boolean,
    default: false
  },
  corporateAccount: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User' // Reference to the corporate account that purchased
  },
  corporateBatchId: {
    type: String, // Group enrollments from same corporate purchase
    index: true
  },
  assignedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User' // Corporate admin who assigned the course
  },
  assignedAt: {
    type: Date
  },

  // Payment and discount tracking
  payment: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Payment'
  },
  amountPaid: {
    type: Number,
    default: 0
  },
  originalPrice: {
    type: Number // Store original price before discount
  },
  discountApplied: {
    type: Number,
    default: 0 // Discount percentage or amount
  },
  discountType: {
    type: String,
    enum: ['percentage', 'fixed', 'coupon', 'corporate', null],
    default: null
  },
  discountCode: {
    type: String,
    trim: true
  },
  finalPrice: {
    type: Number // Final price after discount
  },

  // Metadata
  enrollmentSource: {
    type: String,
    enum: ['individual', 'corporate', 'admin', 'bulk'],
    default: 'individual'
  },
  notes: String // For corporate admin notes
}, {
  timestamps: true
});

// Compound index to prevent duplicate enrollments
enrollmentSchema.index({ student: 1, course: 1 }, { unique: true });

// Additional indexes for corporate queries
enrollmentSchema.index({ corporateAccount: 1, status: 1 });
enrollmentSchema.index({ corporateBatchId: 1 });
enrollmentSchema.index({ isCorporatePurchase: 1 });

// Method to calculate progress
enrollmentSchema.methods.calculateProgress = function (totalLessons) {
  if (totalLessons === 0) return 0;
  this.progress = Math.round((this.completedLessons.length / totalLessons) * 100);
  return this.progress;
};

// Method to check if lesson is completed
enrollmentSchema.methods.isLessonCompleted = function (lessonId) {
  return this.completedLessons.some(
    lesson => lesson.lessonId.toString() === lessonId.toString()
  );
};

// Method to get quiz attempts for a lesson
enrollmentSchema.methods.getQuizAttempts = function (lessonId) {
  return this.quizAttempts.filter(
    attempt => attempt.lessonId.toString() === lessonId.toString()
  );
};

// Method to get best quiz score for a lesson
enrollmentSchema.methods.getBestQuizScore = function (lessonId) {
  const attempts = this.getQuizAttempts(lessonId);
  if (attempts.length === 0) return null;
  return Math.max(...attempts.map(a => a.percentage));
};

// Method to track resource download
enrollmentSchema.methods.trackResourceDownload = function (resourceId) {
  const existingDownload = this.resourceDownloads.find(
    d => d.resourceId.toString() === resourceId.toString()
  );

  if (!existingDownload) {
    this.resourceDownloads.push({ resourceId });
  }

  return this.save();
};

// Method to check if resource was downloaded
enrollmentSchema.methods.hasDownloadedResource = function (resourceId) {
  return this.resourceDownloads.some(
    d => d.resourceId.toString() === resourceId.toString()
  );
};

// Method to calculate discount amount
enrollmentSchema.methods.calculateDiscount = function (originalPrice, discountValue, discountType) {
  if (discountType === 'percentage') {
    return (originalPrice * discountValue) / 100;
  } else if (discountType === 'fixed') {
    return Math.min(discountValue, originalPrice); // Discount can't exceed price
  }
  return 0;
};

// Method to apply discount
enrollmentSchema.methods.applyDiscount = function (originalPrice, discountValue, discountType, discountCode = null) {
  this.originalPrice = originalPrice;
  this.discountApplied = discountValue;
  this.discountType = discountType;
  this.discountCode = discountCode;

  const discountAmount = this.calculateDiscount(originalPrice, discountValue, discountType);
  this.finalPrice = Math.max(0, originalPrice - discountAmount);
  this.amountPaid = this.finalPrice;

  return this.finalPrice;
};

// Static method to get corporate enrollments
enrollmentSchema.statics.getCorporateEnrollments = async function (corporateAccountId, options = {}) {
  const query = { corporateAccount: corporateAccountId };

  if (options.status) {
    query.status = options.status;
  }

  if (options.batchId) {
    query.corporateBatchId = options.batchId;
  }

  return this.find(query)
    .populate('student', 'name email department position')
    .populate('course', 'title category level')
    .sort({ createdAt: -1 });
};

// Static method to get batch enrollment statistics
enrollmentSchema.statics.getBatchStatistics = async function (batchId) {
  const stats = await this.aggregate([
    { $match: { corporateBatchId: batchId } },
    {
      $group: {
        _id: '$status',
        count: { $sum: 1 },
        averageProgress: { $avg: '$progress' }
      }
    }
  ]);

  const totalEnrollments = await this.countDocuments({ corporateBatchId: batchId });

  return {
    totalEnrollments,
    statusBreakdown: stats,
    batchId
  };
};

// Static method to create bulk corporate enrollments
enrollmentSchema.statics.createBulkCorporateEnrollments = async function (enrollmentData) {
  const {
    studentIds,
    courseId,
    corporateAccountId,
    assignedBy,
    discountValue = 0,
    discountType = 'corporate',
    originalPrice = 0
  } = enrollmentData;

  const batchId = `CORP-${Date.now()}-${corporateAccountId}`;
  const enrollments = [];

  for (const studentId of studentIds) {
    const enrollment = {
      student: studentId,
      course: courseId,
      isCorporatePurchase: true,
      corporateAccount: corporateAccountId,
      corporateBatchId: batchId,
      assignedBy,
      assignedAt: new Date(),
      enrollmentSource: 'corporate',
      originalPrice,
      discountApplied: discountValue,
      discountType
    };

    // Calculate final price
    const discountAmount = discountType === 'percentage'
      ? (originalPrice * discountValue) / 100
      : Math.min(discountValue, originalPrice);

    enrollment.finalPrice = Math.max(0, originalPrice - discountAmount);
    enrollment.amountPaid = enrollment.finalPrice;

    enrollments.push(enrollment);
  }

  return this.insertMany(enrollments, { ordered: false });
};

// Pre-save middleware to set default values
enrollmentSchema.pre('save', async function () {
  // If corporate purchase, ensure fields are set
  if (this.isCorporatePurchase && !this.corporateBatchId) {
    this.corporateBatchId = `CORP-${Date.now()}-${this.corporateAccount}`;
  }

  // Set assigned date if not set
  if (this.isCorporatePurchase && !this.assignedAt) {
    this.assignedAt = new Date();
  }

  return;
});

module.exports = mongoose.model('Enrollment', enrollmentSchema);