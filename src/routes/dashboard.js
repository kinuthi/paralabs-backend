const express = require('express');
const router = express.Router();
const User = require('../models/User');
const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');
const Payment = require('../models/Payment');
const auth = require('../middleware/auth');

// Get student dashboard stats
router.get('/student', auth, async (req, res) => {
  try {
    if (req.user.role !== 'student') {
      return res.status(403).json({ message: 'Access denied. Students only.' });
    }

    const enrollments = await Enrollment.find({ student: req.user.userId })
      .populate({
        path: 'course',
        select: 'title category description coverImage duration level'
      })
      .sort({ lastAccessedAt: -1 });
    
    const totalCourses = enrollments.length;
    const completedCourses = enrollments.filter(e => e.status === 'completed').length;
    const activeCourses = enrollments.filter(e => e.status === 'active').length;
    
    const averageProgress = enrollments.length > 0
      ? enrollments.reduce((sum, e) => sum + (e.progress || 0), 0) / enrollments.length
      : 0;

    res.json({
      totalCourses,
      completedCourses,
      activeCourses,
      averageProgress: Math.round(averageProgress),
      recentCourses: enrollments.slice(0, 5),
      enrollments: enrollments,
    });
  } catch (error) {
    console.error('Error fetching student dashboard:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Get tutor dashboard stats
router.get('/tutor', auth, async (req, res) => {
  try {
    if (req.user.role !== 'tutor') {
      return res.status(403).json({ message: 'Access denied. Tutors only.' });
    }

    console.log('Fetching tutor dashboard for user:', req.user.userId);

    const courses = await Course.find({ tutor: req.user.userId });
    console.log('Found courses:', courses.length);
    
    const courseIds = courses.map(c => c._id);

    const totalCourses = courses.length;
    const publishedCourses = courses.filter(c => c.status === 'published').length;
    const draftCourses = courses.filter(c => c.status === 'draft').length;
    const pendingCourses = courses.filter(c => c.status === 'pending').length;

    const totalEnrollments = await Enrollment.countDocuments({
      course: { $in: courseIds }
    });

    const totalStudents = await Enrollment.distinct('student', {
      course: { $in: courseIds }
    }).then(students => students.length);

    const recentEnrollments = await Enrollment.find({
      course: { $in: courseIds }
    })
      .populate('student', 'name email')
      .populate('course', 'title')
      .sort({ createdAt: -1 })
      .limit(5);

    console.log('Tutor dashboard stats:', {
      totalCourses,
      publishedCourses,
      totalStudents,
      totalEnrollments
    });

    res.json({
      totalCourses,
      publishedCourses,
      draftCourses,
      pendingCourses,
      totalEnrollments,
      totalStudents,
      recentEnrollments,
      courses: courses.slice(0, 5),
    });
  } catch (error) {
    console.error('Error fetching tutor dashboard:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Get admin dashboard stats
router.get('/admin', auth, async (req, res) => {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Access denied. Admins only.' });
    }

    const totalUsers = await User.countDocuments();
    const totalStudents = await User.countDocuments({ role: 'student' });
    const totalTutors = await User.countDocuments({ role: 'tutor' });
    const totalAdmins = await User.countDocuments({ role: 'admin' });

    const totalCourses = await Course.countDocuments();
    const publishedCourses = await Course.countDocuments({ status: 'published' });
    const pendingCourses = await Course.countDocuments({ status: 'pending' });
    const draftCourses = await Course.countDocuments({ status: 'draft' });

    const totalEnrollments = await Enrollment.countDocuments();
    const activeEnrollments = await Enrollment.countDocuments({ status: 'active' });
    const completedEnrollments = await Enrollment.countDocuments({ status: 'completed' });

    const totalRevenue = await Payment.aggregate([
      { $match: { status: 'completed' } },
      { $group: { _id: null, total: { $sum: '$amount' } } }
    ]).then(result => result.length > 0 ? result[0].total : 0);

    const totalPayments = await Payment.countDocuments({ status: 'completed' });

    // Get recent activities
    const recentUsers = await User.find()
      .select('name email role createdAt')
      .sort({ createdAt: -1 })
      .limit(5);

    const recentCourses = await Course.find()
      .populate('tutor', 'name')
      .sort({ createdAt: -1 })
      .limit(5);

    const recentEnrollments = await Enrollment.find()
      .populate('student', 'name email')
      .populate('course', 'title')
      .sort({ createdAt: -1 })
      .limit(5);

    res.json({
      totalUsers,
      totalStudents,
      totalTutors,
      totalAdmins,
      totalCourses,
      publishedCourses,
      pendingCourses,
      draftCourses,
      totalEnrollments,
      activeEnrollments,
      completedEnrollments,
      totalRevenue,
      totalPayments,
      recentUsers,
      recentCourses,
      recentEnrollments,
    });
  } catch (error) {
    console.error('Error fetching admin dashboard:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

module.exports = router;
