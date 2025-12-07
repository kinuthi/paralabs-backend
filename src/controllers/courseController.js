const Course = require('../models/Course');
const User = require('../models/User');
const Enrollment = require('../models/Enrollment');
const { sendNotification } = require('../utils/notificationHelper');
const { uploadToSpaces } = require('../utils/uploadHelper'); // For DigitalOcean Spaces

exports.createCourse = async (req, res) => {
    try {
        const course = await Course.create({
            ...req.body,
            tutor: req.user.id
        });

        res.status(201).json({
            success: true,
            course
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.getAllCourses = async (req, res) => {
    try {
        const { category, level, status, search, freeOnly } = req.query;

        let query = {};

        if (category) query.category = category;
        if (level) query.level = level;
        if (status) query.status = status;
        if (freeOnly === 'true') query.isFree = true;
        if (search) {
            query.$or = [
                { title: { $regex: search, $options: 'i' } },
                { description: { $regex: search, $options: 'i' } }
            ];
        }

        const courses = await Course.find(query).populate('tutor', 'name email');

        res.json({
            success: true,
            count: courses.length,
            courses
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.getCourse = async (req, res) => {
    try {
        const course = await Course.findById(req.params.id).populate('tutor', 'name email profilePicture');

        if (!course) {
            return res.status(404).json({ message: 'Course not found' });
        }

        res.json({
            success: true,
            course
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.updateCourse = async (req, res) => {
    try {
        let course = await Course.findById(req.params.id);

        if (!course) {
            return res.status(404).json({ message: 'Course not found' });
        }

        if (course.tutor.toString() !== req.user.id && req.user.role !== 'admin') {
            return res.status(403).json({ message: 'Not authorized to update this course' });
        }

        course = await Course.findByIdAndUpdate(req.params.id, req.body, {
            new: true,
            runValidators: true
        });

        res.json({
            success: true,
            course
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.deleteCourse = async (req, res) => {
    try {
        const course = await Course.findById(req.params.id);

        if (!course) {
            return res.status(404).json({ message: 'Course not found' });
        }

        if (course.tutor.toString() !== req.user.id && req.user.role !== 'admin') {
            return res.status(403).json({ message: 'Not authorized to delete this course' });
        }

        await course.deleteOne();

        res.json({
            success: true,
            message: 'Course deleted successfully'
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.approveCourse = async (req, res) => {
    try {
        const course = await Course.findByIdAndUpdate(
            req.params.id,
            { status: 'published', rejectionReason: undefined },
            { new: true }
        ).populate('tutor', 'name email');

        if (!course) {
            return res.status(404).json({ message: 'Course not found' });
        }

        // Send notification to tutor
        try {
            await sendNotification(course.tutor._id, 'course_approved', {
                courseTitle: course.title,
                courseId: course._id
            });
            console.log('✅ Course approval notification sent to tutor');
        } catch (notifError) {
            console.error('Error sending notification:', notifError);
        }

        res.json({
            success: true,
            course
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.rejectCourse = async (req, res) => {
    try {
        const { reason } = req.body;

        if (!reason) {
            return res.status(400).json({ message: 'Rejection reason is required' });
        }

        const course = await Course.findByIdAndUpdate(
            req.params.id,
            { status: 'rejected', rejectionReason: reason },
            { new: true }
        ).populate('tutor', 'name email');

        if (!course) {
            return res.status(404).json({ message: 'Course not found' });
        }

        // Send notification to tutor
        try {
            await sendNotification(course.tutor._id, 'course_rejected', {
                courseTitle: course.title,
                courseId: course._id,
                reason: reason
            });
            console.log('✅ Course rejection notification sent to tutor');
        } catch (notifError) {
            console.error('Error sending notification:', notifError);
        }

        res.json({
            success: true,
            course
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.submitForApproval = async (req, res) => {
    try {
        const course = await Course.findById(req.params.id);

        if (!course) {
            return res.status(404).json({ message: 'Course not found' });
        }

        if (course.tutor.toString() !== req.user.id) {
            return res.status(403).json({ message: 'Not authorized to submit this course' });
        }

        if (course.status !== 'draft' && course.status !== 'rejected') {
            return res.status(400).json({ message: 'Course cannot be submitted in current status' });
        }

        course.status = 'pending';
        course.rejectionReason = undefined;
        await course.save();

        // Send notification to all admins
        try {
            const admins = await User.find({ role: 'admin' });
            const tutor = await User.findById(req.user.id);

            for (const admin of admins) {
                await sendNotification(admin._id, 'course_pending_approval', {
                    courseTitle: course.title,
                    courseId: course._id,
                    tutorName: tutor.name
                });
            }
            console.log(`✅ Course pending approval notifications sent to ${admins.length} admins`);
        } catch (notifError) {
            console.error('Error sending notification:', notifError);
        }

        res.json({
            success: true,
            course
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.getTutorCourses = async (req, res) => {
    try {
        const courses = await Course.find({ tutor: req.user.id });

        res.json({
            success: true,
            count: courses.length,
            courses
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// ========== MODULE MANAGEMENT ==========

exports.addModule = async (req, res) => {
    try {
        const course = await Course.findById(req.params.id);

        if (!course) {
            return res.status(404).json({ message: 'Course not found' });
        }

        if (course.tutor.toString() !== req.user.id && req.user.role !== 'admin') {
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

        res.json({
            success: true,
            message: 'Module added successfully',
            course
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.updateModule = async (req, res) => {
    try {
        const course = await Course.findById(req.params.id);

        if (!course) {
            return res.status(404).json({ message: 'Course not found' });
        }

        if (course.tutor.toString() !== req.user.id && req.user.role !== 'admin') {
            return res.status(403).json({ message: 'Not authorized' });
        }

        const module = course.modules.id(req.params.moduleId);

        if (!module) {
            return res.status(404).json({ message: 'Module not found' });
        }

        Object.assign(module, req.body);
        await course.save();

        res.json({
            success: true,
            message: 'Module updated successfully',
            course
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.deleteModule = async (req, res) => {
    try {
        const course = await Course.findById(req.params.id);

        if (!course) {
            return res.status(404).json({ message: 'Course not found' });
        }

        if (course.tutor.toString() !== req.user.id && req.user.role !== 'admin') {
            return res.status(403).json({ message: 'Not authorized' });
        }

        course.modules.pull(req.params.moduleId);
        await course.save();

        res.json({
            success: true,
            message: 'Module deleted successfully',
            course
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// ========== LESSON MANAGEMENT ==========

exports.addLesson = async (req, res) => {
    try {
        const course = await Course.findById(req.params.id);

        if (!course) {
            return res.status(404).json({ message: 'Course not found' });
        }

        if (course.tutor.toString() !== req.user.id && req.user.role !== 'admin') {
            return res.status(403).json({ message: 'Not authorized' });
        }

        const module = course.modules.id(req.params.moduleId);

        if (!module) {
            return res.status(404).json({ message: 'Module not found' });
        }

        const { title, type, content, videoUrl, duration, quizQuestions, passingScore } = req.body;

        const newLesson = {
            title,
            type,
            content,
            videoUrl,
            duration: duration || 0,
            order: module.lessons.length
        };

        // Add quiz data if lesson type is quiz
        if (type === 'quiz' && quizQuestions) {
            newLesson.quizQuestions = quizQuestions;
            newLesson.passingScore = passingScore || 70;
        }

        module.lessons.push(newLesson);
        await course.save();

        res.json({
            success: true,
            message: 'Lesson added successfully',
            course
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.updateLesson = async (req, res) => {
    try {
        const course = await Course.findById(req.params.id);

        if (!course) {
            return res.status(404).json({ message: 'Course not found' });
        }

        if (course.tutor.toString() !== req.user.id && req.user.role !== 'admin') {
            return res.status(403).json({ message: 'Not authorized' });
        }

        const module = course.modules.id(req.params.moduleId);

        if (!module) {
            return res.status(404).json({ message: 'Module not found' });
        }

        const lesson = module.lessons.id(req.params.lessonId);

        if (!lesson) {
            return res.status(404).json({ message: 'Lesson not found' });
        }

        Object.assign(lesson, req.body);
        await course.save();

        res.json({
            success: true,
            message: 'Lesson updated successfully',
            course
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.deleteLesson = async (req, res) => {
    try {
        const course = await Course.findById(req.params.id);

        if (!course) {
            return res.status(404).json({ message: 'Course not found' });
        }

        if (course.tutor.toString() !== req.user.id && req.user.role !== 'admin') {
            return res.status(403).json({ message: 'Not authorized' });
        }

        const module = course.modules.id(req.params.moduleId);

        if (!module) {
            return res.status(404).json({ message: 'Module not found' });
        }

        module.lessons.pull(req.params.lessonId);
        await course.save();

        res.json({
            success: true,
            message: 'Lesson deleted successfully',
            course
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// ========== COURSE RESOURCES MANAGEMENT ==========

exports.getCourseResources = async (req, res) => {
    try {
        const course = await Course.findById(req.params.id);

        if (!course) {
            return res.status(404).json({ message: 'Course not found' });
        }

        res.json({
            success: true,
            resources: course.resources,
            totalResources: course.resources.length
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.addCourseResource = async (req, res) => {
    try {
        const course = await Course.findById(req.params.id);

        if (!course) {
            return res.status(404).json({ message: 'Course not found' });
        }

        if (course.tutor.toString() !== req.user.id && req.user.role !== 'admin') {
            return res.status(403).json({ message: 'Not authorized' });
        }

        const { title, description, type, fileUrl, fileName, fileSize, isDownloadable } = req.body;

        const newResource = {
            title,
            description,
            type,
            fileUrl,
            fileName,
            fileSize,
            isDownloadable: isDownloadable !== false,
            order: course.resources.length
        };

        course.resources.push(newResource);
        await course.save();

        res.status(201).json({
            success: true,
            message: 'Resource added successfully',
            resource: newResource
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.updateCourseResource = async (req, res) => {
    try {
        const course = await Course.findById(req.params.id);

        if (!course) {
            return res.status(404).json({ message: 'Course not found' });
        }

        if (course.tutor.toString() !== req.user.id && req.user.role !== 'admin') {
            return res.status(403).json({ message: 'Not authorized' });
        }

        const resource = course.resources.id(req.params.resourceId);

        if (!resource) {
            return res.status(404).json({ message: 'Resource not found' });
        }

        Object.assign(resource, req.body);
        await course.save();

        res.json({
            success: true,
            message: 'Resource updated successfully',
            resource
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.deleteCourseResource = async (req, res) => {
    try {
        const course = await Course.findById(req.params.id);

        if (!course) {
            return res.status(404).json({ message: 'Course not found' });
        }

        if (course.tutor.toString() !== req.user.id && req.user.role !== 'admin') {
            return res.status(403).json({ message: 'Not authorized' });
        }

        course.resources.pull(req.params.resourceId);
        await course.save();

        res.json({
            success: true,
            message: 'Resource deleted successfully'
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.downloadResource = async (req, res) => {
    try {
        const course = await Course.findById(req.params.id);

        if (!course) {
            return res.status(404).json({ message: 'Course not found' });
        }

        // Check if user is enrolled
        const enrollment = await Enrollment.findOne({
            student: req.user.id,
            course: req.params.id
        });

        if (!enrollment && req.user.role !== 'admin' && course.tutor.toString() !== req.user.id) {
            return res.status(403).json({ message: 'You must be enrolled to access resources' });
        }

        const resource = course.resources.id(req.params.resourceId);

        if (!resource) {
            return res.status(404).json({ message: 'Resource not found' });
        }

        if (!resource.isDownloadable) {
            return res.status(403).json({ message: 'This resource is not downloadable' });
        }

        // Track download
        if (enrollment) {
            await enrollment.trackResourceDownload(resource._id);
        }

        res.json({
            success: true,
            fileUrl: resource.fileUrl,
            fileName: resource.fileName,
            fileSize: resource.fileSize
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};