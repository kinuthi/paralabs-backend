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

    // Send enrollment notification
    try {
      await sendNotification(req.user.userId, 'enrollment', {
        courseTitle: course.title,
        courseId: course._id
      });
      console.log('✅ Enrollment notification sent');
    } catch (notifError) {
      console.error('Error sending enrollment notification:', notifError);
    }

    res.status(201).json({
      message: 'Enrolled successfully',
      enrollment,
    });
  } catch (error) {
    console.error('Error enrolling in course:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Update enrollment progress
router.put('/:id/progress', auth, async (req, res) => {
  try {
    const { progress, completedLessons } = req.body;

    const enrollment = await Enrollment.findById(req.params.id).populate('course');

    if (!enrollment) {
      return res.status(404).json({ message: 'Enrollment not found' });
    }

    // Check if user owns this enrollment
    if (enrollment.student.toString() !== req.user.userId) {
      return res.status(403).json({ message: 'Not authorized' });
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
        const student = await User.findById(req.user.userId);
        
        await sendNotification(req.user.userId, 'course_completed', {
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
