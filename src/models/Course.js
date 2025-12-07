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
  }
}, {
  timestamps: true
});

// Middleware to automatically set isFree based on price
courseSchema.pre('save', async function () {
  this.isFree = this.price === 0;
  return;
});

// Middleware for findOneAndUpdate
courseSchema.pre('findOneAndUpdate', function () {
  const update = this.getUpdate();
  if (update.price !== undefined) {
    update.isFree = update.price === 0;
  }
});

// Method to get resources by type
courseSchema.methods.getResourcesByType = function (type) {
  return this.resources.filter(resource => resource.type === type);
};

// Method to get all PDFs
courseSchema.methods.getPDFResources = function () {
  return this.resources.filter(resource => resource.type === 'pdf' || resource.type === 'document' || resource.type === 'manual');
};

// Method to get all images
courseSchema.methods.getImageResources = function () {
  return this.resources.filter(resource => resource.type === 'image');
};

module.exports = mongoose.model('Course', courseSchema);