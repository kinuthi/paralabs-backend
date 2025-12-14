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
            // Handle both formats:
            // 1. Simple format from Flutter: [{"_id": "lessonId"}, ...]
            // 2. Full format: [{lessonId: "...", moduleId: "...", ...}, ...]

            // Get course to find moduleId for each lesson
            const course = enrollment.course;

            // Convert simple format to full format if needed
            const processedLessons = completedLessons.map(lesson => {
                // If lesson only has _id, find the module it belongs to
                if (lesson._id && !lesson.lessonId && !lesson.moduleId) {
                    const lessonId = lesson._id;

                    // Find which module this lesson belongs to
                    let moduleId = null;
                    let lessonType = 'video';

                    for (const module of course.modules) {
                        const foundLesson = module.lessons.find(
                            l => l._id.toString() === lessonId.toString()
                        );
                        if (foundLesson) {
                            moduleId = module._id.toString();
                            lessonType = foundLesson.type || 'video';
                            break;
                        }
                    }

                    // Return full format
                    return {
                        lessonId: lessonId,
                        moduleId: moduleId,
                        type: lessonType,
                        completedAt: new Date()
                    };
                }

                // Already in full format
                return lesson;
            });

            enrollment.completedLessons = processedLessons;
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
            message: 'Progress updated successfully',
            enrollment
        });
    } catch (error) {
        console.error('Error updating progress:', error);
        res.status(500).json({
            message: 'Server error',
            error: error.message
        });
    }
};

exports.markLessonComplete = async (req, res) => {
    try {
        const { lessonId, moduleId, type } = req.body;

        const enrollment = await Enrollment.findOne({
            student: req.user.id,
            course: req.params.courseId
        }).populate('course');

        if (!enrollment) {
            return res.status(404).json({ message: 'Enrollment not found' });
        }

        // Check if lesson already completed
        if (!enrollment.isLessonCompleted(lessonId)) {
            enrollment.completedLessons.push({
                lessonId,
                moduleId,
                type,
                completedAt: new Date()
            });

            // Calculate total lessons in course
            const totalLessons = enrollment.course.modules.reduce(
                (total, module) => total + module.lessons.length,
                0
            );

            // Update progress
            enrollment.calculateProgress(totalLessons);
            enrollment.lastAccessedAt = new Date();

            // Check if course completed
            if (enrollment.progress === 100 && enrollment.status !== 'completed') {
                enrollment.status = 'completed';
                enrollment.completedAt = new Date();

                // Send completion notifications
                try {
                    const student = await User.findById(req.user.id);

                    await sendNotification(req.user.id, 'course_completed', {
                        courseTitle: enrollment.course.title,
                        courseId: enrollment.course._id
                    });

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
        }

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
        const { lessonId, moduleId, answers } = req.body;

        const enrollment = await Enrollment.findOne({
            student: req.user.id,
            course: req.params.courseId
        }).populate('course');

        if (!enrollment) {
            return res.status(404).json({ message: 'Enrollment not found' });
        }

        // Find the quiz lesson
        const course = enrollment.course;
        const module = course.modules.id(moduleId);
        const lesson = module.lessons.id(lessonId);

        if (!lesson || lesson.type !== 'quiz') {
            return res.status(404).json({ message: 'Quiz not found' });
        }

        // Calculate score
        let score = 0;
        let totalPoints = 0;
        const processedAnswers = [];

        lesson.quizQuestions.forEach((question, index) => {
            totalPoints += question.points;
            const studentAnswer = answers[index];

            let isCorrect = false;

            if (question.type === 'multiple-choice' || question.type === 'true-false') {
                const correctOption = question.options.find(opt => opt.isCorrect);
                isCorrect = studentAnswer === correctOption?.text;
            } else if (question.type === 'short-answer') {
                isCorrect = studentAnswer?.toLowerCase().trim() === question.correctAnswer?.toLowerCase().trim();
            }

            if (isCorrect) {
                score += question.points;
            }

            processedAnswers.push({
                questionId: question._id,
                selectedAnswer: studentAnswer,
                isCorrect
            });
        });

        const percentage = Math.round((score / totalPoints) * 100);
        const passed = percentage >= lesson.passingScore;

        // Get attempt number
        const previousAttempts = enrollment.getQuizAttempts(lessonId);
        const attemptNumber = previousAttempts.length + 1;

        // Add quiz attempt
        enrollment.quizAttempts.push({
            lessonId,
            moduleId,
            answers: processedAnswers,
            score,
            totalPoints,
            percentage,
            passed,
            attemptNumber
        });

        // Mark lesson as complete if passed and not already completed
        if (passed && !enrollment.isLessonCompleted(lessonId)) {
            enrollment.completedLessons.push({
                lessonId,
                moduleId,
                type: 'quiz',
                quizPassed: true,
                quizScore: percentage,
                completedAt: new Date()
            });

            // Calculate progress
            const totalLessons = course.modules.reduce(
                (total, mod) => total + mod.lessons.length,
                0
            );
            enrollment.calculateProgress(totalLessons);
        }

        enrollment.lastAccessedAt = new Date();
        await enrollment.save();

        res.json({
            success: true,
            quiz: {
                score,
                totalPoints,
                percentage,
                passed,
                attemptNumber,
                passingScore: lesson.passingScore
            },
            enrollment
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.getQuizAttempts = async (req, res) => {
    try {
        const enrollment = await Enrollment.findOne({
            student: req.user.id,
            course: req.params.courseId
        });

        if (!enrollment) {
            return res.status(404).json({ message: 'Enrollment not found' });
        }

        const attempts = enrollment.getQuizAttempts(req.params.lessonId);

        res.json({
            success: true,
            attempts,
            bestScore: enrollment.getBestQuizScore(req.params.lessonId)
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

exports.getResourceDownloads = async (req, res) => {
    try {
        const enrollment = await Enrollment.findOne({
            student: req.user.id,
            course: req.params.courseId
        });

        if (!enrollment) {
            return res.status(404).json({ message: 'Enrollment not found' });
        }

        res.json({
            success: true,
            downloads: enrollment.resourceDownloads
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};