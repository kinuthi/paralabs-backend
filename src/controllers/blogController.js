const Blog = require('../models/Blog');
const User = require('../models/User');
const { deleteFromSpaces } = require('../config/upload');

// Get all blogs with filters
exports.getAllBlogs = async (req, res) => {
    try {
        const {
            status,
            category,
            tags,
            author,
            featured,
            search,
            page = 1,
            limit = 10,
            sortBy = 'publishedAt',
            order = 'desc'
        } = req.query;

        const filter = {};

        // Only show published blogs to non-authenticated users
        if (!req.user || req.user.role === 'student') {
            filter.status = 'published';
        } else if (req.user.role === 'tutor') {
            // Tutors can see their own blogs and published blogs
            filter.$or = [
                { author: req.user.userId },
                { status: 'published' }
            ];
        }
        // Admin can see all blogs (no filter)

        if (status && req.user && req.user.role === 'admin') {
            filter.status = status;
        }
        if (category) filter.category = category;
        if (tags) filter.tags = { $in: tags.split(',') };
        if (author) filter.author = author;
        if (featured === 'true') filter.featured = true;
        if (search) {
            filter.$or = [
                { title: { $regex: search, $options: 'i' } },
                { excerpt: { $regex: search, $options: 'i' } },
                { content: { $regex: search, $options: 'i' } }
            ];
        }

        const sortOrder = order === 'asc' ? 1 : -1;
        const sortOptions = { [sortBy]: sortOrder };

        const skip = (parseInt(page) - 1) * parseInt(limit);

        const blogs = await Blog.find(filter)
            .populate('author', 'name email')
            .select('-comments') // Exclude comments from list view
            .sort(sortOptions)
            .skip(skip)
            .limit(parseInt(limit));

        const total = await Blog.countDocuments(filter);

        res.json({
            success: true,
            blogs,
            pagination: {
                page: parseInt(page),
                limit: parseInt(limit),
                total,
                pages: Math.ceil(total / parseInt(limit))
            }
        });
    } catch (error) {
        console.error('Error fetching blogs:', error);
        res.status(500).json({
            success: false,
            message: 'Server error',
            error: error.message
        });
    }
};

// Get single blog by slug or ID
exports.getBlogBySlug = async (req, res) => {
    try {
        const { slug } = req.params;

        // Try to find by slug first, then by ID
        let blog = await Blog.findOne({ slug })
            .populate('author', 'name email')
            .populate('comments.author', 'name email');

        if (!blog) {
            blog = await Blog.findById(slug)
                .populate('author', 'name email')
                .populate('comments.author', 'name email');
        }

        if (!blog) {
            return res.status(404).json({
                success: false,
                message: 'Blog not found'
            });
        }

        // Check if user can access this blog
        if (blog.status !== 'published') {
            if (!req.user || (req.user.role !== 'admin' && blog.author._id.toString() !== req.user.userId)) {
                return res.status(403).json({
                    success: false,
                    message: 'Access denied'
                });
            }
        }

        // Increment views (only for published blogs)
        if (blog.status === 'published') {
            await blog.incrementViews();
        }

        res.json({
            success: true,
            blog
        });
    } catch (error) {
        console.error('Error fetching blog:', error);
        res.status(500).json({
            success: false,
            message: 'Server error',
            error: error.message
        });
    }
};

// Create new blog
exports.createBlog = async (req, res) => {
    try {
        const {
            title,
            excerpt,
            content,
            category,
            tags,
            status,
            featured,
            seo
        } = req.body;

        // Validate required fields
        if (!title || !excerpt || !content || !category) {
            if (req.file && req.file.location) {
                await deleteFromSpaces(req.file.location);
            }
            return res.status(400).json({
                success: false,
                message: 'Missing required fields',
                required: ['title', 'excerpt', 'content', 'category']
            });
        }

        const blogData = {
            title,
            excerpt,
            content,
            category,
            author: req.user.userId,
            tags: tags ? (Array.isArray(tags) ? tags : JSON.parse(tags)) : [],
            status: status || 'draft',
            featured: featured === 'true' || featured === true,
            seo: seo ? JSON.parse(seo) : {}
        };

        // Add cover image if uploaded
        if (req.file && req.file.location) {
            blogData.coverImage = req.file.location;
        }

        // Only admin can set featured
        if (req.user.role !== 'admin' && blogData.featured) {
            blogData.featured = false;
        }

        const blog = await Blog.create(blogData);
        await blog.populate('author', 'name email');

        res.status(201).json({
            success: true,
            message: 'Blog created successfully',
            blog
        });
    } catch (error) {
        console.error('Error creating blog:', error);

        // Delete uploaded file if blog creation fails
        if (req.file && req.file.location) {
            await deleteFromSpaces(req.file.location);
        }

        res.status(500).json({
            success: false,
            message: 'Server error',
            error: error.message
        });
    }
};

