const express = require('express');
const router = express.Router();
const Review = require('../models/Review');
const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');
const auth = require('../middleware/auth');

// Get reviews for a course
router.get('/course/:courseId', async (req, res) => {
  try {
    const reviews = await Review.find({ course: req.params.courseId })
      .populate('user', 'name')
      .sort({ createdAt: -1 });

    res.json({ reviews });
  } catch (error) {
    console.error('Error fetching reviews:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Create a review
router.post('/', auth, async (req, res) => {
  try {
    const { courseId, rating, comment } = req.body;

    // Validate input
    if (!courseId || !rating) {
      return res.status(400).json({ message: 'Course ID and rating are required' });
    }

    if (rating < 1 || rating > 5) {
      return res.status(400).json({ message: 'Rating must be between 1 and 5' });
    }

    // Check if course exists
    const course = await Course.findById(courseId);
    if (!course) {
      return res.status(404).json({ message: 'Course not found' });
    }

    // Check if user is enrolled in the course
    const enrollment = await Enrollment.findOne({
      student: req.user.userId,
      course: courseId,
    });

    if (!enrollment) {
      return res.status(403).json({ message: 'You must be enrolled in this course to leave a review' });
    }

    // Check if user has already reviewed this course
    const existingReview = await Review.findOne({
      user: req.user.userId,
      course: courseId,
    });

    if (existingReview) {
      return res.status(400).json({ message: 'You have already reviewed this course' });
    }

    // Create review
    const review = await Review.create({
      user: req.user.userId,
      course: courseId,
      rating,
      comment,
    });

    // Update course rating
    const allReviews = await Review.find({ course: courseId });
    const averageRating = allReviews.reduce((sum, r) => sum + r.rating, 0) / allReviews.length;
    
    course.averageRating = averageRating;
    course.totalRatings = allReviews.length;
    await course.save();

    await review.populate('user', 'name');

    res.status(201).json({
      message: 'Review created successfully',
      review,
    });
  } catch (error) {
    console.error('Error creating review:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Update a review
router.put('/:id', auth, async (req, res) => {
  try {
    const review = await Review.findById(req.params.id);

    if (!review) {
      return res.status(404).json({ message: 'Review not found' });
    }

    // Check authorization
    if (review.user.toString() !== req.user.userId) {
      return res.status(403).json({ message: 'Not authorized to update this review' });
    }

    const { rating, comment } = req.body;

    if (rating !== undefined) {
      if (rating < 1 || rating > 5) {
        return res.status(400).json({ message: 'Rating must be between 1 and 5' });
      }
      review.rating = rating;
    }

    if (comment !== undefined) {
      review.comment = comment;
    }

    await review.save();

    // Update course rating
    const allReviews = await Review.find({ course: review.course });
    const averageRating = allReviews.reduce((sum, r) => sum + r.rating, 0) / allReviews.length;
    
    await Course.findByIdAndUpdate(review.course, {
      averageRating: averageRating,
      totalRatings: allReviews.length,
    });

    await review.populate('user', 'name');

    res.json({ message: 'Review updated successfully', review });
  } catch (error) {
    console.error('Error updating review:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Delete a review
router.delete('/:id', auth, async (req, res) => {
  try {
    const review = await Review.findById(req.params.id);

    if (!review) {
      return res.status(404).json({ message: 'Review not found' });
    }

    // Check authorization (user or admin)
    if (review.user.toString() !== req.user.userId && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Not authorized to delete this review' });
    }

    const courseId = review.course;
    await Review.findByIdAndDelete(req.params.id);

    // Update course rating
    const allReviews = await Review.find({ course: courseId });
    const averageRating = allReviews.length > 0
      ? allReviews.reduce((sum, r) => sum + r.rating, 0) / allReviews.length
      : 0;
    
    await Course.findByIdAndUpdate(courseId, {
      averageRating: averageRating,
      totalRatings: allReviews.length,
    });

    res.json({ message: 'Review deleted successfully' });
  } catch (error) {
    console.error('Error deleting review:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Get user's review for a course
router.get('/my-review/:courseId', auth, async (req, res) => {
  try {
    const review = await Review.findOne({
      user: req.user.userId,
      course: req.params.courseId,
    }).populate('user', 'name');

    res.json({ review });
  } catch (error) {
    console.error('Error fetching user review:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

module.exports = router;
