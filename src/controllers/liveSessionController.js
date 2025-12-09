const LiveSession = require('../models/LiveSession');
const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');
const User = require('../models/User');
const Notification = require('../models/Notification');

// Helper to get user ID from request (supports both formats)
const getUserId = (req) => req.user.id || req.user.userId;

// Create a new live session (Tutor only)
exports.createSession = async (req, res) => {
    try {
        const {
            courseId,
            title,
            description,
            topic,
            scheduledAt,
            duration,
            maxParticipants,
            roomPassword,
            roomSettings
        } = req.body;

        const userId = getUserId(req);

        // Verify course exists and user is the tutor
        const course = await Course.findById(courseId);
        if (!course) {
            return res.status(404).json({ message: 'Course not found' });
        }

        // Check if user is tutor of this course or admin
        if (course.tutor.toString() !== userId && req.user.role !== 'admin') {
            return res.status(403).json({ message: 'Only the course tutor can create sessions' });
        }

        // Get all enrolled students
        const enrollments = await Enrollment.find({
            course: courseId,
            status: 'active'
        }).populate('student', 'name email');

        // Create participants array with all enrolled students
        const participants = enrollments.map(enrollment => ({
            user: enrollment.student._id,
            status: 'invited',
            attendance: false
        }));

        // Create session with participants
        const session = new LiveSession({
            course: courseId,
            tutor: course.tutor,
            title,
            description,
            topic,
            scheduledAt: new Date(scheduledAt),
            duration,
            maxParticipants: maxParticipants || 50,
            roomPassword,
            roomSettings: roomSettings || {},
            participants: participants // Add all enrolled students as participants
        });

        await session.save();

        // Notify all enrolled students
        const notificationPromises = enrollments.map(enrollment => {
            return Notification.create({
                user: enrollment.student._id,
                type: 'live_session_scheduled',
                title: 'New Live Session Scheduled',
                message: `A new live session "${title}" has been scheduled for ${course.title}`,
                relatedId: session._id,
                relatedModel: 'LiveSession'
            });
        });

        await Promise.all(notificationPromises);

        res.status(201).json({
            success: true,
            message: 'Live session created successfully',
            session
        });
    } catch (error) {
        console.error('Create session error:', error);
        res.status(500).json({ message: 'Failed to create session', error: error.message });
    }
};
// Get all sessions for a course
exports.getCourseSessions = async (req, res) => {
    try {
        console.log('my sessions', req.query);
        const { courseId } = req.params;
        const { status, upcoming, past } = req.query;

        // Verify course exists
        const course = await Course.findById(courseId);
        if (!course) {
            return res.status(404).json({ message: 'Course not found' });
        }

        // Build query
        const query = { course: courseId };

        if (status) {
            query.status = status;
        }

        if (upcoming === 'true') {
            query.scheduledAt = { $gt: new Date() };
            query.status = { $in: ['scheduled', 'live'] };
        }

        if (past === 'true') {
            query.status = { $in: ['completed', 'cancelled'] };
        }

        const sessions = await LiveSession.find(query)
            .populate('tutor', 'name email')
            .populate('participants.user', 'name email')
            .sort({ scheduledAt: -1 });

        res.json({
            success: true,
            sessions
        });
    } catch (error) {
        console.error('Get course sessions error:', error);
        res.status(500).json({ message: 'Failed to fetch sessions', error: error.message });
    }
};

// Get single session details
exports.getSession = async (req, res) => {
    try {
        const { sessionId } = req.params;
        const userId = getUserId(req);

        const session = await LiveSession.findById(sessionId)
            .populate('course', 'title description thumbnail')
            .populate('tutor', 'name email')
            .populate('participants.user', 'name email')
            .populate('requests.student', 'name email');

        if (!session) {
            return res.status(404).json({ message: 'Session not found' });
        }

        // Check if user has access (enrolled or tutor or admin)
        const enrollment = await Enrollment.findOne({
            student: userId,
            course: session.course._id,
            status: 'active'
        });

        const isTutor = session.tutor._id.toString() === userId;
        const isAdmin = req.user.role === 'admin';

        if (!enrollment && !isTutor && !isAdmin) {
            return res.status(403).json({ message: 'You must be enrolled in the course to view this session' });
        }

        res.json({
            success: true,
            session
        });
    } catch (error) {
        console.error('Get session error:', error);
        res.status(500).json({ message: 'Failed to fetch session', error: error.message });
    }
};

