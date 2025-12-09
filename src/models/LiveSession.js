const mongoose = require('mongoose');
const crypto = require('crypto');

// Participant schema for tracking session participants
const participantSchema = new mongoose.Schema({
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    joinedAt: {
        type: Date,
        default: Date.now
    },
    leftAt: Date,
    duration: {
        type: Number,
        default: 0 // in minutes
    },
    status: {
        type: String,
        enum: ['invited', 'joined', 'left', 'removed'],
        default: 'invited'
    },
    attendance: {
        type: Boolean,
        default: false
    },
    // WebRTC specific fields
    peerId: String, // Unique peer ID for WebRTC connection
    connectionQuality: {
        type: String,
        enum: ['excellent', 'good', 'fair', 'poor'],
        default: 'good'
    },
    // Participant permissions
    canSpeak: {
        type: Boolean,
        default: true
    },
    canVideo: {
        type: Boolean,
        default: true
    },
    canShareScreen: {
        type: Boolean,
        default: true
    },
    // Current state
    isMuted: {
        type: Boolean,
        default: false
    },
    isVideoOn: {
        type: Boolean,
        default: true
    },
    isSharingScreen: {
        type: Boolean,
        default: false
    }
}, { _id: false });

// Session request schema for students requesting sessions
const sessionRequestSchema = new mongoose.Schema({
    student: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    requestedAt: {
        type: Date,
        default: Date.now
    },
    preferredDate: Date,
    preferredTime: String,
    topic: String,
    message: String,
    status: {
        type: String,
        enum: ['pending', 'approved', 'rejected', 'cancelled'],
        default: 'pending'
    },
    response: String,
    respondedAt: Date
}, { _id: true });

// Chat message schema for in-session chat
const chatMessageSchema = new mongoose.Schema({
    sender: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    message: {
        type: String,
        required: true,
        trim: true
    },
    timestamp: {
        type: Date,
        default: Date.now
    },
    isPrivate: {
        type: Boolean,
        default: false
    },
    recipient: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
    }
}, { _id: true });

// Recording schema for session recordings
const recordingSchema = new mongoose.Schema({
    title: String,
    url: {
        type: String,
        required: true
    },
    duration: Number, // in minutes
    size: Number, // in bytes
    uploadedAt: {
        type: Date,
        default: Date.now
    },
    isDownloadable: {
        type: Boolean,
        default: true
    }
}, { _id: true });

// Live session schema
const liveSessionSchema = new mongoose.Schema({
    course: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Course',
        required: true
    },
    tutor: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    title: {
        type: String,
        required: true,
        trim: true
    },
    description: {
        type: String,
        trim: true
    },
    topic: {
        type: String,
        trim: true
    },
    scheduledAt: {
        type: Date,
        required: true
    },
    duration: {
        type: Number,
        required: true, // in minutes
        min: 15,
        max: 480 // 8 hours max
    },
    endTime: {
        type: Date
    },
    actualStartTime: Date,
    actualEndTime: Date,
    status: {
        type: String,
        enum: ['scheduled', 'live', 'completed', 'cancelled'],
        default: 'scheduled'
    },
    cancellationReason: String,

    // In-app video room details
    roomId: {
        type: String,
        required: true,
        unique: true,
        trim: true
    },
    roomPassword: {
        type: String,
        trim: true
    },
    // Access token for secure room access
    accessToken: {
        type: String,
        trim: true
    },

    // Room settings for in-app video
    roomSettings: {
        allowChat: {
            type: Boolean,
            default: true
        },
        allowScreenShare: {
            type: Boolean,
            default: true
        },
        allowRecording: {
            type: Boolean,
            default: true
        },
        muteOnJoin: {
            type: Boolean,
            default: false
        },
        videoOnJoin: {
            type: Boolean,
            default: true
        },
        maxVideoQuality: {
            type: String,
            enum: ['low', 'medium', 'high', 'hd'],
            default: 'high'
        },
        waitingRoomEnabled: {
            type: Boolean,
            default: false
        },
        hostMustJoinFirst: {
            type: Boolean,
            default: false
        }
    },

    // Participants
    participants: [participantSchema],
    maxParticipants: {
        type: Number,
        default: 50
    },

    // Session requests from students
    requests: [sessionRequestSchema],

    // In-session chat messages
    chatMessages: [chatMessageSchema],

    // Recordings
    recordings: [recordingSchema],

    // Session materials/resources
    materials: [{
        title: String,
        description: String,
        fileUrl: String,
        fileName: String,
        fileSize: Number,
        uploadedAt: {
            type: Date,
            default: Date.now
        }
    }],

    // Notification settings
    reminderSent: {
        type: Boolean,
        default: false
    },
    reminderSentAt: Date,

    // Session notes
    notes: {
        type: String,
        trim: true
    },

    // Attendance tracking
    attendanceMarked: {
        type: Boolean,
        default: false
    },
    attendanceMarkedAt: Date,

    // Session statistics
    stats: {
        totalParticipants: {
            type: Number,
            default: 0
        },
        averageDuration: {
            type: Number,
            default: 0
        },
        attendanceRate: {
            type: Number,
            default: 0
        },
        peakConcurrentUsers: {
            type: Number,
            default: 0
        },
        totalChatMessages: {
            type: Number,
            default: 0
        }
    },

    // Recording status
    isRecording: {
        type: Boolean,
        default: false
    },
    recordingStartedAt: Date
}, {
    timestamps: true
});

