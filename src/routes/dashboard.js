const express = require('express');
const router = express.Router();
const User = require('../models/User');
const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');
const Payment = require('../models/Payment');
const LiveSession = require('../models/LiveSession');
const Blog = require('../models/Blog');
const auth = require('../middleware/auth');
const mongoose = require('mongoose');

// Helper to get user ID
const getUserId = (req) => {
  const id = req.user.id || req.user.userId;
  return mongoose.Types.ObjectId.isValid(id) ? mongoose.Types.ObjectId(id) : id;
};

// ULTRA-FAST Student Dashboard
router.get('/student', auth, async (req, res) => {
  try {
    if (req.user.role !== 'student') {
      return res.status(403).json({ success: false, message: 'Access denied' });
    }

    const userId = getUserId(req);
    const now = new Date();

    // Parallel queries
    const [enrollmentData, paymentData, sessionData, recentBlogs] = await Promise.all([
      Enrollment.aggregate([
        { $match: { student: userId } },
        {
          $facet: {
            enrollments: [
              { $sort: { lastAccessedAt: -1 } },
              {
                $lookup: {
                  from: 'courses',
                  localField: 'course',
                  foreignField: '_id',
                  as: 'course'
                }
              },
              { $unwind: '$course' },
              {
                $project: {
                  status: 1,
                  progress: 1,
                  lastAccessedAt: 1,
                  'course.title': 1,
                  'course.category': 1,
                  'course.description': 1,
                  'course.coverImage': 1,
                  'course.duration': 1,
                  'course.level': 1,
                  'course.price': 1
                }
              }
            ],
            stats: [
              {
                $group: {
                  _id: '$status',
                  count: { $sum: 1 }
                }
              }
            ]
          }
        }
      ]),

      Payment.aggregate([
        { $match: { student: userId } },
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
            total: { $sum: '$amount' }
          }
        }
      ]),

      LiveSession.aggregate([
        { $match: { 'participants.user': userId } },
        {
          $facet: {
            upcoming: [
              { $match: { status: { $in: ['scheduled', 'live'] }, scheduledAt: { $gt: now } } },
              { $count: 'count' }
            ],
            attended: [
              { $match: { status: 'completed', 'participants.attendance': true } },
              { $count: 'count' }
            ],
            total: [{ $count: 'count' }],
            next: [
              { $match: { status: { $in: ['scheduled', 'live'] }, scheduledAt: { $gt: now } } },
              { $sort: { scheduledAt: 1 } },
              { $limit: 1 }
            ]
          }
        }
      ]),

      Blog.find({ status: 'published' })
        .select('title slug excerpt coverImage category publishedAt')
        .sort({ publishedAt: -1 })
        .limit(3)
        .lean()
    ]);

    const enrollData = enrollmentData[0] || {};
    const enrollments = enrollData.enrollments || [];
    const stats = enrollData.stats || [];

    let totalCourses = enrollments.length;
    let completedCourses = 0, activeCourses = 0;
    stats.forEach(s => {
      if (s._id === 'completed') completedCourses = s.count;
      if (s._id === 'active') activeCourses = s.count;
    });

    const averageProgress = totalCourses > 0
      ? Math.round(enrollments.reduce((sum, e) => sum + (e.progress || 0), 0) / totalCourses)
      : 0;

    let totalSpent = 0, completedPayments = 0, pendingPayments = 0, totalPayments = 0;
    paymentData.forEach(p => {
      totalPayments += p.count;
      if (p._id === 'completed') {
        completedPayments = p.count;
        totalSpent = p.total;
      }
      if (p._id === 'pending' || p._id === 'processing') pendingPayments += p.count;
    });

    const sessData = sessionData[0] || {};
    const upcomingSessions = sessData.upcoming?.[0]?.count || 0;
    const attendedSessions = sessData.attended?.[0]?.count || 0;
    const totalSessions = sessData.total?.[0]?.count || 0;

    res.json({
      success: true,
      totalCourses,
      completedCourses,
      activeCourses,
      averageProgress,
      recentCourses: enrollments.slice(0, 5),
      enrollments,
      paymentStats: {
        totalPayments,
        completedPayments,
        pendingPayments,
        totalSpent
      },
      liveSessionStats: {
        upcoming: upcomingSessions,
        attended: attendedSessions,
        total: totalSessions,
        attendanceRate: totalSessions > 0 ? Math.round((attendedSessions / totalSessions) * 100) : 0,
        nextSession: sessData.next?.[0] || null
      },
      recentBlogs
    });
  } catch (error) {
    console.error('Dashboard error:', error);
    res.status(500).json({ success: false, message: 'Server error', error: error.message });
  }
});