// Update session (Tutor only)
exports.updateSession = async (req, res) => {
    try {
        const { sessionId } = req.params;
        const updates = req.body;
        const userId = getUserId(req);

        const session = await LiveSession.findById(sessionId);
        if (!session) {
            return res.status(404).json({ message: 'Session not found' });
        }

        // Check if user is tutor or admin
        if (session.tutor.toString() !== userId && req.user.role !== 'admin') {
            return res.status(403).json({ message: 'Only the tutor can update this session' });
        }

        // Don't allow updating completed sessions
        if (session.status === 'completed') {
            return res.status(400).json({ message: 'Cannot update completed session' });
        }

        // Update allowed fields
        const allowedUpdates = [
            'title', 'description', 'topic', 'scheduledAt', 'duration',
            'maxParticipants', 'roomPassword', 'roomSettings', 'notes'
        ];

        allowedUpdates.forEach(field => {
            if (updates[field] !== undefined) {
                session[field] = updates[field];
            }
        });

        await session.save();

        // Notify participants of update
        const notificationPromises = session.participants.map(participant => {
            return Notification.create({
                user: participant.user,
                type: 'live_session_updated',
                title: 'Live Session Updated',
                message: `The live session "${session.title}" has been updated`,
                relatedId: session._id,
                relatedModel: 'LiveSession'
            });
        });

        await Promise.all(notificationPromises);

        res.json({
            success: true,
            message: 'Session updated successfully',
            session
        });
    } catch (error) {
        console.error('Update session error:', error);
        res.status(500).json({ message: 'Failed to update session', error: error.message });
    }
};

// Delete session (Tutor only)
exports.deleteSession = async (req, res) => {
    try {
        const { sessionId } = req.params;
        const userId = getUserId(req);

        const session = await LiveSession.findById(sessionId);
        if (!session) {
            return res.status(404).json({ message: 'Session not found' });
        }

        // Check if user is tutor or admin
        if (session.tutor.toString() !== userId && req.user.role !== 'admin') {
            return res.status(403).json({ message: 'Only the tutor can delete this session' });
        }

        // Don't allow deleting live or completed sessions
        if (session.status === 'live' || session.status === 'completed') {
            return res.status(400).json({ message: 'Cannot delete live or completed session' });
        }

        await LiveSession.findByIdAndDelete(sessionId);

        res.json({
            success: true,
            message: 'Session deleted successfully'
        });
    } catch (error) {
        console.error('Delete session error:', error);
        res.status(500).json({ message: 'Failed to delete session', error: error.message });
    }
};

// Request to join session (Student only)
exports.requestJoinSession = async (req, res) => {
    try {
        const { sessionId } = req.params;
        const { preferredDate, preferredTime, topic, message } = req.body;
        const userId = getUserId(req);

        const session = await LiveSession.findById(sessionId)
            .populate('course', 'title');

        if (!session) {
            return res.status(404).json({ message: 'Session not found' });
        }

        // Check if user is enrolled in the course
        const enrollment = await Enrollment.findOne({
            student: userId,
            course: session.course._id,
            status: 'active'
        });

        if (!enrollment) {
            return res.status(403).json({ message: 'You must be enrolled in the course to request joining' });
        }

        // Check if already a participant
        if (session.isParticipant(userId)) {
            return res.status(400).json({ message: 'You are already a participant' });
        }

        // Check if already requested
        const existingRequest = session.requests.find(
            r => r.student.toString() === userId && r.status === 'pending'
        );

        if (existingRequest) {
            return res.status(400).json({ message: 'You have already requested to join this session' });
        }

        // Add request
        const result = await session.addRequest({
            student: userId,
            preferredDate: preferredDate ? new Date(preferredDate) : session.scheduledAt,
            preferredTime,
            topic,
            message
        });

        // Notify tutor
        await Notification.create({
            user: session.tutor,
            type: 'session_join_request',
            title: 'New Session Join Request',
            message: `A student has requested to join your live session "${session.title}"`,
            relatedId: session._id,
            relatedModel: 'LiveSession'
        });

        res.json({
            success: true,
            message: 'Join request submitted successfully',
            requestId: result.requestId
        });
    } catch (error) {
        console.error('Request join session error:', error);
        res.status(500).json({ message: 'Failed to submit request', error: error.message });
    }
};

