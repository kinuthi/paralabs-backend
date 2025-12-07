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
    enum: ['active', 'completed', 'dropped'],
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
  certificateId: String
}, {
  timestamps: true
});

// Compound index to prevent duplicate enrollments
enrollmentSchema.index({ student: 1, course: 1 }, { unique: true });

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

module.exports = mongoose.model('Enrollment', enrollmentSchema);