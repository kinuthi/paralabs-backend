const Enrollment = require('../models/Enrollment');
const Course = require('../models/Course');
const User = require('../models/User');
const { sendNotification } = require('../utils/notificationHelper');

exports.getMyEnrollments = async (req, res) => {
    try {
        const enrollments = await Enrollment.find({ student: req.user.id })
            .populate('course', 'title description coverImage tutor averageRating')
            .populate('course.tutor', 'name');

        res.json({
            success: true,
            count: enrollments.length,
            enrollments
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.getEnrollmentProgress = async (req, res) => {
    try {
        const enrollment = await Enrollment.findOne({
            student: req.user.id,
            course: req.params.courseId
        }).populate('course');

        if (!enrollment) {
            return res.status(404).json({ message: 'Enrollment not found' });
        }

        res.json({
            success: true,
            enrollment
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.updateProgress = async (req, res) => {
    try {
        const { progress, completedLessons } = req.body;

        const enrollment = await Enrollment.findOne({
            student: req.user.id,
            course: req.params.courseId
        }).populate('course');

        if (!enrollment) {
            return res.status(404).json({ message: 'Enrollment not found' });
        }

        const wasCompleted = enrollment.status === 'completed';

        if (progress !== undefined) {
            enrollment.progress = progress;
        }

        if (completedLessons !== undefined) {
            enrollment.completedLessons = completedLessons;
        }

        enrollment.lastAccessedAt = new Date();

        // Check if course just completed
        if (progress === 100 && !wasCompleted) {
            enrollment.status = 'completed';
            enrollment.completedAt = new Date();

            // Send completion notification to student
            try {
                const student = await User.findById(req.user.id);
                
                await sendNotification(req.user.id, 'course_completed', {
                    courseTitle: enrollment.course.title,
                    courseId: enrollment.course._id
                });

                // Send notification to tutor about student completion
                await sendNotification(enrollment.course.tutor, 'student_completed_course', {
                    courseTitle: enrollment.course.title,
                    courseId: enrollment.course._id,
                    studentName: student.name
                });
                
                console.log('✅ Course completion notifications sent');
            } catch (notifError) {
                console.error('Error sending completion notification:', notifError);
            }
        }

        await enrollment.save();

        res.json({
            success: true,
            enrollment
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.submitQuiz = async (req, res) => {
    try {
        const { quizId, score, totalQuestions } = req.body;

        const enrollment = await Enrollment.findOne({
            student: req.user.id,
            course: req.params.courseId
        });

        if (!enrollment) {
            return res.status(404).json({ message: 'Enrollment not found' });
        }

        const existingQuiz = enrollment.quizScores.find(
            quiz => quiz.quizId === quizId
        );

        if (existingQuiz) {
            existingQuiz.score = score;
            existingQuiz.attempts += 1;
            existingQuiz.completedAt = new Date();
        } else {
            enrollment.quizScores.push({
                quizId,
                score,
                totalQuestions,
                attempts: 1,
                completedAt: new Date()
            });
        }

        await enrollment.save();

        res.json({
            success: true,
            enrollment
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.getCourseEnrollments = async (req, res) => {
    try {
        const course = await Course.findById(req.params.courseId);

        if (!course) {
            return res.status(404).json({ message: 'Course not found' });
        }

        if (course.tutor.toString() !== req.user.id && req.user.role !== 'admin') {
            return res.status(403).json({ message: 'Not authorized' });
        }

        const enrollments = await Enrollment.find({ course: req.params.courseId })
            .populate('student', 'name email phone')
            .sort('-createdAt');

        res.json({
            success: true,
            count: enrollments.length,
            enrollments
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};