// Approve join request (Tutor only)
exports.approveJoinRequest = async (req, res) => {
    try {
        const { sessionId, requestId } = req.params;
        const { response } = req.body;
        const userId = getUserId(req);

        const session = await LiveSession.findById(sessionId)
            .populate('course', 'title');

        if (!session) {
            return res.status(404).json({ message: 'Session not found' });
        }

        // Check if user is tutor or admin
        if (session.tutor.toString() !== userId && req.user.role !== 'admin') {
            return res.status(403).json({ message: 'Only the tutor can approve requests' });
        }

        const request = session.requests.id(requestId);
        if (!request) {
            return res.status(404).json({ message: 'Request not found' });
        }

        await session.approveRequest(requestId, response);

        // Notify student
        await Notification.create({
            user: request.student,
            type: 'session_request_approved',
            title: 'Session Request Approved',
            message: `Your request to join "${session.title}" has been approved`,
            relatedId: session._id,
            relatedModel: 'LiveSession'
        });

        res.json({
            success: true,
            message: 'Request approved successfully'
        });
    } catch (error) {
        console.error('Approve request error:', error);
        res.status(500).json({ message: 'Failed to approve request', error: error.message });
    }
};

// Reject join request (Tutor only)
exports.rejectJoinRequest = async (req, res) => {
    try {
        const { sessionId, requestId } = req.params;
        const { response } = req.body;
        const userId = getUserId(req);

        const session = await LiveSession.findById(sessionId);
        if (!session) {
            return res.status(404).json({ message: 'Session not found' });
        }

        // Check if user is tutor or admin
        if (session.tutor.toString() !== userId && req.user.role !== 'admin') {
            return res.status(403).json({ message: 'Only the tutor can reject requests' });
        }

        const request = session.requests.id(requestId);
        if (!request) {
            return res.status(404).json({ message: 'Request not found' });
        }

        await session.rejectRequest(requestId, response);

        // Notify student
        await Notification.create({
            user: request.student,
            type: 'session_request_rejected',
            title: 'Session Request Declined',
            message: `Your request to join "${session.title}" has been declined`,
            relatedId: session._id,
            relatedModel: 'LiveSession'
        });

        res.json({
            success: true,
            message: 'Request rejected'
        });
    } catch (error) {
        console.error('Reject request error:', error);
        res.status(500).json({ message: 'Failed to reject request', error: error.message });
    }
};

// Add participants manually (Tutor only)
exports.addParticipants = async (req, res) => {
    try {
        const { sessionId } = req.params;
        const { studentIds } = req.body;
        const userId = getUserId(req);

        const session = await LiveSession.findById(sessionId)
            .populate('course', 'title');

        if (!session) {
            return res.status(404).json({ message: 'Session not found' });
        }

        // Check if user is tutor or admin
        if (session.tutor.toString() !== userId && req.user.role !== 'admin') {
            return res.status(403).json({ message: 'Only the tutor can add participants' });
        }

        const results = [];
        for (const studentId of studentIds) {
            // Verify student is enrolled
            const enrollment = await Enrollment.findOne({
                student: studentId,
                course: session.course._id,
                status: 'active'
            });

            if (!enrollment) {
                results.push({
                    studentId,
                    success: false,
                    message: 'Student not enrolled in course'
                });
                continue;
            }

            const result = await session.addParticipant(studentId);
            results.push({ studentId, ...result });

            // Notify student if successfully added
            if (result.success) {
                await Notification.create({
                    user: studentId,
                    type: 'added_to_session',
                    title: 'Added to Live Session',
                    message: `You have been added to the live session "${session.title}"`,
                    relatedId: session._id,
                    relatedModel: 'LiveSession'
                });
            }
        }

        res.json({
            success: true,
            message: 'Participants processed',
            results
        });
    } catch (error) {
        console.error('Add participants error:', error);
        res.status(500).json({ message: 'Failed to add participants', error: error.message });
    }
};

