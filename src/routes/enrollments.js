const express = require('express');
const router = express.Router();
const Enrollment = require('../models/Enrollment');
const Course = require('../models/Course');
const User = require('../models/User');
const auth = require('../middleware/auth');
const { sendNotification } = require('../utils/notificationHelper');

// Get all enrollments (Admin only)
router.get('/', auth, async (req, res) => {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Not authorized' });
    }

    const enrollments = await Enrollment.find()
      .populate('student', 'name email')
      .populate('course', 'title')
      .sort({ createdAt: -1 });

    res.json({ enrollments });
  } catch (error) {
    console.error('Error fetching enrollments:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Get user's enrollments
router.get('/my-enrollments', auth, async (req, res) => {
  try {
    const enrollments = await Enrollment.find({ student: req.user.userId })
      .populate('course')
      .sort({ createdAt: -1 });

    res.json({ enrollments });
  } catch (error) {
    console.error('Error fetching user enrollments:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Check enrollment status for a specific course
router.get('/check/:courseId', auth, async (req, res) => {
  try {
    const enrollment = await Enrollment.findOne({
      student: req.user.userId,
      course: req.params.courseId
    }).populate('course');

    if (!enrollment) {
      return res.json({ enrolled: false });
    }

    res.json({
      enrolled: true,
      enrollment
    });
  } catch (error) {
    console.error('Error checking enrollment:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Enroll in a course
router.post('/', auth, async (req, res) => {
  try {
    const { courseId } = req.body;

    if (!courseId) {
      return res.status(400).json({ message: 'Course ID is required' });
    }

    // Check if course exists
    const course = await Course.findById(courseId);
    if (!course) {
      return res.status(404).json({ message: 'Course not found' });
    }

    // Check if already enrolled
    const existingEnrollment = await Enrollment.findOne({
      student: req.user.userId,
      course: courseId,
    });

    if (existingEnrollment) {
      return res.status(400).json({ message: 'Already enrolled in this course' });
    }

    // Create enrollment
    const enrollment = await Enrollment.create({
      student: req.user.userId,
      course: courseId,
      status: 'active',
    });

    // Update course enrollment count
    await Course.findByIdAndUpdate(courseId, {
      $inc: { totalEnrollments: 1 }
    });

    await enrollment.populate('course');

    res.status(201).json({
      message: 'Enrolled successfully',
      enrollment,
    });
  } catch (error) {
    console.error('Error enrolling in course:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Mark lesson as complete
router.post('/:courseId/lessons/complete', auth, async (req, res) => {
  try {
    const { lessonId, moduleId, type } = req.body;

    const enrollment = await Enrollment.findOne({
      student: req.user.userId,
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
          const student = await User.findById(req.user.userId);

          await sendNotification(req.user.userId, 'course_completed', {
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
    console.error('Error marking lesson complete:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Submit quiz
router.post('/:courseId/quizzes/submit', auth, async (req, res) => {
  try {
    const { lessonId, moduleId, answers } = req.body;

    const enrollment = await Enrollment.findOne({
      student: req.user.userId,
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
        passingScore: lesson.passingScore,
        answers: processedAnswers
      },
      enrollment
    });
  } catch (error) {
    console.error('Error submitting quiz:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Get quiz attempts for a lesson
router.get('/:courseId/quizzes/:lessonId/attempts', auth, async (req, res) => {
  try {
    const enrollment = await Enrollment.findOne({
      student: req.user.userId,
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
    console.error('Error fetching quiz attempts:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Get resource downloads for a course
router.get('/:courseId/resources/downloads', auth, async (req, res) => {
  try {
    const enrollment = await Enrollment.findOne({
      student: req.user.userId,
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
    console.error('Error fetching resource downloads:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Update enrollment progress (legacy endpoint, kept for backward compatibility)
router.put('/:id/progress', auth, async (req, res) => {
  try {
    const { progress, completedLessons } = req.body;

    const enrollment = await Enrollment.findById(req.params.id);

    if (!enrollment) {
      return res.status(404).json({ message: 'Enrollment not found' });
    }

    // Check if user owns this enrollment
    if (enrollment.student.toString() !== req.user.userId) {
      return res.status(403).json({ message: 'Not authorized' });
    }

    if (progress !== undefined) {
      enrollment.progress = progress;
    }

    if (completedLessons !== undefined) {
      enrollment.completedLessons = completedLessons;
    }

    if (progress === 100 && enrollment.status !== 'completed') {
      enrollment.status = 'completed';
      enrollment.completedAt = new Date();
    }

    enrollment.lastAccessedAt = new Date();
    await enrollment.save();

    await enrollment.populate('course');

    res.json({
      message: 'Progress updated',
      enrollment,
    });
  } catch (error) {
    console.error('Error updating progress:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Drop enrollment
router.delete('/:id', auth, async (req, res) => {
  try {
    const enrollment = await Enrollment.findById(req.params.id);

    if (!enrollment) {
      return res.status(404).json({ message: 'Enrollment not found' });
    }

    // Check if user owns this enrollment or is admin
    if (enrollment.student.toString() !== req.user.userId && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Not authorized' });
    }

    await Enrollment.findByIdAndDelete(req.params.id);

    // Update course enrollment count
    await Course.findByIdAndUpdate(enrollment.course, {
      $inc: { totalEnrollments: -1 }
    });

    res.json({ message: 'Enrollment dropped successfully' });
  } catch (error) {
    console.error('Error dropping enrollment:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

module.exports = router;