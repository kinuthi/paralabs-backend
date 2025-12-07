const express = require('express');
const router = express.Router();
const blogController = require('../controllers/blogController');
const auth = require('../middleware/auth');
const { upload } = require('../config/upload');

// Public routes (no auth required)
router.get('/', blogController.getAllBlogs);
router.get('/popular', blogController.getPopularBlogs);
router.get('/trending', blogController.getTrendingBlogs);
router.get('/categories', blogController.getCategories);
router.get('/:slug', blogController.getBlogBySlug);

// Protected routes (auth required)
router.post('/', auth, upload.single('coverImage'), blogController.createBlog);
router.put('/:id', auth, upload.single('coverImage'), blogController.updateBlog);
router.delete('/:id', auth, blogController.deleteBlog);

// Like/Unlike
router.post('/:id/like', auth, blogController.toggleLike);

// Comments
router.post('/:id/comments', auth, blogController.addComment);
router.delete('/:id/comments/:commentId', auth, blogController.deleteComment);

// My blogs
router.get('/my/blogs', auth, blogController.getMyBlogs);

module.exports = router;