// Remove participant (Tutor only)
exports.removeParticipant = async (req, res) => {
    try {
        const { sessionId, studentId } = req.params;
        const userId = getUserId(req);

        const session = await LiveSession.findById(sessionId);
        if (!session) {
            return res.status(404).json({ message: 'Session not found' });
        }

        // Check if user is tutor or admin
        if (session.tutor.toString() !== userId && req.user.role !== 'admin') {
            return res.status(403).json({ message: 'Only the tutor can remove participants' });
        }

        const result = await session.removeParticipant(studentId);

        if (result.success) {
            // Notify student
            await Notification.create({
                user: studentId,
                type: 'removed_from_session',
                title: 'Removed from Live Session',
                message: `You have been removed from the live session "${session.title}"`,
                relatedId: session._id,
                relatedModel: 'LiveSession'
            });
        }

        res.json(result);
    } catch (error) {
        console.error('Remove participant error:', error);
        res.status(500).json({ message: 'Failed to remove participant', error: error.message });
    }
};

// Start session (Tutor only)
exports.startSession = async (req, res) => {
    try {
        const { sessionId } = req.params;
        const userId = getUserId(req);

        const session = await LiveSession.findById(sessionId)
            .populate('course', 'title');

        if (!session) {
            return res.status(404).json({ message: 'Session not found' });
        }

        // Check if user is tutor or admin
        if (session.tutor.toString() !== userId && req.user.role !== 'admin') {
            return res.status(403).json({ message: 'Only the tutor can start the session' });
        }

        const result = await session.startSession();

        if (result.success) {
            // Notify all participants
            const notificationPromises = session.participants.map(participant => {
                return Notification.create({
                    user: participant.user,
                    type: 'session_started',
                    title: 'Live Session Started',
                    message: `The live session "${session.title}" has started. Join now!`,
                    relatedId: session._id,
                    relatedModel: 'LiveSession'
                });
            });

            await Promise.all(notificationPromises);
        }

        res.json(result);
    } catch (error) {
        console.error('Start session error:', error);
        res.status(500).json({ message: 'Failed to start session', error: error.message });
    }
};

// Join session (Student/Tutor)
exports.joinSession = async (req, res) => {
    try {
        const { sessionId } = req.params;
        const { accessToken, peerId } = req.body;
        const userId = getUserId(req);

        const session = await LiveSession.findById(sessionId)
            .populate('course', 'title')
            .populate('tutor', 'name email');

        if (!session) {
            return res.status(404).json({ message: 'Session not found' });
        }

        // Verify access token if provided
        if (accessToken && !session.verifyAccess(accessToken)) {
            return res.status(403).json({ message: 'Invalid access token' });
        }

        // Check if session can be joined
        const now = new Date();
        const sessionStart = new Date(session.scheduledAt);
        const joinWindow = new Date(sessionStart.getTime() - 10 * 60000);

        if (session.status !== 'live' && !(session.status === 'scheduled' && now >= joinWindow)) {
            return res.status(400).json({ message: 'Session is not available to join yet' });
        }

        // Check if user is tutor
        const isTutor = session.tutor._id.toString() === userId;

        // Check if user is participant or enrolled
        if (!isTutor) {
            const enrollment = await Enrollment.findOne({
                student: userId,
                course: session.course._id,
                status: 'active'
            });

            if (!enrollment) {
                return res.status(403).json({ message: 'You must be enrolled in the course' });
            }

            if (!session.isParticipant(userId)) {
                return res.status(403).json({ message: 'You are not a participant of this session' });
            }
        }

        // Mark as joined
        const result = await session.markParticipantJoined(userId, peerId);

        res.json({
            success: true,
            message: 'Joined session successfully',
            session: {
                _id: session._id,
                roomId: session.roomId,
                title: session.title,
                roomSettings: session.roomSettings,
                participants: session.participants,
                tutor: session.tutor
            }
        });
    } catch (error) {
        console.error('Join session error:', error);
        res.status(500).json({ message: 'Failed to join session', error: error.message });
    }
};

