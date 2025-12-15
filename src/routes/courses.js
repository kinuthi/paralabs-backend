const express = require('express');
const router = express.Router();
const multer = require('multer');
const Course = require('../models/Course');
const User = require('../models/User');
const Enrollment = require('../models/Enrollment');
const { upload, uploadResource, deleteFromSpaces } = require('../config/upload');
const discountController = require('../controllers/discountController');

// Import auth middleware
const auth = require('../middleware/auth');

// ============================================================================
// DISCOUNT & PRICING ROUTES (public and tutor/admin)
// ============================================================================

// Public - Get active discounts for a course
router.get('/:courseId/discounts/active', discountController.getActiveDiscounts);

// Public - Validate discount code
router.get('/:courseId/discounts/:code/validate', discountController.validateDiscountCode);

// Public - Get corporate pricing quote
router.get('/:courseId/corporate-pricing/quote', discountController.getCorporatePricingQuote);

// Tutor/Admin - Manage discount codes
router.post('/:courseId/discounts', auth, discountController.addDiscountCode);
router.get('/:courseId/discounts', auth, discountController.getCourseDiscounts);
router.put('/:courseId/discounts/:discountId', auth, discountController.updateDiscountCode);
router.delete('/:courseId/discounts/:discountId', auth, discountController.deleteDiscountCode);

// Tutor/Admin - Manage sales
router.post('/:courseId/sale', auth, discountController.createCourseSale);
router.delete('/:courseId/sale', auth, discountController.endCourseSale);

// Tutor/Admin - Manage corporate pricing
router.post('/:courseId/corporate-pricing', auth, discountController.setupCorporatePricing);
router.delete('/:courseId/corporate-pricing', auth, discountController.disableCorporatePricing);

// ============================================================================
// EXISTING COURSE ROUTES
// ============================================================================

