const express = require('express');
const router = express.Router();
const User = require('../models/User');
const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');
const Payment = require('../models/Payment');
const LiveSession = require('../models/LiveSession');
const Blog = require('../models/Blog');
const auth = require('../middleware/auth');

// Helper to get user ID from request
const getUserId = (req) => req.user.id || req.user.userId;

// Get student dashboard stats
router.get('/student', auth, async (req, res) => {
  try {
    if (req.user.role !== 'student') {
      return res.status(403).json({
        success: false,
        message: 'Access denied. Students only.'
      });
    }

    const userId = getUserId(req);

    // Get enrollments with course details
    const enrollments = await Enrollment.find({ student: userId })
      .populate({
        path: 'course',
        select: 'title category description coverImage duration level price'
      })
      .sort({ lastAccessedAt: -1 });

    const totalCourses = enrollments.length;
    const completedCourses = enrollments.filter(e => e.status === 'completed').length;
    const activeCourses = enrollments.filter(e => e.status === 'active').length;

    const averageProgress = enrollments.length > 0
      ? enrollments.reduce((sum, e) => sum + (e.progress || 0), 0) / enrollments.length
      : 0;

    // Get payment statistics
    const payments = await Payment.find({ student: userId });
    const completedPayments = payments.filter(p => p.status === 'completed');
    const totalSpent = completedPayments.reduce((sum, p) => sum + p.amount, 0);
    const pendingPayments = payments.filter(p => p.status === 'pending' || p.status === 'processing').length;

    // Get live session statistics
    const upcomingLiveSessions = await LiveSession.countDocuments({
      'participants.user': userId,
      status: { $in: ['scheduled', 'live'] },
      scheduledAt: { $gt: new Date() }
    });

    const attendedLiveSessions = await LiveSession.countDocuments({
      'participants.user': userId,
      'participants.attendance': true,
      status: 'completed'
    });

    const totalLiveSessions = await LiveSession.countDocuments({
      'participants.user': userId
    });

    // Get next upcoming session
    const nextSession = await LiveSession.findOne({
      'participants.user': userId,
      status: { $in: ['scheduled', 'live'] },
      scheduledAt: { $gt: new Date() }
    })
      .populate('course', 'title')
      .populate('tutor', 'name')
      .sort({ scheduledAt: 1 });

    // Get recent blogs
    const recentBlogs = await Blog.find({ status: 'published' })
      .select('title slug excerpt coverImage category publishedAt')
      .sort({ publishedAt: -1 })
      .limit(3);

    res.json({
      success: true,
      totalCourses,
      completedCourses,
      activeCourses,
      averageProgress: Math.round(averageProgress),
      recentCourses: enrollments.slice(0, 5),
      enrollments: enrollments,

      // Payment stats
      paymentStats: {
        totalPayments: payments.length,
        completedPayments: completedPayments.length,
        pendingPayments,
        totalSpent,
        lastPayment: payments.length > 0 ? payments[payments.length - 1] : null
      },

      // Live session stats
      liveSessionStats: {
        upcoming: upcomingLiveSessions,
        attended: attendedLiveSessions,
        total: totalLiveSessions,
        attendanceRate: totalLiveSessions > 0
          ? Math.round((attendedLiveSessions / totalLiveSessions) * 100)
          : 0,
        nextSession
      },

      // Recent content
      recentBlogs
    });
  } catch (error) {
    console.error('Error fetching student dashboard:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
      error: error.message
    });
  }
});