// Leave session
exports.leaveSession = async (req, res) => {
    try {
        const { sessionId } = req.params;
        const userId = getUserId(req);

        const session = await LiveSession.findById(sessionId);
        if (!session) {
            return res.status(404).json({ message: 'Session not found' });
        }

        const result = await session.markParticipantLeft(userId);

        res.json(result);
    } catch (error) {
        console.error('Leave session error:', error);
        res.status(500).json({ message: 'Failed to leave session', error: error.message });
    }
};

// Update media state
exports.updateMediaState = async (req, res) => {
    try {
        const { sessionId } = req.params;
        const { isMuted, isVideoOn, isSharingScreen } = req.body;
        const userId = getUserId(req);

        const session = await LiveSession.findById(sessionId);
        if (!session) {
            return res.status(404).json({ message: 'Session not found' });
        }

        const result = await session.updateParticipantMediaState(userId, {
            isMuted,
            isVideoOn,
            isSharingScreen
        });

        res.json(result);
    } catch (error) {
        console.error('Update media state error:', error);
        res.status(500).json({ message: 'Failed to update media state', error: error.message });
    }
};

// Update participant permissions (Tutor only)
exports.updateParticipantPermissions = async (req, res) => {
    try {
        const { sessionId, studentId } = req.params;
        const { canSpeak, canVideo, canShareScreen } = req.body;
        const userId = getUserId(req);

        const session = await LiveSession.findById(sessionId);
        if (!session) {
            return res.status(404).json({ message: 'Session not found' });
        }

        // Check if user is tutor or admin
        if (session.tutor.toString() !== userId && req.user.role !== 'admin') {
            return res.status(403).json({ message: 'Only the tutor can update permissions' });
        }

        const result = await session.updateParticipantPermissions(studentId, {
            canSpeak,
            canVideo,
            canShareScreen
        });

        res.json(result);
    } catch (error) {
        console.error('Update permissions error:', error);
        res.status(500).json({ message: 'Failed to update permissions', error: error.message });
    }
};

// End session (Tutor only)
exports.endSession = async (req, res) => {
    try {
        const { sessionId } = req.params;
        const userId = getUserId(req);

        const session = await LiveSession.findById(sessionId);
        if (!session) {
            return res.status(404).json({ message: 'Session not found' });
        }

        // Check if user is tutor or admin
        if (session.tutor.toString() !== userId && req.user.role !== 'admin') {
            return res.status(403).json({ message: 'Only the tutor can end the session' });
        }

        const result = await session.endSession();

        if (result.success) {
            // Notify all participants
            const notificationPromises = session.participants.map(participant => {
                return Notification.create({
                    user: participant.user,
                    type: 'session_ended',
                    title: 'Live Session Ended',
                    message: `The live session "${session.title}" has ended`,
                    relatedId: session._id,
                    relatedModel: 'LiveSession'
                });
            });

            await Promise.all(notificationPromises);
        }

        res.json(result);
    } catch (error) {
        console.error('End session error:', error);
        res.status(500).json({ message: 'Failed to end session', error: error.message });
    }
};

// Cancel session (Tutor only)
exports.cancelSession = async (req, res) => {
    try {
        const { sessionId } = req.params;
        const { reason } = req.body;
        const userId = getUserId(req);

        const session = await LiveSession.findById(sessionId);
        if (!session) {
            return res.status(404).json({ message: 'Session not found' });
        }

        // Check if user is tutor or admin
        if (session.tutor.toString() !== userId && req.user.role !== 'admin') {
            return res.status(403).json({ message: 'Only the tutor can cancel the session' });
        }

        const result = await session.cancelSession(reason);

        if (result.success) {
            // Notify all participants
            const notificationPromises = session.participants.map(participant => {
                return Notification.create({
                    user: participant.user,
                    type: 'session_cancelled',
                    title: 'Live Session Cancelled',
                    message: `The live session "${session.title}" has been cancelled. Reason: ${reason || 'Not specified'}`,
                    relatedId: session._id,
                    relatedModel: 'LiveSession'
                });
            });

            await Promise.all(notificationPromises);
        }

        res.json(result);
    } catch (error) {
        console.error('Cancel session error:', error);
        res.status(500).json({ message: 'Failed to cancel session', error: error.message });
    }
};