// Get my courses (tutor only) - MUST be before /:id route
router.get('/my-courses', auth, async (req, res) => {
  try {
    if (req.user.role !== 'tutor' && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Access denied. Tutors and admins only.' });
    }

    console.log('Fetching courses for user:', req.user.userId, 'role:', req.user.role);

    const courses = await Course.find({ tutor: req.user.userId })
      .populate('tutor', 'name email')
      .sort({ createdAt: -1 });

    console.log('Found courses:', courses.length);

    res.json(courses);
  } catch (error) {
    console.error('Error fetching my courses:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Get all courses (with filters) - No auth required, but uses optional auth for filtering
router.get('/', async (req, res, next) => {
  // Try to authenticate, but don't fail if no token
  if (req.headers.authorization) {
    try {
      await auth(req, res, () => { });
    } catch (error) {
      // Continue without auth
    }
  }

  try {
    const { status, category, level, search, freeOnly } = req.query;
    const filter = {};

    console.log('User making request:', req.user);
    console.log('Query params:', req.query);

    // Only show published courses to non-authenticated users
    // Show courses based on role for authenticated users
    if (req.user) {
      if (req.user.role === 'admin') {
        // Admin can see all courses, filter by status if provided
        if (status) {
          filter.status = status;
        }
        // If no status filter, show all courses
      } else if (req.user.role === 'tutor') {
        // Tutors can see their own courses and published courses
        if (status) {
          filter.status = status;
        } else {
          filter.status = 'published';
        }
      } else {
        // Students can only see published courses
        filter.status = 'published';
      }
    } else {
      // Unauthenticated users can only see published courses
      filter.status = 'published';
    }

    if (category) filter.category = category;
    if (level) filter.level = level;
    if (freeOnly === 'true') {
      filter.$or = [{ isFree: true }, { price: 0 }];
    }
    if (search) {
      filter.$or = [
        { title: { $regex: search, $options: 'i' } },
        { description: { $regex: search, $options: 'i' } }
      ];
    }

    console.log('Course filter:', JSON.stringify(filter));

    const courses = await Course.find(filter)
      .populate('tutor', 'name email')
      .sort({ createdAt: -1 });

    console.log(`Found ${courses.length} courses`);

    res.json({ courses });
  } catch (error) {
    console.error('Error fetching courses:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Get single course by ID - No auth required (includes pricing info)
router.get('/:id', async (req, res) => {
  try {
    const course = await Course.findById(req.params.id)
      .populate('tutor', 'name email');

    if (!course) {
      return res.status(404).json({ message: 'Course not found' });
    }

    // Add effective price info
    const effectivePrice = course.getEffectivePrice();
    const courseData = course.toObject();
    courseData.effectivePrice = effectivePrice;

    // Add sale info if active
    if (course.saleActive) {
      courseData.saleInfo = {
        salePrice: course.salePrice,
        originalPrice: course.price,
        savings: course.price - course.salePrice,
        savingsPercentage: (((course.price - course.salePrice) / course.price) * 100).toFixed(2),
        endDate: course.saleEndDate
      };
    }

    // Add corporate pricing availability
    if (course.corporatePricing && course.corporatePricing.enabled) {
      courseData.corporatePricingAvailable = true;
      courseData.corporatePricingCustomQuote = course.corporatePricing.customQuote;
    }

    res.json({ course: courseData });
  } catch (error) {
    console.error('Error fetching course:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Create course (Tutor/Admin) with image upload
router.post('/', auth, upload.single('coverImage'), async (req, res) => {
  try {
    console.log('=== CREATE COURSE REQUEST ===');
    console.log('User:', req.user);
    console.log('Request body:', req.body);
    console.log('Request file:', req.file);

    const {
      title,
      description,
      category,
      level,
      price,
      duration,
      learningOutcomes,
      prerequisites
    } = req.body;

    // Validate required fields
    if (!title || !description || !category) {
      console.log('Validation failed: missing required fields');

      // Delete uploaded file if validation fails
      if (req.file && req.file.location) {
        await deleteFromSpaces(req.file.location);
      }

      return res.status(400).json({
        message: 'Missing required fields',
        required: ['title', 'description', 'category']
      });
    }

    const courseData = {
      title,
      description,
      tutor: req.user.userId,
      category,
      level: level || 'beginner',
      price: price ? parseFloat(price) : 0,
      duration: duration ? parseInt(duration) : 0,
      learningOutcomes: learningOutcomes ? JSON.parse(learningOutcomes) : [],
      prerequisites: prerequisites ? JSON.parse(prerequisites) : []
    };

    // Add cover image URL if uploaded
    if (req.file && req.file.location) {
      courseData.coverImage = req.file.location;
      console.log('Cover image URL:', req.file.location);
    }

    // Admin courses are automatically published
    if (req.user.role === 'admin') {
      courseData.status = 'published';
    } else {
      courseData.status = 'draft';
    }

    console.log('Creating course with data:', courseData);

    const course = await Course.create(courseData);
    console.log('Course created successfully:', course._id);

    await course.populate('tutor', 'name email');

    res.status(201).json({
      message: 'Course created successfully',
      course
    });
  } catch (error) {
    console.error('Error creating course:', error);

    // Delete uploaded file if course creation fails
    if (req.file && req.file.location) {
      await deleteFromSpaces(req.file.location);
    }

    res.status(500).json({
      message: 'Server error',
      error: error.message,
      stack: process.env.NODE_ENV === 'development' ? error.stack : undefined
    });
  }
});

// Update course (Tutor - own courses only, Admin - all courses) with optional image upload
router.put('/:id', auth, upload.single('coverImage'), async (req, res) => {
  try {
    console.log('=== UPDATE COURSE REQUEST ===');
    console.log('User:', req.user);
    console.log('Request body:', req.body);
    console.log('Request file:', req.file);

    const course = await Course.findById(req.params.id);

    if (!course) {
      // Delete uploaded file if course not found
      if (req.file && req.file.location) {
        await deleteFromSpaces(req.file.location);
      }
      return res.status(404).json({ message: 'Course not found' });
    }

    // Check authorization
    if (req.user.role !== 'admin' && course.tutor.toString() !== req.user.userId) {
      // Delete uploaded file if not authorized
      if (req.file && req.file.location) {
        await deleteFromSpaces(req.file.location);
      }
      return res.status(403).json({ message: 'Not authorized to update this course' });
    }

    const {
      title,
      description,
      category,
      level,
      price,
      duration,
      learningOutcomes,
      prerequisites
    } = req.body;

    if (title) course.title = title;
    if (description) course.description = description;
    if (category) course.category = category;
    if (level) course.level = level;
    if (price !== undefined) course.price = parseFloat(price);
    if (duration !== undefined) course.duration = parseInt(duration);
    if (learningOutcomes) course.learningOutcomes = JSON.parse(learningOutcomes);
    if (prerequisites) course.prerequisites = JSON.parse(prerequisites);

    // Handle cover image update
    if (req.file && req.file.location) {
      // Delete old image if exists
      if (course.coverImage) {
        await deleteFromSpaces(course.coverImage);
      }
      course.coverImage = req.file.location;
      console.log('Updated cover image:', req.file.location);
    }

    await course.save();
    await course.populate('tutor', 'name email');

    res.json({ message: 'Course updated successfully', course });
  } catch (error) {
    console.error('Error updating course:', error);

    // Delete uploaded file if update fails
    if (req.file && req.file.location) {
      await deleteFromSpaces(req.file.location);
    }

    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Delete course (Tutor - own courses only, Admin - all courses)
router.delete('/:id', auth, async (req, res) => {
  try {
    const course = await Course.findById(req.params.id);

    if (!course) {
      return res.status(404).json({ message: 'Course not found' });
    }

    // Check authorization
    if (req.user.role !== 'admin' && course.tutor.toString() !== req.user.userId) {
      return res.status(403).json({ message: 'Not authorized to delete this course' });
    }

    // Delete cover image from Spaces if exists
    if (course.coverImage) {
      await deleteFromSpaces(course.coverImage);
    }

    // Delete all resource files
    for (const resource of course.resources) {
      if (resource.fileUrl) {
        await deleteFromSpaces(resource.fileUrl);
      }
    }

    await Course.findByIdAndDelete(req.params.id);

    res.json({ message: 'Course deleted successfully' });
  } catch (error) {
    console.error('Error deleting course:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Submit course for approval (Tutor only)
router.put('/:id/submit', auth, async (req, res) => {
  try {
    // Check if user is tutor
    if (req.user.role !== 'tutor') {
      return res.status(403).json({ message: 'Only tutors can submit courses for approval' });
    }

    const course = await Course.findById(req.params.id);

    if (!course) {
      return res.status(404).json({ message: 'Course not found' });
    }

    if (course.tutor.toString() !== req.user.userId) {
      return res.status(403).json({ message: 'Not authorized to submit this course' });
    }

    if (course.status !== 'draft' && course.status !== 'rejected') {
      return res.status(400).json({ message: 'Course cannot be submitted in current status' });
    }

    course.status = 'pending';
    course.rejectionReason = undefined;
    await course.save();

    // Send notification to admins
    try {
      const { sendNotification } = require('../utils/notificationHelper');
      const admins = await User.find({ role: 'admin' });
      const tutor = await User.findById(req.user.userId);

      for (const admin of admins) {
        await sendNotification(admin._id, 'course_pending_approval', {
          courseTitle: course.title,
          courseId: course._id,
          tutorName: tutor.name
        });
      }
    } catch (notifError) {
      console.error('Error sending notification:', notifError);
    }

    res.json({ message: 'Course submitted for approval', course });
  } catch (error) {
    console.error('Error submitting course:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Approve course (Admin only)
router.put('/:id/approve', auth, async (req, res) => {
  try {
    // Check if user is admin
    if (req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Only admins can approve courses' });
    }

    const course = await Course.findById(req.params.id).populate('tutor', 'name email');

    if (!course) {
      return res.status(404).json({ message: 'Course not found' });
    }

    course.status = 'published';
    course.rejectionReason = undefined;
    await course.save();

    // Send notification to tutor
    try {
      const { sendNotification } = require('../utils/notificationHelper');
      await sendNotification(course.tutor._id, 'course_approved', {
        courseTitle: course.title,
        courseId: course._id
      });
    } catch (notifError) {
      console.error('Error sending notification:', notifError);
    }

    res.json({ message: 'Course approved successfully', course });
  } catch (error) {
    console.error('Error approving course:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Reject course (Admin only)
router.put('/:id/reject', auth, async (req, res) => {
  try {
    // Check if user is admin
    if (req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Only admins can reject courses' });
    }

    const { reason } = req.body;

    if (!reason) {
      return res.status(400).json({ message: 'Rejection reason is required' });
    }

    const course = await Course.findById(req.params.id).populate('tutor', 'name email');

    if (!course) {
      return res.status(404).json({ message: 'Course not found' });
    }

    course.status = 'rejected';
    course.rejectionReason = reason;
    await course.save();

    // Send notification to tutor
    try {
      const { sendNotification } = require('../utils/notificationHelper');
      await sendNotification(course.tutor._id, 'course_rejected', {
        courseTitle: course.title,
        courseId: course._id,
        reason: reason
      });
    } catch (notifError) {
      console.error('Error sending notification:', notifError);
    }

    res.json({ message: 'Course rejected', course });
  } catch (error) {
    console.error('Error rejecting course:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// ========== MODULE MANAGEMENT ========== (keeping existing code)
router.post('/:id/modules', auth, async (req, res) => {
  try {
    const course = await Course.findById(req.params.id);
    if (!course) return res.status(404).json({ message: 'Course not found' });
    if (req.user.role !== 'admin' && course.tutor.toString() !== req.user.userId) {
      return res.status(403).json({ message: 'Not authorized' });
    }
    const { title, description, duration } = req.body;
    course.modules.push({
      title,
      description,
      duration: duration || 0,
      order: course.modules.length,
      lessons: []
    });
    await course.save();
    res.json({ message: 'Module added successfully', course });
  } catch (error) {
    console.error('Error adding module:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

router.put('/:id/modules/:moduleId', auth, async (req, res) => {
  try {
    const course = await Course.findById(req.params.id);
    if (!course) return res.status(404).json({ message: 'Course not found' });
    if (req.user.role !== 'admin' && course.tutor.toString() !== req.user.userId) {
      return res.status(403).json({ message: 'Not authorized' });
    }
    const module = course.modules.id(req.params.moduleId);
    if (!module) return res.status(404).json({ message: 'Module not found' });
    const { title, description, duration } = req.body;
    if (title) module.title = title;
    if (description) module.description = description;
    if (duration !== undefined) module.duration = duration;
    await course.save();
    res.json({ message: 'Module updated successfully', course });
  } catch (error) {
    console.error('Error updating module:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

router.delete('/:id/modules/:moduleId', auth, async (req, res) => {
  try {
    const course = await Course.findById(req.params.id);
    if (!course) return res.status(404).json({ message: 'Course not found' });
    if (req.user.role !== 'admin' && course.tutor.toString() !== req.user.userId) {
      return res.status(403).json({ message: 'Not authorized' });
    }
    course.modules.pull(req.params.moduleId);
    await course.save();
    res.json({ message: 'Module deleted successfully', course });
  } catch (error) {
    console.error('Error deleting module:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// ========== LESSON MANAGEMENT ========== (keeping existing routes)
router.post('/:id/modules/:moduleId/lessons', auth, async (req, res) => {
  try {
    const course = await Course.findById(req.params.id);
    if (!course) return res.status(404).json({ message: 'Course not found' });
    if (req.user.role !== 'admin' && course.tutor.toString() !== req.user.userId) {
      return res.status(403).json({ message: 'Not authorized' });
    }
    const module = course.modules.id(req.params.moduleId);
    if (!module) return res.status(404).json({ message: 'Module not found' });
    const { title, type, content, videoUrl, duration, quizQuestions, passingScore } = req.body;
    const newLesson = {
      title,
      type: type || 'video',
      content,
      videoUrl,
      duration: duration || 0,
      order: module.lessons.length
    };
    if (type === 'quiz' && quizQuestions) {
      newLesson.quizQuestions = quizQuestions;
      newLesson.passingScore = passingScore || 70;
    }
    module.lessons.push(newLesson);
    await course.save();
    res.json({ message: 'Lesson added successfully', course });
  } catch (error) {
    console.error('Error adding lesson:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

router.put('/:id/modules/:moduleId/lessons/:lessonId', auth, async (req, res) => {
  try {
    const course = await Course.findById(req.params.id);
    if (!course) return res.status(404).json({ message: 'Course not found' });
    if (req.user.role !== 'admin' && course.tutor.toString() !== req.user.userId) {
      return res.status(403).json({ message: 'Not authorized' });
    }
    const module = course.modules.id(req.params.moduleId);
    if (!module) return res.status(404).json({ message: 'Module not found' });
    const lesson = module.lessons.id(req.params.lessonId);
    if (!lesson) return res.status(404).json({ message: 'Lesson not found' });
    const { title, type, content, videoUrl, duration, quizQuestions, passingScore } = req.body;
    if (title) lesson.title = title;
    if (type) lesson.type = type;
    if (content !== undefined) lesson.content = content;
    if (videoUrl !== undefined) lesson.videoUrl = videoUrl;
    if (duration !== undefined) lesson.duration = duration;
    if (type === 'quiz' && quizQuestions) {
      lesson.quizQuestions = quizQuestions;
      lesson.passingScore = passingScore || lesson.passingScore || 70;
    }
    await course.save();
    res.json({ message: 'Lesson updated successfully', course });
  } catch (error) {
    console.error('Error updating lesson:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

router.delete('/:id/modules/:moduleId/lessons/:lessonId', auth, async (req, res) => {
  try {
    const course = await Course.findById(req.params.id);
    if (!course) return res.status(404).json({ message: 'Course not found' });
    if (req.user.role !== 'admin' && course.tutor.toString() !== req.user.userId) {
      return res.status(403).json({ message: 'Not authorized' });
    }
    const module = course.modules.id(req.params.moduleId);
    if (!module) return res.status(404).json({ message: 'Module not found' });
    module.lessons.pull(req.params.lessonId);
    await course.save();
    res.json({ message: 'Lesson deleted successfully', course });
  } catch (error) {
    console.error('Error deleting lesson:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// ========== COURSE RESOURCES ========== (keeping existing code)
router.get('/:id/resources', async (req, res) => {
  try {
    const course = await Course.findById(req.params.id);
    if (!course) return res.status(404).json({ message: 'Course not found' });
    res.json({
      success: true,
      resources: course.resources,
      totalResources: course.resources.length
    });
  } catch (error) {
    console.error('Error fetching resources:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

router.post('/:id/resources', auth, (req, res) => {
  uploadResource.single('file')(req, res, async (err) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({
          success: false,
          message: 'File too large. Maximum file size is 50MB.',
          error: 'FILE_TOO_LARGE'
        });
      }
      return res.status(400).json({
        success: false,
        message: err.message,
        error: err.code
      });
    } else if (err) {
      return res.status(400).json({
        success: false,
        message: err.message || 'File upload error',
        error: 'UPLOAD_ERROR'
      });
    }

    try {
      const course = await Course.findById(req.params.id);
      if (!course) {
        if (req.file && req.file.location) await deleteFromSpaces(req.file.location);
        return res.status(404).json({ success: false, message: 'Course not found' });
      }
      if (req.user.role !== 'admin' && course.tutor.toString() !== req.user.userId) {
        if (req.file && req.file.location) await deleteFromSpaces(req.file.location);
        return res.status(403).json({ success: false, message: 'Not authorized' });
      }
      const { title, description, type, isDownloadable } = req.body;
      if (!req.file) {
        return res.status(400).json({ success: false, message: 'File is required' });
      }
      const newResource = {
        title,
        description,
        type,
        fileUrl: req.file.location,
        fileName: req.file.originalname,
        fileSize: req.file.size,
        isDownloadable: isDownloadable !== 'false',
        order: course.resources.length
      };
      course.resources.push(newResource);
      await course.save();
      res.status(201).json({
        success: true,
        message: 'Resource added successfully',
        resource: course.resources[course.resources.length - 1]
      });
    } catch (error) {
      console.error('Error adding resource:', error);
      if (req.file && req.file.location) await deleteFromSpaces(req.file.location);
      res.status(500).json({ success: false, message: 'Server error', error: error.message });
    }
  });
});

router.put('/:id/resources/:resourceId', auth, async (req, res) => {
  try {
    const course = await Course.findById(req.params.id);
    if (!course) return res.status(404).json({ success: false, message: 'Course not found' });
    if (req.user.role !== 'admin' && course.tutor.toString() !== req.user.userId) {
      return res.status(403).json({ success: false, message: 'Not authorized' });
    }
    const resource = course.resources.id(req.params.resourceId);
    if (!resource) return res.status(404).json({ success: false, message: 'Resource not found' });
    const { title, description, type, isDownloadable } = req.body;
    if (title) resource.title = title;
    if (description !== undefined) resource.description = description;
    if (type) resource.type = type;
    if (isDownloadable !== undefined) resource.isDownloadable = isDownloadable;
    await course.save();
    res.json({ success: true, message: 'Resource updated successfully', resource });
  } catch (error) {
    console.error('Error updating resource:', error);
    res.status(500).json({ success: false, message: 'Server error', error: error.message });
  }
});

router.delete('/:id/resources/:resourceId', auth, async (req, res) => {
  try {
    const course = await Course.findById(req.params.id);
    if (!course) return res.status(404).json({ success: false, message: 'Course not found' });
    if (req.user.role !== 'admin' && course.tutor.toString() !== req.user.userId) {
      return res.status(403).json({ success: false, message: 'Not authorized' });
    }
    const resource = course.resources.id(req.params.resourceId);
    if (!resource) return res.status(404).json({ success: false, message: 'Resource not found' });
    if (resource.fileUrl) await deleteFromSpaces(resource.fileUrl);
    course.resources.pull(req.params.resourceId);
    await course.save();
    res.json({ success: true, message: 'Resource deleted successfully' });
  } catch (error) {
    console.error('Error deleting resource:', error);
    res.status(500).json({ success: false, message: 'Server error', error: error.message });
  }
});

router.get('/:id/resources/:resourceId/download', auth, async (req, res) => {
  try {
    const course = await Course.findById(req.params.id);
    if (!course) return res.status(404).json({ success: false, message: 'Course not found' });
    const enrollment = await Enrollment.findOne({
      student: req.user.userId,
      course: req.params.id
    });
    if (!enrollment && req.user.role !== 'admin' && course.tutor.toString() !== req.user.userId) {
      return res.status(403).json({ success: false, message: 'You must be enrolled to access resources' });
    }
    const resource = course.resources.id(req.params.resourceId);
    if (!resource) return res.status(404).json({ success: false, message: 'Resource not found' });
    if (!resource.isDownloadable) {
      return res.status(403).json({ success: false, message: 'This resource is not downloadable' });
    }
    if (enrollment) await enrollment.trackResourceDownload(resource._id);
    res.json({
      success: true,
      fileUrl: resource.fileUrl,
      fileName: resource.fileName,
      fileSize: resource.fileSize
    });
  } catch (error) {
    console.error('Error downloading resource:', error);
    res.status(500).json({ success: false, message: 'Server error', error: error.message });
  }
});

module.exports = router;