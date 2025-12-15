const mongoose = require('mongoose');

const courseResourceSchema = new mongoose.Schema({
  title: {
    type: String,
    required: true
  },
  description: String,
  type: {
    type: String,
    enum: ['pdf', 'image', 'document', 'manual', 'guide', 'worksheet'],
    required: true
  },
  fileUrl: {
    type: String,
    required: true
  },
  fileName: String,
  fileSize: Number, // in bytes
  uploadedAt: {
    type: Date,
    default: Date.now
  },
  isDownloadable: {
    type: Boolean,
    default: true
  },
  order: {
    type: Number,
    default: 0
  }
});

// Quiz question schema with multiple choice and text answers
const quizQuestionSchema = new mongoose.Schema({
  question: {
    type: String,
    required: true
  },
  type: {
    type: String,
    enum: ['multiple-choice', 'true-false', 'short-answer'],
    required: true
  },
  options: [{
    text: String,
    isCorrect: Boolean
  }],
  correctAnswer: String, // For short-answer questions
  points: {
    type: Number,
    default: 1
  },
  explanation: String // Optional explanation for the answer
});

// Lesson schema with support for video, text, and quizzes
const lessonSchema = new mongoose.Schema({
  title: {
    type: String,
    required: true
  },
  type: {
    type: String,
    enum: ['video', 'reading', 'quiz'],
    required: true
  },
  content: String, // For text/reading content
  videoUrl: String, // For video lessons
  duration: {
    type: Number,
    default: 0
  },
  order: {
    type: Number,
    default: 0
  },
  quizQuestions: [quizQuestionSchema], // Array of quiz questions
  passingScore: {
    type: Number,
    default: 70 // Percentage needed to pass quiz
  }
});

// Module schema
const moduleSchema = new mongoose.Schema({
  title: {
    type: String,
    required: true
  },
  description: String,
  duration: {
    type: Number,
    default: 0
  },
  order: {
    type: Number,
    default: 0
  },
  lessons: [lessonSchema]
});

// Discount/Coupon schema
const discountSchema = new mongoose.Schema({
  code: {
    type: String,
    uppercase: true,
    trim: true,
    unique: true,
    sparse: true // Allows multiple null values
  },
  type: {
    type: String,
    enum: ['percentage', 'fixed'],
    required: true
  },
  value: {
    type: Number,
    required: true,
    min: 0
  },
  isActive: {
    type: Boolean,
    default: true
  },
  usageLimit: {
    type: Number,
    default: null // null means unlimited
  },
  usageCount: {
    type: Number,
    default: 0
  },
  validFrom: {
    type: Date,
    default: Date.now
  },
  validUntil: {
    type: Date,
    default: null // null means no expiration
  },
  applicableFor: {
    type: String,
    enum: ['all', 'individual', 'corporate'],
    default: 'all'
  },
  minPurchaseAmount: {
    type: Number,
    default: 0
  },
  description: String,
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  }
}, { timestamps: true });

// Main course schema
const courseSchema = new mongoose.Schema({
  title: {
    type: String,
    required: true,
    trim: true
  },
  description: {
    type: String,
    required: true
  },
  tutor: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  category: {
    type: String,
    required: true
  },
  level: {
    type: String,
    enum: ['beginner', 'intermediate', 'advanced'],
    default: 'beginner'
  },
  price: {
    type: Number,
    required: true,
    default: 0,
    min: 0
  },
  isFree: {
    type: Boolean,
    default: false
  },
  duration: {
    type: Number,
    default: 0
  },
  thumbnail: String,
  coverImage: String,
  learningOutcomes: [String],
  prerequisites: [String],
  modules: [moduleSchema],

  // Course-level resources (PDFs, manuals, images, etc.)
  resources: [courseResourceSchema],

  status: {
    type: String,
    enum: ['draft', 'pending', 'published', 'rejected'],
    default: 'draft'
  },
  rejectionReason: String,
  averageRating: {
    type: Number,
    default: 0
  },
  totalRatings: {
    type: Number,
    default: 0
  },
  totalEnrollments: {
    type: Number,
    default: 0
  },

  // Discount and pricing options
  discounts: [discountSchema],

  // Corporate pricing
  corporatePricing: {
    enabled: {
      type: Boolean,
      default: false
    },
    bulkDiscounts: [{
      minSeats: {
        type: Number,
        required: true,
        min: 1
      },
      discountPercentage: {
        type: Number,
        required: true,
        min: 0,
        max: 100
      }
    }],
    customQuote: {
      type: Boolean,
      default: false // If true, corporate clients must request custom quote
    }
  },

  // Sale/Promotional pricing
  salePrice: {
    type: Number,
    min: 0,
    default: null
  },
  saleActive: {
    type: Boolean,
    default: false
  },
  saleStartDate: {
    type: Date,
    default: null
  },
  saleEndDate: {
    type: Date,
    default: null
  }
}, {
  timestamps: true
});

