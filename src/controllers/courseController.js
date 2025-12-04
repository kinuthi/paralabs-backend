const Course = require('../models/Course');
const User = require('../models/User');
const { sendNotification } = require('../utils/notificationHelper');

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
        const { category, level, status, search } = req.query;

        let query = {};

        if (category) query.category = category;
        if (level) query.level = level;
        if (status) query.status = status;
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
