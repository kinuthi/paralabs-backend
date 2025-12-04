const Review = require('../models/Review');
const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');

exports.createReview = async (req, res) => {
    try {
        const { courseId } = req.params;
        const { rating, comment, contentQuality, instructorKnowledge, valueForMoney } = req.body;

        const enrollment = await Enrollment.findOne({
            student: req.user.id,
            course: courseId
        });

        if (!enrollment) {
            return res.status(403).json({
                message: 'You must be enrolled in this course to leave a review'
            });
        }

        const existingReview = await Review.findOne({
            student: req.user.id,
            course: courseId
        });

        if (existingReview) {
            return res.status(400).json({ message: 'You have already reviewed this course' });
        }

        const review = await Review.create({
            student: req.user.id,
            course: courseId,
            rating,
            comment,
            contentQuality,
            instructorKnowledge,
            valueForMoney
        });

        await updateCourseRating(courseId);

        res.status(201).json({
            success: true,
            review
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.getCourseReviews = async (req, res) => {
    try {
        const reviews = await Review.find({
            course: req.params.courseId,
            status: 'approved'
        })
            .populate('student', 'name profilePicture')
            .sort('-createdAt');

        res.json({
            success: true,
            count: reviews.length,
            reviews
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.updateReview = async (req, res) => {
    try {
        let review = await Review.findById(req.params.id);

        if (!review) {
            return res.status(404).json({ message: 'Review not found' });
        }

        if (review.student.toString() !== req.user.id) {
            return res.status(403).json({ message: 'Not authorized' });
        }

        review = await Review.findByIdAndUpdate(req.params.id, req.body, {
            new: true,
            runValidators: true
        });

        await updateCourseRating(review.course);

        res.json({
            success: true,
            review
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.deleteReview = async (req, res) => {
    try {
        const review = await Review.findById(req.params.id);

        if (!review) {
            return res.status(404).json({ message: 'Review not found' });
        }

        if (review.student.toString() !== req.user.id && req.user.role !== 'admin') {
            return res.status(403).json({ message: 'Not authorized' });
        }

        const courseId = review.course;
        await review.deleteOne();
        await updateCourseRating(courseId);

        res.json({
            success: true,
            message: 'Review deleted successfully'
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.approveReview = async (req, res) => {
    try {
        const review = await Review.findByIdAndUpdate(
            req.params.id,
            { status: 'approved' },
            { new: true }
        );

        if (!review) {
            return res.status(404).json({ message: 'Review not found' });
        }

        res.json({
            success: true,
            review
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.tutorResponse = async (req, res) => {
    try {
        const { comment } = req.body;
        const review = await Review.findById(req.params.id).populate('course');

        if (!review) {
            return res.status(404).json({ message: 'Review not found' });
        }

        const course = await Course.findById(review.course);

        if (course.tutor.toString() !== req.user.id) {
            return res.status(403).json({ message: 'Not authorized' });
        }

        review.tutorResponse = {
            comment,
            respondedAt: new Date()
        };

        await review.save();

        res.json({
            success: true,
            review
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

async function updateCourseRating(courseId) {
    const reviews = await Review.find({
        course: courseId,
        status: 'approved'
    });

    if (reviews.length > 0) {
        const totalRating = reviews.reduce((acc, review) => acc + review.rating, 0);
        const averageRating = totalRating / reviews.length;

        await Course.findByIdAndUpdate(courseId, {
            averageRating: averageRating.toFixed(1),
            totalRatings: reviews.length
        });
    }
}