// Update blog
exports.updateBlog = async (req, res) => {
    try {
        const { id } = req.params;
        const blog = await Blog.findById(id);

        if (!blog) {
            if (req.file && req.file.location) {
                await deleteFromSpaces(req.file.location);
            }
            return res.status(404).json({
                success: false,
                message: 'Blog not found'
            });
        }

        // Check authorization
        if (req.user.role !== 'admin' && blog.author.toString() !== req.user.userId) {
            if (req.file && req.file.location) {
                await deleteFromSpaces(req.file.location);
            }
            return res.status(403).json({
                success: false,
                message: 'Not authorized to update this blog'
            });
        }

        const {
            title,
            excerpt,
            content,
            category,
            tags,
            status,
            featured,
            seo
        } = req.body;

        if (title) blog.title = title;
        if (excerpt) blog.excerpt = excerpt;
        if (content) blog.content = content;
        if (category) blog.category = category;
        if (tags) blog.tags = Array.isArray(tags) ? tags : JSON.parse(tags);
        if (status) blog.status = status;
        if (seo) blog.seo = JSON.parse(seo);

        // Only admin can set featured
        if (req.user.role === 'admin' && featured !== undefined) {
            blog.featured = featured === 'true' || featured === true;
        }

        // Handle cover image update
        if (req.file && req.file.location) {
            // Delete old image if exists
            if (blog.coverImage) {
                await deleteFromSpaces(blog.coverImage);
            }
            blog.coverImage = req.file.location;
        }

        await blog.save();
        await blog.populate('author', 'name email');

        res.json({
            success: true,
            message: 'Blog updated successfully',
            blog
        });
    } catch (error) {
        console.error('Error updating blog:', error);

        // Delete uploaded file if update fails
        if (req.file && req.file.location) {
            await deleteFromSpaces(req.file.location);
        }

        res.status(500).json({
            success: false,
            message: 'Server error',
            error: error.message
        });
    }
};

// Delete blog
exports.deleteBlog = async (req, res) => {
    try {
        const { id } = req.params;
        const blog = await Blog.findById(id);

        if (!blog) {
            return res.status(404).json({
                success: false,
                message: 'Blog not found'
            });
        }

        // Check authorization
        if (req.user.role !== 'admin' && blog.author.toString() !== req.user.userId) {
            return res.status(403).json({
                success: false,
                message: 'Not authorized to delete this blog'
            });
        }

        // Delete cover image from storage
        if (blog.coverImage) {
            await deleteFromSpaces(blog.coverImage);
        }

        await Blog.findByIdAndDelete(id);

        res.json({
            success: true,
            message: 'Blog deleted successfully'
        });
    } catch (error) {
        console.error('Error deleting blog:', error);
        res.status(500).json({
            success: false,
            message: 'Server error',
            error: error.message
        });
    }
};

// Toggle like on blog
exports.toggleLike = async (req, res) => {
    try {
        const { id } = req.params;
        const blog = await Blog.findById(id);

        if (!blog) {
            return res.status(404).json({
                success: false,
                message: 'Blog not found'
            });
        }

        if (blog.status !== 'published') {
            return res.status(403).json({
                success: false,
                message: 'Cannot like unpublished blog'
            });
        }

        await blog.toggleLike(req.user.userId);

        res.json({
            success: true,
            message: blog.likes.includes(req.user.userId) ? 'Blog liked' : 'Blog unliked',
            likeCount: blog.likes.length
        });
    } catch (error) {
        console.error('Error toggling like:', error);
        res.status(500).json({
            success: false,
            message: 'Server error',
            error: error.message
        });
    }
};