// Send chat message
exports.sendChatMessage = async (req, res) => {
    try {
        const { sessionId } = req.params;
        const { message, isPrivate, recipientId } = req.body;
        const userId = getUserId(req);

        const session = await LiveSession.findById(sessionId);
        if (!session) {
            return res.status(404).json({ message: 'Session not found' });
        }

        // Check if user is participant or tutor
        const isTutor = session.tutor.toString() === userId;
        if (!isTutor && !session.isParticipant(userId)) {
            return res.status(403).json({ message: 'You are not part of this session' });
        }

        if (!session.roomSettings.allowChat) {
            return res.status(403).json({ message: 'Chat is disabled for this session' });
        }

        const result = await session.addChatMessage({
            sender: userId,
            message,
            isPrivate: isPrivate || false,
            recipient: recipientId || null
        });

        res.json(result);
    } catch (error) {
        console.error('Send chat message error:', error);
        res.status(500).json({ message: 'Failed to send message', error: error.message });
    }
};

// Get chat messages
exports.getChatMessages = async (req, res) => {
    try {
        const { sessionId } = req.params;
        const userId = getUserId(req);

        const session = await LiveSession.findById(sessionId)
            .populate('chatMessages.sender', 'name email')
            .populate('chatMessages.recipient', 'name email');

        if (!session) {
            return res.status(404).json({ message: 'Session not found' });
        }

        // Check if user is participant or tutor
        const isTutor = session.tutor.toString() === userId;
        if (!isTutor && !session.isParticipant(userId)) {
            return res.status(403).json({ message: 'You are not part of this session' });
        }

        const messages = session.getChatMessages(userId);

        res.json({
            success: true,
            messages
        });
    } catch (error) {
        console.error('Get chat messages error:', error);
        res.status(500).json({ message: 'Failed to fetch messages', error: error.message });
    }
};

// Start recording (Tutor only)
exports.startRecording = async (req, res) => {
    try {
        const { sessionId } = req.params;
        const userId = getUserId(req);

        const session = await LiveSession.findById(sessionId);
        if (!session) {
            return res.status(404).json({ message: 'Session not found' });
        }

        // Check if user is tutor or admin
        if (session.tutor.toString() !== userId && req.user.role !== 'admin') {
            return res.status(403).json({ message: 'Only the tutor can start recording' });
        }

        const result = await session.startRecording();

        res.json(result);
    } catch (error) {
        console.error('Start recording error:', error);
        res.status(500).json({ message: 'Failed to start recording', error: error.message });
    }
};

// Stop recording (Tutor only)
exports.stopRecording = async (req, res) => {
    try {
        const { sessionId } = req.params;
        const userId = getUserId(req);

        const session = await LiveSession.findById(sessionId);
        if (!session) {
            return res.status(404).json({ message: 'Session not found' });
        }

        // Check if user is tutor or admin
        if (session.tutor.toString() !== userId && req.user.role !== 'admin') {
            return res.status(403).json({ message: 'Only the tutor can stop recording' });
        }

        const result = await session.stopRecording();

        res.json(result);
    } catch (error) {
        console.error('Stop recording error:', error);
        res.status(500).json({ message: 'Failed to stop recording', error: error.message });
    }
};

// Add recording (Tutor only) - with file upload
exports.uploadRecording = async (req, res) => {
    try {
        const { sessionId } = req.params;
        const { title } = req.body;
        const userId = getUserId(req);

        const session = await LiveSession.findById(sessionId);
        if (!session) {
            return res.status(404).json({ message: 'Session not found' });
        }

        // Check if user is tutor or admin
        if (session.tutor.toString() !== userId && req.user.role !== 'admin') {
            return res.status(403).json({ message: 'Only the tutor can add recordings' });
        }

        // Check if file was uploaded
        if (!req.file) {
            return res.status(400).json({ message: 'No recording file provided' });
        }

        const result = await session.addRecording({
            title: title || `Recording - ${new Date().toLocaleDateString()}`,
            url: req.file.location,
            duration: null,
            size: req.file.size,
            isDownloadable: true
        });

        res.json({
            ...result,
            recording: {
                url: req.file.location,
                fileName: req.file.originalname,
                size: req.file.size
            }
        });
    } catch (error) {
        console.error('Upload recording error:', error);
        res.status(500).json({ message: 'Failed to upload recording', error: error.message });
    }
};