// Indexes
liveSessionSchema.index({ course: 1, tutor: 1 });
liveSessionSchema.index({ scheduledAt: 1 });
liveSessionSchema.index({ status: 1 });
liveSessionSchema.index({ roomId: 1 });
liveSessionSchema.index({ 'participants.user': 1 });

// Virtual for checking if session is upcoming
liveSessionSchema.virtual('isUpcoming').get(function () {
    return this.status === 'scheduled' && new Date(this.scheduledAt) > new Date();
});

// Virtual for checking if session can be joined
liveSessionSchema.virtual('canJoin').get(function () {
    const now = new Date();
    const sessionStart = new Date(this.scheduledAt);
    const sessionEnd = new Date(this.endTime);

    // Allow joining 10 minutes before scheduled time
    const joinWindow = new Date(sessionStart.getTime() - 10 * 60000);

    return this.status === 'live' ||
        (this.status === 'scheduled' && now >= joinWindow && now <= sessionEnd);
});

// Generate unique room ID
function generateRoomId() {
    return `room_${Date.now()}_${crypto.randomBytes(8).toString('hex')}`;
}

// Generate access token
function generateAccessToken() {
    return crypto.randomBytes(32).toString('hex');
}

// Pre-validate middleware - runs BEFORE validation
liveSessionSchema.pre('validate', function () {
    // Generate roomId if not exists (before validation)
    if (this.isNew && !this.roomId) {
        this.roomId = generateRoomId();
    }

    // Generate access token if not exists (before validation)
    if (this.isNew && !this.accessToken) {
        this.accessToken = generateAccessToken();
    }
});

// Pre-save middleware - runs AFTER validation
liveSessionSchema.pre('save', async function () {
    // Calculate end time
    if (this.scheduledAt && this.duration) {
        this.endTime = new Date(this.scheduledAt.getTime() + this.duration * 60000);
    }

    return;
});

// Method to verify access
liveSessionSchema.methods.verifyAccess = function (token) {
    return this.accessToken === token;
};

// Method to generate new access token
liveSessionSchema.methods.regenerateAccessToken = async function () {
    this.accessToken = generateAccessToken();
    await this.save();
    return this.accessToken;
};

// Method to add participant
liveSessionSchema.methods.addParticipant = async function (userId, peerId = null) {
    // Check if already a participant
    const existingParticipant = this.participants.find(
        p => p.user.toString() === userId.toString()
    );

    if (existingParticipant) {
        // Update peerId if provided
        if (peerId) {
            existingParticipant.peerId = peerId;
            await this.save();
        }
        return { success: false, message: 'User already added as participant' };
    }

    // Check max participants
    if (this.participants.length >= this.maxParticipants) {
        return { success: false, message: 'Maximum participants limit reached' };
    }

    this.participants.push({
        user: userId,
        status: 'invited',
        peerId: peerId,
        joinedAt: null
    });

    await this.save();
    return { success: true, message: 'Participant added successfully' };
};