// Get tutor dashboard stats
router.get('/tutor', auth, async (req, res) => {
  try {
    if (req.user.role !== 'tutor') {
      return res.status(403).json({
        success: false,
        message: 'Access denied. Tutors only.'
      });
    }

    const userId = getUserId(req);
    console.log('Fetching tutor dashboard for user:', userId);

    const courses = await Course.find({ tutor: userId });
    console.log('Found courses:', courses.length);

    const courseIds = courses.map(c => c._id);

    const totalCourses = courses.length;
    const publishedCourses = courses.filter(c => c.status === 'published').length;
    const draftCourses = courses.filter(c => c.status === 'draft').length;
    const pendingCourses = courses.filter(c => c.status === 'pending').length;

    const totalEnrollments = await Enrollment.countDocuments({
      course: { $in: courseIds }
    });

    const activeEnrollments = await Enrollment.countDocuments({
      course: { $in: courseIds },
      status: 'active'
    });

    const completedEnrollments = await Enrollment.countDocuments({
      course: { $in: courseIds },
      status: 'completed'
    });

    const totalStudents = await Enrollment.distinct('student', {
      course: { $in: courseIds }
    }).then(students => students.length);

    // Get payment/revenue statistics
    const payments = await Payment.find({
      course: { $in: courseIds },
      status: 'completed'
    });

    const totalRevenue = payments.reduce((sum, p) => sum + p.amount, 0);
    const monthlyRevenue = await Payment.aggregate([
      {
        $match: {
          course: { $in: courseIds },
          status: 'completed',
          createdAt: {
            $gte: new Date(new Date().setMonth(new Date().getMonth() - 1))
          }
        }
      },
      {
        $group: {
          _id: null,
          total: { $sum: '$amount' }
        }
      }
    ]);

    const weeklyRevenue = await Payment.aggregate([
      {
        $match: {
          course: { $in: courseIds },
          status: 'completed',
          createdAt: {
            $gte: new Date(new Date().setDate(new Date().getDate() - 7))
          }
        }
      },
      {
        $group: {
          _id: null,
          total: { $sum: '$amount' }
        }
      }
    ]);

    // Revenue by course
    const revenueByCourse = await Payment.aggregate([
      {
        $match: {
          course: { $in: courseIds },
          status: 'completed'
        }
      },
      {
        $group: {
          _id: '$course',
          revenue: { $sum: '$amount' },
          count: { $sum: 1 }
        }
      },
      {
        $lookup: {
          from: 'courses',
          localField: '_id',
          foreignField: '_id',
          as: 'courseInfo'
        }
      },
      {
        $unwind: '$courseInfo'
      },
      {
        $project: {
          courseId: '$_id',
          courseName: '$courseInfo.title',
          revenue: 1,
          enrollmentCount: '$count'
        }
      },
      {
        $sort: { revenue: -1 }
      },
      {
        $limit: 5
      }
    ]);

    // Live session statistics
    const totalLiveSessions = await LiveSession.countDocuments({
      tutor: userId
    });

    const upcomingLiveSessions = await LiveSession.countDocuments({
      tutor: userId,
      status: { $in: ['scheduled', 'live'] },
      scheduledAt: { $gt: new Date() }
    });

    const completedLiveSessions = await LiveSession.countDocuments({
      tutor: userId,
      status: 'completed'
    });

    const liveSessions = await LiveSession.find({
      tutor: userId
    });

    const totalParticipants = liveSessions.reduce((sum, session) => {
      return sum + session.participants.filter(p => p.attendance).length;
    }, 0);

    const avgParticipantsPerSession = completedLiveSessions > 0
      ? Math.round(totalParticipants / completedLiveSessions)
      : 0;

    // Get next upcoming session
    const nextSession = await LiveSession.findOne({
      tutor: userId,
      status: { $in: ['scheduled', 'live'] },
      scheduledAt: { $gt: new Date() }
    })
      .populate('course', 'title')
      .sort({ scheduledAt: 1 });

    // Pending join requests
    const pendingRequests = await LiveSession.aggregate([
      {
        $match: {
          tutor: userId,
          'requests.status': 'pending'
        }
      },
      {
        $project: {
          pendingCount: {
            $size: {
              $filter: {
                input: '$requests',
                as: 'request',
                cond: { $eq: ['$$request.status', 'pending'] }
              }
            }
          }
        }
      },
      {
        $group: {
          _id: null,
          total: { $sum: '$pendingCount' }
        }
      }
    ]);

    const totalPendingRequests = pendingRequests.length > 0 ? pendingRequests[0].total : 0;

    const recentEnrollments = await Enrollment.find({
      course: { $in: courseIds }
    })
      .populate('student', 'name email')
      .populate('course', 'title')
      .sort({ createdAt: -1 })
      .limit(5);

    // Get tutor's published blogs
    const myBlogs = await Blog.countDocuments({
      author: userId,
      status: 'published'
    });

    console.log('Tutor dashboard stats:', {
      totalCourses,
      publishedCourses,
      totalStudents,
      totalEnrollments,
      totalRevenue,
      totalLiveSessions
    });

    res.json({
      success: true,
      totalCourses,
      publishedCourses,
      draftCourses,
      pendingCourses,
      totalEnrollments,
      activeEnrollments,
      completedEnrollments,
      totalStudents,

      // Revenue statistics
      revenueStats: {
        total: totalRevenue,
        monthly: monthlyRevenue[0]?.total || 0,
        weekly: weeklyRevenue[0]?.total || 0,
        byCourse: revenueByCourse,
        averagePerEnrollment: totalEnrollments > 0
          ? Math.round(totalRevenue / totalEnrollments)
          : 0
      },

      // Live session statistics
      liveSessionStats: {
        total: totalLiveSessions,
        upcoming: upcomingLiveSessions,
        completed: completedLiveSessions,
        totalParticipants,
        avgParticipantsPerSession,
        pendingRequests: totalPendingRequests,
        nextSession
      },

      // Content statistics
      contentStats: {
        publishedBlogs: myBlogs
      },

      recentEnrollments,
      courses: courses.slice(0, 5),
    });
  } catch (error) {
    console.error('Error fetching tutor dashboard:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
      error: error.message
    });
  }
});

