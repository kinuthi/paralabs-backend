const Enrollment = require('../models/Enrollment');
const Course = require('../models/Course');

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
        const { lessonId } = req.body;

        const enrollment = await Enrollment.findOne({
            student: req.user.id,
            course: req.params.courseId
        });

        if (!enrollment) {
            return res.status(404).json({ message: 'Enrollment not found' });
        }

        const lessonExists = enrollment.completedLessons.some(
            lesson => lesson.lessonId === lessonId
        );

        if (!lessonExists) {
            enrollment.completedLessons.push({
                lessonId,
                completedAt: new Date()
            });
        }

        enrollment.lastAccessedLesson = lessonId;
        enrollment.lastAccessedAt = new Date();

        const course = await Course.findById(req.params.courseId);
        const totalLessons = course.modules.reduce((acc, module) =>
            acc + module.lessons.length, 0
        );

        enrollment.progress = (enrollment.completedLessons.length / totalLessons) * 100;

        if (enrollment.progress === 100) {
            enrollment.status = 'completed';
            enrollment.completedAt = new Date();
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