// Method to remove participant
liveSessionSchema.methods.removeParticipant = async function (userId) {
    const participantIndex = this.participants.findIndex(
        p => p.user.toString() === userId.toString()
    );

    if (participantIndex === -1) {
        return { success: false, message: 'Participant not found' };
    }

    this.participants.splice(participantIndex, 1);
    await this.save();
    return { success: true, message: 'Participant removed successfully' };
};

// Method to mark participant as joined
liveSessionSchema.methods.markParticipantJoined = async function (userId, peerId = null) {
    const participant = this.participants.find(
        p => p.user.toString() === userId.toString()
    );

    if (!participant) {
        return { success: false, message: 'Participant not found' };
    }

    participant.status = 'joined';
    participant.joinedAt = new Date();
    participant.attendance = true;
    if (peerId) {
        participant.peerId = peerId;
    }

    // Update peak concurrent users
    const currentActive = this.participants.filter(p => p.status === 'joined').length;
    if (currentActive > this.stats.peakConcurrentUsers) {
        this.stats.peakConcurrentUsers = currentActive;
    }

    await this.save();
    return { success: true, message: 'Marked as joined' };
};

// Method to mark participant as left
liveSessionSchema.methods.markParticipantLeft = async function (userId) {
    const participant = this.participants.find(
        p => p.user.toString() === userId.toString()
    );

    if (!participant) {
        return { success: false, message: 'Participant not found' };
    }

    participant.status = 'left';
    participant.leftAt = new Date();

    // Calculate duration if joined
    if (participant.joinedAt) {
        const durationMs = participant.leftAt - participant.joinedAt;
        participant.duration = Math.round(durationMs / 60000); // Convert to minutes
    }

    await this.save();
    return { success: true, message: 'Marked as left' };
};

// Method to update participant media state
liveSessionSchema.methods.updateParticipantMediaState = async function (userId, mediaState) {
    const participant = this.participants.find(
        p => p.user.toString() === userId.toString()
    );

    if (!participant) {
        return { success: false, message: 'Participant not found' };
    }

    if (mediaState.isMuted !== undefined) {
        participant.isMuted = mediaState.isMuted;
    }
    if (mediaState.isVideoOn !== undefined) {
        participant.isVideoOn = mediaState.isVideoOn;
    }
    if (mediaState.isSharingScreen !== undefined) {
        participant.isSharingScreen = mediaState.isSharingScreen;
    }

    await this.save();
    return { success: true, message: 'Media state updated' };
};

// Method to update participant permissions
liveSessionSchema.methods.updateParticipantPermissions = async function (userId, permissions) {
    const participant = this.participants.find(
        p => p.user.toString() === userId.toString()
    );

    if (!participant) {
        return { success: false, message: 'Participant not found' };
    }

    if (permissions.canSpeak !== undefined) {
        participant.canSpeak = permissions.canSpeak;
    }
    if (permissions.canVideo !== undefined) {
        participant.canVideo = permissions.canVideo;
    }
    if (permissions.canShareScreen !== undefined) {
        participant.canShareScreen = permissions.canShareScreen;
    }

    await this.save();
    return { success: true, message: 'Permissions updated' };
};

// Method to check if user is participant
liveSessionSchema.methods.isParticipant = function (userId) {
    return this.participants.some(
        p => p.user.toString() === userId.toString()
    );
};

// Method to add chat message
liveSessionSchema.methods.addChatMessage = async function (messageData) {
    this.chatMessages.push(messageData);
    this.stats.totalChatMessages = this.chatMessages.length;
    await this.save();
    return { success: true, message: 'Chat message added' };
};

// Method to get chat messages
liveSessionSchema.methods.getChatMessages = function (userId = null) {
    if (!userId) {
        return this.chatMessages.filter(msg => !msg.isPrivate);
    }

    // Return public messages and private messages for this user
    return this.chatMessages.filter(msg =>
        !msg.isPrivate ||
        msg.sender.toString() === userId.toString() ||
        msg.recipient?.toString() === userId.toString()
    );
};