// Get admin dashboard stats
router.get('/admin', auth, async (req, res) => {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Access denied. Admins only.'
      });
    }

    const totalUsers = await User.countDocuments();
    const totalStudents = await User.countDocuments({ role: 'student' });
    const totalTutors = await User.countDocuments({ role: 'tutor' });
    const totalAdmins = await User.countDocuments({ role: 'admin' });

    // New users in last 30 days
    const newUsers = await User.countDocuments({
      createdAt: { $gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) }
    });

    const totalCourses = await Course.countDocuments();
    const publishedCourses = await Course.countDocuments({ status: 'published' });
    const pendingCourses = await Course.countDocuments({ status: 'pending' });
    const draftCourses = await Course.countDocuments({ status: 'draft' });

    const totalEnrollments = await Enrollment.countDocuments();
    const activeEnrollments = await Enrollment.countDocuments({ status: 'active' });
    const completedEnrollments = await Enrollment.countDocuments({ status: 'completed' });

    // Comprehensive payment statistics
    const allPayments = await Payment.find();
    const completedPayments = allPayments.filter(p => p.status === 'completed');
    const pendingPayments = allPayments.filter(p => p.status === 'pending' || p.status === 'processing');
    const failedPayments = allPayments.filter(p => p.status === 'failed');

    const totalRevenue = completedPayments.reduce((sum, p) => sum + p.amount, 0);

    // Revenue trends
    const last30DaysRevenue = await Payment.aggregate([
      {
        $match: {
          status: 'completed',
          createdAt: { $gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) }
        }
      },
      {
        $group: {
          _id: null,
          total: { $sum: '$amount' }
        }
      }
    ]);

    const last7DaysRevenue = await Payment.aggregate([
      {
        $match: {
          status: 'completed',
          createdAt: { $gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) }
        }
      },
      {
        $group: {
          _id: null,
          total: { $sum: '$amount' }
        }
      }
    ]);

    const todayRevenue = await Payment.aggregate([
      {
        $match: {
          status: 'completed',
          createdAt: {
            $gte: new Date(new Date().setHours(0, 0, 0, 0))
          }
        }
      },
      {
        $group: {
          _id: null,
          total: { $sum: '$amount' }
        }
      }
    ]);

    // Revenue by payment method
    const revenueByMethod = await Payment.aggregate([
      {
        $match: { status: 'completed' }
      },
      {
        $group: {
          _id: '$paymentMethod',
          revenue: { $sum: '$amount' },
          count: { $sum: 1 }
        }
      }
    ]);

    // Top earning courses
    const topEarningCourses = await Payment.aggregate([
      {
        $match: { status: 'completed' }
      },
      {
        $group: {
          _id: '$course',
          revenue: { $sum: '$amount' },
          enrollments: { $sum: 1 }
        }
      },
      {
        $lookup: {
          from: 'courses',
          localField: '_id',
          foreignField: '_id',
          as: 'courseInfo'
        }
      },
      {
        $unwind: '$courseInfo'
      },
      {
        $project: {
          courseId: '$_id',
          courseName: '$courseInfo.title',
          revenue: 1,
          enrollments: 1
        }
      },
      {
        $sort: { revenue: -1 }
      },
      {
        $limit: 5
      }
    ]);

    // Payment success rate
    const totalPaymentAttempts = allPayments.length;
    const successRate = totalPaymentAttempts > 0
      ? ((completedPayments.length / totalPaymentAttempts) * 100).toFixed(2)
      : 0;

    // Live session statistics
    const totalLiveSessions = await LiveSession.countDocuments();
    const scheduledLiveSessions = await LiveSession.countDocuments({
      status: 'scheduled',
      scheduledAt: { $gt: new Date() }
    });
    const liveLiveSessions = await LiveSession.countDocuments({ status: 'live' });
    const completedLiveSessionsCount = await LiveSession.countDocuments({ status: 'completed' });

    const allLiveSessions = await LiveSession.find();
    const totalSessionParticipants = allLiveSessions.reduce((sum, session) => {
      return sum + session.participants.filter(p => p.attendance).length;
    }, 0);

    const avgParticipantsPerSession = completedLiveSessionsCount > 0
      ? Math.round(totalSessionParticipants / completedLiveSessionsCount)
      : 0;

    // Blog statistics
    const totalBlogs = await Blog.countDocuments();
    const publishedBlogs = await Blog.countDocuments({ status: 'published' });
    const draftBlogs = await Blog.countDocuments({ status: 'draft' });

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

    const recentPayments = await Payment.find()
      .populate('student', 'name email')
      .populate('course', 'title')
      .sort({ createdAt: -1 })
      .limit(10);

    res.json({
      success: true,

      // User statistics
      totalUsers,
      totalStudents,
      totalTutors,
      totalAdmins,
      newUsers,

      // Course statistics
      totalCourses,
      publishedCourses,
      pendingCourses,
      draftCourses,

      // Enrollment statistics
      totalEnrollments,
      activeEnrollments,
      completedEnrollments,

      // Comprehensive payment statistics
      paymentStats: {
        total: allPayments.length,
        completed: completedPayments.length,
        pending: pendingPayments.length,
        failed: failedPayments.length,
        successRate: parseFloat(successRate)
      },

      // Revenue statistics
      revenueStats: {
        total: totalRevenue,
        today: todayRevenue[0]?.total || 0,
        last7Days: last7DaysRevenue[0]?.total || 0,
        last30Days: last30DaysRevenue[0]?.total || 0,
        byMethod: revenueByMethod,
        topEarningCourses,
        averagePerEnrollment: totalEnrollments > 0
          ? Math.round(totalRevenue / totalEnrollments)
          : 0
      },

      // Live session statistics
      liveSessionStats: {
        total: totalLiveSessions,
        scheduled: scheduledLiveSessions,
        live: liveLiveSessions,
        completed: completedLiveSessionsCount,
        totalParticipants: totalSessionParticipants,
        avgParticipantsPerSession
      },

      // Blog statistics
      blogStats: {
        total: totalBlogs,
        published: publishedBlogs,
        draft: draftBlogs
      },

      // Legacy fields (for backward compatibility)
      totalRevenue,
      totalPayments: completedPayments.length,

      // Recent activities
      recentUsers,
      recentCourses,
      recentEnrollments,
      recentPayments
    });
  } catch (error) {
    console.error('Error fetching admin dashboard:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
      error: error.message
    });
  }
});

module.exports = router;