// ULTRA-FAST Tutor Dashboard  
router.get('/tutor', auth, async (req, res) => {
  try {
    if (req.user.role !== 'tutor') {
      return res.status(403).json({ success: false, message: 'Access denied' });
    }

    const userId = getUserId(req);
    const now = new Date();
    const monthAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

    // Get courses first
    const courses = await Course.find({ tutor: userId })
      .select('title status category price')
      .lean();

    const courseIds = courses.map(c => c._id);

    if (courseIds.length === 0) {
      return res.json({
        success: true,
        totalCourses: 0,
        publishedCourses: 0,
        draftCourses: 0,
        pendingCourses: 0,
        totalEnrollments: 0,
        activeEnrollments: 0,
        completedEnrollments: 0,
        totalStudents: 0,
        revenueStats: { total: 0, monthly: 0, weekly: 0, byCourse: [], averagePerEnrollment: 0 },
        liveSessionStats: { total: 0, upcoming: 0, completed: 0, totalParticipants: 0, avgParticipantsPerSession: 0, pendingRequests: 0, nextSession: null },
        contentStats: { publishedBlogs: 0 },
        recentEnrollments: [],
        courses: []
      });
    }

    // Parallel queries
    const [enrollmentData, revenueTotals, revenueByCourse, sessionData, blogCount, recentEnrollments] = await Promise.all([
      Enrollment.aggregate([
        { $match: { course: { $in: courseIds } } },
        {
          $facet: {
            total: [{ $count: 'count' }],
            byStatus: [{ $group: { _id: '$status', count: { $sum: 1 } } }],
            uniqueStudents: [{ $group: { _id: '$student' } }, { $count: 'count' }]
          }
        }
      ]),

      // Revenue totals (separate from byCourse to avoid nested facet)
      Payment.aggregate([
        { $match: { course: { $in: courseIds }, status: 'completed' } },
        {
          $group: {
            _id: null,
            total: { $sum: '$amount' },
            monthly: {
              $sum: {
                $cond: [{ $gte: ['$createdAt', monthAgo] }, '$amount', 0]
              }
            },
            weekly: {
              $sum: {
                $cond: [{ $gte: ['$createdAt', weekAgo] }, '$amount', 0]
              }
            }
          }
        }
      ]),

      // Revenue by course
      Payment.aggregate([
        { $match: { course: { $in: courseIds }, status: 'completed' } },
        {
          $group: {
            _id: '$course',
            revenue: { $sum: '$amount' },
            count: { $sum: 1 }
          }
        },
        { $sort: { revenue: -1 } },
        { $limit: 5 }
      ]),

      LiveSession.aggregate([
        { $match: { tutor: userId } },
        {
          $facet: {
            total: [{ $count: 'count' }],
            upcoming: [
              { $match: { status: { $in: ['scheduled', 'live'] }, scheduledAt: { $gt: now } } },
              { $count: 'count' }
            ],
            completed: [
              { $match: { status: 'completed' } },
              { $count: 'count' }
            ],
            next: [
              { $match: { status: { $in: ['scheduled', 'live'] }, scheduledAt: { $gt: now } } },
              { $sort: { scheduledAt: 1 } },
              { $limit: 1 }
            ]
          }
        }
      ]),

      Blog.countDocuments({ author: userId, status: 'published' }),

      Enrollment.find({ course: { $in: courseIds } })
        .select('student course createdAt')
        .populate('student', 'name email')
        .populate('course', 'title')
        .sort({ createdAt: -1 })
        .limit(5)
        .lean()
    ]);

    // Process course stats
    const totalCourses = courses.length;
    const publishedCourses = courses.filter(c => c.status === 'published').length;
    const draftCourses = courses.filter(c => c.status === 'draft').length;
    const pendingCourses = courses.filter(c => c.status === 'pending').length;

    // Process enrollment stats
    const enrollData = enrollmentData[0] || {};
    const totalEnrollments = enrollData.total?.[0]?.count || 0;
    const totalStudents = enrollData.uniqueStudents?.[0]?.count || 0;

    let activeEnrollments = 0, completedEnrollments = 0;
    (enrollData.byStatus || []).forEach(s => {
      if (s._id === 'active') activeEnrollments = s.count;
      if (s._id === 'completed') completedEnrollments = s.count;
    });

    // Process revenue stats
    const revData = revenueTotals[0] || {};
    const totalRevenue = revData.total || 0;
    const monthlyRevenue = revData.monthly || 0;
    const weeklyRevenue = revData.weekly || 0;

    // Process session stats
    const sessData = sessionData[0] || {};
    const totalLiveSessions = sessData.total?.[0]?.count || 0;
    const upcomingLiveSessions = sessData.upcoming?.[0]?.count || 0;
    const completedLiveSessions = sessData.completed?.[0]?.count || 0;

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
      revenueStats: {
        total: totalRevenue,
        monthly: monthlyRevenue,
        weekly: weeklyRevenue,
        byCourse: revenueByCourse,
        averagePerEnrollment: totalEnrollments > 0 ? Math.round(totalRevenue / totalEnrollments) : 0
      },
      liveSessionStats: {
        total: totalLiveSessions,
        upcoming: upcomingLiveSessions,
        completed: completedLiveSessions,
        totalParticipants: 0,
        avgParticipantsPerSession: 0,
        pendingRequests: 0,
        nextSession: sessData.next?.[0] || null
      },
      contentStats: {
        publishedBlogs: blogCount
      },
      recentEnrollments,
      courses: courses.slice(0, 5)
    });
  } catch (error) {
    console.error('Dashboard error:', error);
    res.status(500).json({ success: false, message: 'Server error', error: error.message });
  }
});