// Add comment to blog
exports.addComment = async (req, res) => {
    try {
        const { id } = req.params;
        const { content } = req.body;

        if (!content || content.trim() === '') {
            return res.status(400).json({
                success: false,
                message: 'Comment content is required'
            });
        }

        const blog = await Blog.findById(id);

        if (!blog) {
            return res.status(404).json({
                success: false,
                message: 'Blog not found'
            });
        }

        if (blog.status !== 'published') {
            return res.status(403).json({
                success: false,
                message: 'Cannot comment on unpublished blog'
            });
        }

        await blog.addComment(req.user.userId, content);
        await blog.populate('comments.author', 'name email');

        res.status(201).json({
            success: true,
            message: 'Comment added successfully',
            comment: blog.comments[blog.comments.length - 1]
        });
    } catch (error) {
        console.error('Error adding comment:', error);
        res.status(500).json({
            success: false,
            message: 'Server error',
            error: error.message
        });
    }
};

// Delete comment
exports.deleteComment = async (req, res) => {
    try {
        const { id, commentId } = req.params;
        const blog = await Blog.findById(id);

        if (!blog) {
            return res.status(404).json({
                success: false,
                message: 'Blog not found'
            });
        }

        const comment = blog.comments.id(commentId);

        if (!comment) {
            return res.status(404).json({
                success: false,
                message: 'Comment not found'
            });
        }

        // Check authorization (admin, blog author, or comment author)
        if (
            req.user.role !== 'admin' &&
            blog.author.toString() !== req.user.userId &&
            comment.author.toString() !== req.user.userId
        ) {
            return res.status(403).json({
                success: false,
                message: 'Not authorized to delete this comment'
            });
        }

        await blog.deleteComment(commentId);

        res.json({
            success: true,
            message: 'Comment deleted successfully'
        });
    } catch (error) {
        console.error('Error deleting comment:', error);
        res.status(500).json({
            success: false,
            message: 'Server error',
            error: error.message
        });
    }
};

// Get popular blogs
exports.getPopularBlogs = async (req, res) => {
    try {
        const { limit = 10 } = req.query;
        const blogs = await Blog.getPopularBlogs(parseInt(limit));

        res.json({
            success: true,
            blogs
        });
    } catch (error) {
        console.error('Error fetching popular blogs:', error);
        res.status(500).json({
            success: false,
            message: 'Server error',
            error: error.message
        });
    }
};

// Get trending blogs
exports.getTrendingBlogs = async (req, res) => {
    try {
        const { days = 7, limit = 10 } = req.query;
        const blogs = await Blog.getTrendingBlogs(parseInt(days), parseInt(limit));

        res.json({
            success: true,
            blogs
        });
    } catch (error) {
        console.error('Error fetching trending blogs:', error);
        res.status(500).json({
            success: false,
            message: 'Server error',
            error: error.message
        });
    }
};

// Get my blogs (author's own blogs)
exports.getMyBlogs = async (req, res) => {
    try {
        const { status, page = 1, limit = 10 } = req.query;
        const filter = { author: req.user.userId };

        if (status) {
            filter.status = status;
        }

        const skip = (parseInt(page) - 1) * parseInt(limit);

        const blogs = await Blog.find(filter)
            .populate('author', 'name email')
            .select('-comments')
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(parseInt(limit));

        const total = await Blog.countDocuments(filter);

        res.json({
            success: true,
            blogs,
            pagination: {
                page: parseInt(page),
                limit: parseInt(limit),
                total,
                pages: Math.ceil(total / parseInt(limit))
            }
        });
    } catch (error) {
        console.error('Error fetching my blogs:', error);
        res.status(500).json({
            success: false,
            message: 'Server error',
            error: error.message
        });
    }
};

// Get blog categories with counts
exports.getCategories = async (req, res) => {
    try {
        const categories = await Blog.aggregate([
            { $match: { status: 'published' } },
            { $group: { _id: '$category', count: { $sum: 1 } } },
            { $sort: { count: -1 } }
        ]);

        res.json({
            success: true,
            categories: categories.map(cat => ({
                name: cat._id,
                count: cat.count
            }))
        });
    } catch (error) {
        console.error('Error fetching categories:', error);
        res.status(500).json({
            success: false,
            message: 'Server error',
            error: error.message
        });
    }
};