// Add recording via URL (Tutor only)
exports.addRecording = async (req, res) => {
    try {
        const { sessionId } = req.params;
        const { title, url, duration, size } = req.body;
        const userId = getUserId(req);

        const session = await LiveSession.findById(sessionId);
        if (!session) {
            return res.status(404).json({ message: 'Session not found' });
        }

        // Check if user is tutor or admin
        if (session.tutor.toString() !== userId && req.user.role !== 'admin') {
            return res.status(403).json({ message: 'Only the tutor can add recordings' });
        }

        if (!url) {
            return res.status(400).json({ message: 'Recording URL is required' });
        }

        const result = await session.addRecording({
            title,
            url,
            duration,
            size
        });

        res.json(result);
    } catch (error) {
        console.error('Add recording error:', error);
        res.status(500).json({ message: 'Failed to add recording', error: error.message });
    }
};

// Add material (Tutor only)
exports.addMaterial = async (req, res) => {
    try {
        const { sessionId } = req.params;
        const { title, description, fileUrl, fileName, fileSize } = req.body;
        const userId = getUserId(req);

        const session = await LiveSession.findById(sessionId);
        if (!session) {
            return res.status(404).json({ message: 'Session not found' });
        }

        // Check if user is tutor or admin
        if (session.tutor.toString() !== userId && req.user.role !== 'admin') {
            return res.status(403).json({ message: 'Only the tutor can add materials' });
        }

        const result = await session.addMaterial({
            title,
            description,
            fileUrl,
            fileName,
            fileSize
        });

        res.json(result);
    } catch (error) {
        console.error('Add material error:', error);
        res.status(500).json({ message: 'Failed to add material', error: error.message });
    }
};

// Get my sessions (for current user)
exports.getMySessions = async (req, res) => {
    try {
        const { status, role } = req.query;
        const userId = getUserId(req);
        let query = {};

        // Admin sees all sessions
        if (req.user.role === 'admin') {
            // No filter - admin sees everything
        } else if (role === 'tutor' || req.user.role === 'tutor') {
            query.tutor = userId;
        } else {
            // Get sessions where user is a participant
            query['participants.user'] = userId;
        }

        if (status) {
            query.status = status;
        }

        const sessions = await LiveSession.find(query)
            .populate('course', 'title description thumbnail')
            .populate('tutor', 'name email')
            .sort({ scheduledAt: -1 });

        res.json({
            success: true,
            sessions
        });
    } catch (error) {
        console.error('Get my sessions error:', error);
        res.status(500).json({ message: 'Failed to fetch sessions', error: error.message });
    }
};

// Get session statistics (Tutor only)
exports.getSessionStats = async (req, res) => {
    try {
        const { sessionId } = req.params;
        const userId = getUserId(req);

        const session = await LiveSession.findById(sessionId)
            .populate('participants.user', 'name email');

        if (!session) {
            return res.status(404).json({ message: 'Session not found' });
        }

        // Check if user is tutor or admin
        if (session.tutor.toString() !== userId && req.user.role !== 'admin') {
            return res.status(403).json({ message: 'Only the tutor can view statistics' });
        }

        res.json({
            success: true,
            stats: session.stats,
            participants: session.participants,
            totalRequests: session.requests.length,
            pendingRequests: session.requests.filter(r => r.status === 'pending').length,
            chatMessages: session.chatMessages.length,
            recordings: session.recordings.length,
            materials: session.materials.length
        });
    } catch (error) {
        console.error('Get session stats error:', error);
        res.status(500).json({ message: 'Failed to fetch statistics', error: error.message });
    }
};

module.exports = exports;