const express = require('express');
const router = express.Router();
const liveSessionController = require('../controllers/liveSessionController');
const { protect, authorize } = require('../middleware/auth');
const { uploadRecording } = require('../config/upload');

// All routes require authentication
router.use(protect);

// ============================================
// GENERAL ROUTES (All authenticated users)
// ============================================

// Get my sessions (as tutor or participant)
router.get('/my-sessions', liveSessionController.getMySessions);

// Get sessions for a specific course
router.get('/course/:courseId', liveSessionController.getCourseSessions);

// Get single session details
router.get('/:sessionId', liveSessionController.getSession);

// Join session
router.post('/:sessionId/join', liveSessionController.joinSession);

// Leave session
router.post('/:sessionId/leave', liveSessionController.leaveSession);

// Update own media state (mute, video, screen share)
router.put('/:sessionId/media-state', liveSessionController.updateMediaState);

// Get chat messages
router.get('/:sessionId/chat', liveSessionController.getChatMessages);

// Send chat message
router.post('/:sessionId/chat', liveSessionController.sendChatMessage);

// ============================================
// STUDENT ROUTES
// ============================================

// Request to join session
router.post('/:sessionId/request-join', authorize('student'), liveSessionController.requestJoinSession);

// ============================================
// TUTOR ROUTES
// ============================================

// Create new session
router.post('/', authorize('tutor', 'admin'), liveSessionController.createSession);

// Update session
router.put('/:sessionId', authorize('tutor', 'admin'), liveSessionController.updateSession);

// Delete session
router.delete('/:sessionId', authorize('tutor', 'admin'), liveSessionController.deleteSession);

// Add participants manually
router.post('/:sessionId/participants', authorize('tutor', 'admin'), liveSessionController.addParticipants);

// Remove participant
router.delete('/:sessionId/participants/:studentId', authorize('tutor', 'admin'), liveSessionController.removeParticipant);

// Approve join request
router.post('/:sessionId/requests/:requestId/approve', authorize('tutor', 'admin'), liveSessionController.approveJoinRequest);

// Reject join request
router.post('/:sessionId/requests/:requestId/reject', authorize('tutor', 'admin'), liveSessionController.rejectJoinRequest);

// Update participant permissions
router.put('/:sessionId/participants/:studentId/permissions', authorize('tutor', 'admin'), liveSessionController.updateParticipantPermissions);

// Start session
router.post('/:sessionId/start', authorize('tutor', 'admin'), liveSessionController.startSession);

// End session
router.post('/:sessionId/end', authorize('tutor', 'admin'), liveSessionController.endSession);

// Cancel session
router.post('/:sessionId/cancel', authorize('tutor', 'admin'), liveSessionController.cancelSession);

// Start recording
router.post('/:sessionId/recording/start', authorize('tutor', 'admin'), liveSessionController.startRecording);

// Stop recording
router.post('/:sessionId/recording/stop', authorize('tutor', 'admin'), liveSessionController.stopRecording);

// Upload recording file to DigitalOcean Spaces
router.post(
    '/:sessionId/recording/upload',
    authorize('tutor', 'admin'),
    uploadRecording.single('recording'),
    liveSessionController.uploadRecording
);

// Add recording via URL
router.post('/:sessionId/recording', authorize('tutor', 'admin'), liveSessionController.addRecording);

// Add material
router.post('/:sessionId/material', authorize('tutor', 'admin'), liveSessionController.addMaterial);

// Get session statistics
router.get('/:sessionId/stats', authorize('tutor', 'admin'), liveSessionController.getSessionStats);

module.exports = router;