// Middleware to automatically set isFree based on price
courseSchema.pre('save', async function () {
  this.isFree = this.price === 0;

  // Check if sale is active based on dates
  if (this.salePrice !== null && this.saleStartDate && this.saleEndDate) {
    const now = new Date();
    this.saleActive = now >= this.saleStartDate && now <= this.saleEndDate;
  }

  return;
});

// Middleware for findOneAndUpdate
courseSchema.pre('findOneAndUpdate', function () {
  const update = this.getUpdate();
  if (update.price !== undefined) {
    update.isFree = update.price === 0;
  }

  // Check sale status
  if (update.salePrice !== undefined || update.saleStartDate || update.saleEndDate) {
    const now = new Date();
    const startDate = update.saleStartDate || this.saleStartDate;
    const endDate = update.saleEndDate || this.saleEndDate;

    if (update.salePrice !== null && startDate && endDate) {
      update.saleActive = now >= startDate && now <= endDate;
    }
  }
});

// Method to get current effective price
courseSchema.methods.getEffectivePrice = function () {
  // Check if there's an active sale
  if (this.saleActive && this.salePrice !== null) {
    return this.salePrice;
  }
  return this.price;
};

// Method to calculate corporate price based on seats
courseSchema.methods.getCorporatePrice = function (numberOfSeats) {
  if (!this.corporatePricing.enabled) {
    return this.getEffectivePrice() * numberOfSeats;
  }

  // Find applicable bulk discount
  const applicableDiscount = this.corporatePricing.bulkDiscounts
    .filter(discount => numberOfSeats >= discount.minSeats)
    .sort((a, b) => b.discountPercentage - a.discountPercentage)[0];

  const basePrice = this.getEffectivePrice();

  if (applicableDiscount) {
    const discountAmount = (basePrice * applicableDiscount.discountPercentage) / 100;
    const pricePerSeat = basePrice - discountAmount;
    return pricePerSeat * numberOfSeats;
  }

  return basePrice * numberOfSeats;
};

// Method to validate and apply discount code
courseSchema.methods.validateDiscountCode = function (code) {
  const discount = this.discounts.find(d =>
    d.code === code.toUpperCase() &&
    d.isActive
  );

  if (!discount) {
    return { valid: false, message: 'Invalid discount code' };
  }

  // Check if expired
  if (discount.validUntil && new Date() > discount.validUntil) {
    return { valid: false, message: 'Discount code has expired' };
  }

  // Check if not yet valid
  if (discount.validFrom && new Date() < discount.validFrom) {
    return { valid: false, message: 'Discount code is not yet valid' };
  }

  // Check usage limit
  if (discount.usageLimit && discount.usageCount >= discount.usageLimit) {
    return { valid: false, message: 'Discount code usage limit reached' };
  }

  return { valid: true, discount };
};

// Method to apply discount code
courseSchema.methods.applyDiscountCode = async function (code) {
  const validation = this.validateDiscountCode(code);

  if (!validation.valid) {
    throw new Error(validation.message);
  }

  const discount = validation.discount;
  const basePrice = this.getEffectivePrice();

  // Check minimum purchase amount
  if (basePrice < discount.minPurchaseAmount) {
    throw new Error(`Minimum purchase amount of ${discount.minPurchaseAmount} required`);
  }

  let finalPrice;
  if (discount.type === 'percentage') {
    const discountAmount = (basePrice * discount.value) / 100;
    finalPrice = basePrice - discountAmount;
  } else {
    finalPrice = Math.max(0, basePrice - discount.value);
  }

  // Increment usage count
  discount.usageCount += 1;
  await this.save();

  return {
    originalPrice: basePrice,
    discountAmount: basePrice - finalPrice,
    finalPrice,
    discountCode: code,
    discountType: discount.type,
    discountValue: discount.value
  };
};

// Method to get resources by type
courseSchema.methods.getResourcesByType = function (type) {
  return this.resources.filter(resource => resource.type === type);
};

// Method to get all PDFs
courseSchema.methods.getPDFResources = function () {
  return this.resources.filter(resource =>
    resource.type === 'pdf' ||
    resource.type === 'document' ||
    resource.type === 'manual'
  );
};

// Method to get all images
courseSchema.methods.getImageResources = function () {
  return this.resources.filter(resource => resource.type === 'image');
};

// Index for discount code lookups
courseSchema.index({ 'discounts.code': 1 });
courseSchema.index({ saleActive: 1 });

module.exports = mongoose.model('Course', courseSchema);