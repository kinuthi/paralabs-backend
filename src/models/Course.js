const mongoose = require('mongoose');

const moduleSchema = new mongoose.Schema({
  title: String,
  description: String,
  duration: Number,
  lessons: [{
    title: String,
    type: { type: String, enum: ['video', 'text', 'quiz', 'assignment'] },
    content: String,
    videoUrl: String,
    duration: Number
  }]
});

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
  learningOutcomes: [String],
  prerequisites: [String],
  modules: [moduleSchema],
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
// Updated to use async function without next parameter (Mongoose 7+)
courseSchema.pre('save', async function() {
  this.isFree = this.price === 0;
  return;
});

// Middleware for findOneAndUpdate
courseSchema.pre('findOneAndUpdate', function() {
  const update = this.getUpdate();
  if (update.price !== undefined) {
    update.isFree = update.price === 0;
  }
});

module.exports = mongoose.model('Course', courseSchema);
