const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  type: {
    type: String,
    enum: [
      // Existing notification types
      'enrollment',
      'course_approved',
      'course_rejected',
      'course_pending_approval',
      'new_course',
      'payment_success',
      'course_completed',
      'student_completed_course',
      'new_review',
      'role_changed',
      'contact_message',
      'system',

      // Live session notification types
      'live_session_scheduled',
      'live_session_updated',
      'session_join_request',
      'session_request_approved',
      'session_request_rejected',
      'added_to_session',
      'removed_from_session',
      'session_started',
      'session_ended',
      'session_cancelled'
    ],
    required: true
  },
  title: {
    type: String,
    required: true
  },
  message: {
    type: String,
    required: true
  },
  data: {
    type: mongoose.Schema.Types.Mixed,
    default: {}
  },
  // Add relatedId and relatedModel for better notification tracking
  relatedId: {
    type: mongoose.Schema.Types.ObjectId
  },
  relatedModel: {
    type: String,
    enum: ['Course', 'Enrollment', 'Payment', 'Review', 'LiveSession', 'User', null]
  },
  read: {
    type: Boolean,
    default: false
  },
  readAt: {
    type: Date
  }
}, {
  timestamps: true
});

// Index for faster queries
notificationSchema.index({ user: 1, read: 1, createdAt: -1 });
notificationSchema.index({ user: 1, type: 1 });
notificationSchema.index({ relatedId: 1, relatedModel: 1 });

module.exports = mongoose.model('Notification', notificationSchema);