// Method to add session request
liveSessionSchema.methods.addRequest = async function (requestData) {
    this.requests.push(requestData);
    await this.save();
    return { success: true, message: 'Request added successfully', requestId: this.requests[this.requests.length - 1]._id };
};

// Method to approve request
liveSessionSchema.methods.approveRequest = async function (requestId, response) {
    const request = this.requests.id(requestId);

    if (!request) {
        return { success: false, message: 'Request not found' };
    }

    request.status = 'approved';
    request.response = response;
    request.respondedAt = new Date();

    // Add student as participant if not already added
    await this.addParticipant(request.student);

    await this.save();
    return { success: true, message: 'Request approved successfully' };
};

// Method to reject request
liveSessionSchema.methods.rejectRequest = async function (requestId, response) {
    const request = this.requests.id(requestId);

    if (!request) {
        return { success: false, message: 'Request not found' };
    }

    request.status = 'rejected';
    request.response = response;
    request.respondedAt = new Date();

    await this.save();
    return { success: true, message: 'Request rejected' };
};

// Method to start session
liveSessionSchema.methods.startSession = async function () {
    if (this.status !== 'scheduled') {
        return { success: false, message: 'Session cannot be started' };
    }

    this.status = 'live';
    this.actualStartTime = new Date();

    await this.save();
    return { success: true, message: 'Session started successfully', roomId: this.roomId };
};

// Method to end session
liveSessionSchema.methods.endSession = async function () {
    if (this.status !== 'live') {
        return { success: false, message: 'Session is not live' };
    }

    this.status = 'completed';
    this.actualEndTime = new Date();

    // Stop recording if active
    if (this.isRecording) {
        this.isRecording = false;
    }

    // Calculate statistics
    this.calculateStats();

    await this.save();
    return { success: true, message: 'Session ended successfully' };
};

// Method to cancel session
liveSessionSchema.methods.cancelSession = async function (reason) {
    if (this.status === 'completed') {
        return { success: false, message: 'Cannot cancel completed session' };
    }

    this.status = 'cancelled';
    this.cancellationReason = reason;

    await this.save();
    return { success: true, message: 'Session cancelled successfully' };
};

// Method to start recording
liveSessionSchema.methods.startRecording = async function () {
    if (!this.roomSettings.allowRecording) {
        return { success: false, message: 'Recording is not allowed for this session' };
    }

    if (this.isRecording) {
        return { success: false, message: 'Recording is already in progress' };
    }

    this.isRecording = true;
    this.recordingStartedAt = new Date();

    await this.save();
    return { success: true, message: 'Recording started' };
};

// Method to stop recording
liveSessionSchema.methods.stopRecording = async function () {
    if (!this.isRecording) {
        return { success: false, message: 'No recording in progress' };
    }

    this.isRecording = false;

    await this.save();
    return { success: true, message: 'Recording stopped' };
};

// Method to calculate session statistics
liveSessionSchema.methods.calculateStats = function () {
    const totalParticipants = this.participants.length;
    const attendedParticipants = this.participants.filter(p => p.attendance).length;

    this.stats.totalParticipants = totalParticipants;
    this.stats.attendanceRate = totalParticipants > 0
        ? Math.round((attendedParticipants / totalParticipants) * 100)
        : 0;

    // Calculate average duration
    const durations = this.participants
        .filter(p => p.duration > 0)
        .map(p => p.duration);

    this.stats.averageDuration = durations.length > 0
        ? Math.round(durations.reduce((sum, d) => sum + d, 0) / durations.length)
        : 0;
};

// Method to add recording
liveSessionSchema.methods.addRecording = async function (recordingData) {
    this.recordings.push(recordingData);
    await this.save();
    return { success: true, message: 'Recording added successfully' };
};

// Method to add material
liveSessionSchema.methods.addMaterial = async function (materialData) {
    this.materials.push(materialData);
    await this.save();
    return { success: true, message: 'Material added successfully' };
};

module.exports = mongoose.model('LiveSession', liveSessionSchema);