// ULTRA-FAST Admin Dashboard
router.get('/admin', auth, async (req, res) => {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Access denied' });
    }

    const now = new Date();
    const monthAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const today = new Date(now.setHours(0, 0, 0, 0));

    // Parallel aggregations
    const [userStats, courseStats, enrollmentStats, paymentStats, revenueStats, sessionStats, blogStats, recent] = await Promise.all([
      User.aggregate([
        {
          $facet: {
            total: [{ $count: 'count' }],
            byRole: [{ $group: { _id: '$role', count: { $sum: 1 } } }],
            new: [{ $match: { createdAt: { $gte: monthAgo } } }, { $count: 'count' }]
          }
        }
      ]),

      Course.aggregate([
        {
          $facet: {
            total: [{ $count: 'count' }],
            byStatus: [{ $group: { _id: '$status', count: { $sum: 1 } } }]
          }
        }
      ]),

      Enrollment.aggregate([
        {
          $facet: {
            total: [{ $count: 'count' }],
            byStatus: [{ $group: { _id: '$status', count: { $sum: 1 } } }]
          }
        }
      ]),

      Payment.aggregate([
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 }
          }
        }
      ]),

      // Revenue stats - separate query to avoid nested facet
      Payment.aggregate([
        { $match: { status: 'completed' } },
        {
          $group: {
            _id: null,
            total: { $sum: '$amount' },
            today: {
              $sum: {
                $cond: [{ $gte: ['$createdAt', today] }, '$amount', 0]
              }
            },
            week: {
              $sum: {
                $cond: [{ $gte: ['$createdAt', weekAgo] }, '$amount', 0]
              }
            },
            month: {
              $sum: {
                $cond: [{ $gte: ['$createdAt', monthAgo] }, '$amount', 0]
              }
            }
          }
        }
      ]),

      LiveSession.aggregate([
        {
          $facet: {
            total: [{ $count: 'count' }],
            scheduled: [
              { $match: { status: 'scheduled', scheduledAt: { $gt: now } } },
              { $count: 'count' }
            ],
            live: [{ $match: { status: 'live' } }, { $count: 'count' }],
            completed: [{ $match: { status: 'completed' } }, { $count: 'count' }]
          }
        }
      ]),

      Blog.aggregate([
        {
          $facet: {
            total: [{ $count: 'count' }],
            byStatus: [{ $group: { _id: '$status', count: { $sum: 1 } } }]
          }
        }
      ]),

      Promise.all([
        User.find().select('name email role createdAt').sort({ createdAt: -1 }).limit(5).lean(),
        Course.find().select('title status tutor').populate('tutor', 'name').sort({ createdAt: -1 }).limit(5).lean(),
        Enrollment.find().select('student course createdAt').populate('student', 'name email').populate('course', 'title').sort({ createdAt: -1 }).limit(5).lean(),
        Payment.find().select('student course amount status createdAt').populate('student', 'name email').populate('course', 'title').sort({ createdAt: -1 }).limit(10).lean()
      ])
    ]);

    // Process user stats
    const userData = userStats[0] || {};
    const totalUsers = userData.total?.[0]?.count || 0;
    const newUsers = userData.new?.[0]?.count || 0;
    let totalStudents = 0, totalTutors = 0, totalAdmins = 0;
    (userData.byRole || []).forEach(r => {
      if (r._id === 'student') totalStudents = r.count;
      if (r._id === 'tutor') totalTutors = r.count;
      if (r._id === 'admin') totalAdmins = r.count;
    });

    // Process course stats
    const courseData = courseStats[0] || {};
    const totalCourses = courseData.total?.[0]?.count || 0;
    let publishedCourses = 0, pendingCourses = 0, draftCourses = 0;
    (courseData.byStatus || []).forEach(s => {
      if (s._id === 'published') publishedCourses = s.count;
      if (s._id === 'pending') pendingCourses = s.count;
      if (s._id === 'draft') draftCourses = s.count;
    });

    // Process enrollment stats
    const enrollData = enrollmentStats[0] || {};
    const totalEnrollments = enrollData.total?.[0]?.count || 0;
    let activeEnrollments = 0, completedEnrollments = 0;
    (enrollData.byStatus || []).forEach(s => {
      if (s._id === 'active') activeEnrollments = s.count;
      if (s._id === 'completed') completedEnrollments = s.count;
    });

    // Process payment stats
    let totalPayments = 0, completedPayments = 0, pendingPayments = 0, failedPayments = 0;
    paymentStats.forEach(p => {
      totalPayments += p.count;
      if (p._id === 'completed') completedPayments = p.count;
      if (p._id === 'pending' || p._id === 'processing') pendingPayments += p.count;
      if (p._id === 'failed') failedPayments = p.count;
    });

    const successRate = totalPayments > 0
      ? parseFloat(((completedPayments / totalPayments) * 100).toFixed(2))
      : 0;

    // Process revenue stats
    const revData = revenueStats[0] || {};
    const totalRevenue = revData.total || 0;
    const todayRevenue = revData.today || 0;
    const weekRevenue = revData.week || 0;
    const monthRevenue = revData.month || 0;

    // Process session stats
    const sessData = sessionStats[0] || {};
    const totalLiveSessions = sessData.total?.[0]?.count || 0;
    const scheduledLiveSessions = sessData.scheduled?.[0]?.count || 0;
    const liveLiveSessions = sessData.live?.[0]?.count || 0;
    const completedLiveSessions = sessData.completed?.[0]?.count || 0;

    // Process blog stats
    const blogData = blogStats[0] || {};
    const totalBlogs = blogData.total?.[0]?.count || 0;
    let publishedBlogs = 0, draftBlogs = 0;
    (blogData.byStatus || []).forEach(s => {
      if (s._id === 'published') publishedBlogs = s.count;
      if (s._id === 'draft') draftBlogs = s.count;
    });

    res.json({
      success: true,
      totalUsers,
      totalStudents,
      totalTutors,
      totalAdmins,
      newUsers,
      totalCourses,
      publishedCourses,
      pendingCourses,
      draftCourses,
      totalEnrollments,
      activeEnrollments,
      completedEnrollments,
      paymentStats: {
        total: totalPayments,
        completed: completedPayments,
        pending: pendingPayments,
        failed: failedPayments,
        successRate
      },
      revenueStats: {
        total: totalRevenue,
        today: todayRevenue,
        last7Days: weekRevenue,
        last30Days: monthRevenue,
        byMethod: [],
        topEarningCourses: [],
        averagePerEnrollment: totalEnrollments > 0 ? Math.round(totalRevenue / totalEnrollments) : 0
      },
      liveSessionStats: {
        total: totalLiveSessions,
        scheduled: scheduledLiveSessions,
        live: liveLiveSessions,
        completed: completedLiveSessions,
        totalParticipants: 0,
        avgParticipantsPerSession: 0
      },
      blogStats: {
        total: totalBlogs,
        published: publishedBlogs,
        draft: draftBlogs
      },
      totalRevenue,
      totalPayments: completedPayments,
      recentUsers: recent[0],
      recentCourses: recent[1],
      recentEnrollments: recent[2],
      recentPayments: recent[3]
    });
  } catch (error) {
    console.error('Dashboard error:', error);
    res.status(500).json({ success: false, message: 'Server error', error: error.message });
  }
});

module.exports = router;