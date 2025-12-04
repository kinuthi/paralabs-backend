const mongoose = require('mongoose');

const certificateSchema = new mongoose.Schema({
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
    certificateNumber: {
        type: String,
        required: true,
        unique: true
    },
    completionDate: {
        type: Date,
        required: true
    },
    finalScore: {
        type: Number,
        required: true
    },
    certificateUrl: String,
    qrCode: String,
    isValid: {
        type: Boolean,
        default: true
    }
}, {
    timestamps: true
});

module.exports = mongoose.model('Certificate', certificateSchema);