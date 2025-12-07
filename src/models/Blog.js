const mongoose = require('mongoose');

const commentSchema = new mongoose.Schema({
    author: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    content: {
        type: String,
        required: true,
        trim: true
    },
    createdAt: {
        type: Date,
        default: Date.now
    }
});

const blogSchema = new mongoose.Schema({
    title: {
        type: String,
        required: true,
        trim: true,
        maxlength: 200
    },
    slug: {
        type: String,
        unique: true,
        lowercase: true,
        trim: true
    },
    excerpt: {
        type: String,
        required: true,
        trim: true,
        maxlength: 300
    },
    content: {
        type: String,
        required: true
    },
    coverImage: {
        type: String,
        default: null
    },
    author: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    category: {
        type: String,
        required: true,
        enum: [
            'cleaning-tips',
            'industry-news',
            'training',
            'equipment',
            'business',
            'health-safety',
            'sustainability',
            'case-studies',
            'general'
        ],
        default: 'general'
    },
    tags: [{
        type: String,
        trim: true
    }],
    status: {
        type: String,
        enum: ['draft', 'published', 'archived'],
        default: 'draft'
    },
    featured: {
        type: Boolean,
        default: false
    },
    views: {
        type: Number,
        default: 0
    },
    likes: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
    }],
    comments: [commentSchema],
    publishedAt: {
        type: Date
    },
    readTime: {
        type: Number, // in minutes
        default: 5
    },
    seo: {
        metaTitle: {
            type: String,
            maxlength: 60
        },
        metaDescription: {
            type: String,
            maxlength: 160
        },
        keywords: [{
            type: String
        }]
    }
}, {
    timestamps: true
});

// Indexes for better query performance
blogSchema.index({ slug: 1 });
blogSchema.index({ author: 1 });
blogSchema.index({ category: 1 });
blogSchema.index({ status: 1 });
blogSchema.index({ publishedAt: -1 });
blogSchema.index({ featured: 1, status: 1 });
blogSchema.index({ tags: 1 });

// Generate slug from title before saving
blogSchema.pre('save', async function () {
    try {
        // Generate slug from title
        if (this.isModified('title') && !this.slug) {
            const baseSlug = this.title
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, '-')
                .replace(/(^-|-$)/g, '');

            // Add timestamp to ensure uniqueness
            this.slug = `${baseSlug}-${Date.now()}`;
        }

        // Calculate read time based on content (average 200 words per minute)
        if (this.isModified('content')) {
            const wordCount = this.content.split(/\s+/).length;
            this.readTime = Math.ceil(wordCount / 200) || 1; // Minimum 1 minute
        }

        // Set publishedAt when status changes to published
        if (this.isModified('status') && this.status === 'published' && !this.publishedAt) {
            this.publishedAt = new Date();
        }
    } catch (error) {
        console.error('Error in blog pre-save middleware:', error);
        throw error;
    }
});

// Virtual for like count (FIXED - with null/undefined check)
blogSchema.virtual('likeCount').get(function () {
    return Array.isArray(this.likes) ? this.likes.length : 0;
});

// Virtual for comment count (FIXED - with null/undefined check)
blogSchema.virtual('commentCount').get(function () {
    return Array.isArray(this.comments) ? this.comments.length : 0;
});

// Ensure virtuals are included in JSON
blogSchema.set('toJSON', { virtuals: true });
blogSchema.set('toObject', { virtuals: true });

// Instance method to increment views
blogSchema.methods.incrementViews = async function () {
    try {
        this.views = (this.views || 0) + 1;
        return await this.save();
    } catch (error) {
        console.error('Error incrementing views:', error);
        throw error;
    }
};

// Instance method to toggle like
blogSchema.methods.toggleLike = async function (userId) {
    try {
        // Ensure likes array exists
        if (!Array.isArray(this.likes)) {
            this.likes = [];
        }

        const userIdString = userId.toString();
        const index = this.likes.findIndex(id => id.toString() === userIdString);

        if (index > -1) {
            // Unlike - remove the user ID
            this.likes.splice(index, 1);
        } else {
            // Like - add the user ID
            this.likes.push(userId);
        }

        return await this.save();
    } catch (error) {
        console.error('Error toggling like:', error);
        throw error;
    }
};

// Instance method to add comment
blogSchema.methods.addComment = async function (userId, content) {
    try {
        // Ensure comments array exists
        if (!Array.isArray(this.comments)) {
            this.comments = [];
        }

        this.comments.push({
            author: userId,
            content: content,
            createdAt: new Date()
        });

        return await this.save();
    } catch (error) {
        console.error('Error adding comment:', error);
        throw error;
    }
};

// Instance method to delete comment
blogSchema.methods.deleteComment = async function (commentId) {
    try {
        // Ensure comments array exists
        if (!Array.isArray(this.comments)) {
            throw new Error('No comments found');
        }

        // Find the comment index
        const commentIndex = this.comments.findIndex(
            comment => comment._id.toString() === commentId.toString()
        );

        if (commentIndex === -1) {
            throw new Error('Comment not found');
        }

        // Remove the comment
        this.comments.splice(commentIndex, 1);

        return await this.save();
    } catch (error) {
        console.error('Error deleting comment:', error);
        throw error;
    }
};

// Static method to get popular blogs
blogSchema.statics.getPopularBlogs = async function (limit = 10) {
    try {
        return await this.find({ status: 'published' })
            .sort({ views: -1 })
            .limit(limit)
            .populate('author', 'name email')
            .select('-comments')
            .lean();
    } catch (error) {
        console.error('Error getting popular blogs:', error);
        throw error;
    }
};

// Static method to get trending blogs (based on recent likes and views)
blogSchema.statics.getTrendingBlogs = async function (days = 7, limit = 10) {
    try {
        const dateThreshold = new Date();
        dateThreshold.setDate(dateThreshold.getDate() - days);

        return await this.find({
            status: 'published',
            publishedAt: { $gte: dateThreshold }
        })
            .sort({ views: -1 })
            .limit(limit)
            .populate('author', 'name email')
            .select('-comments')
            .lean();
    } catch (error) {
        console.error('Error getting trending blogs:', error);
        throw error;
    }
};

// Static method to get categories with counts
blogSchema.statics.getCategoriesWithCounts = async function () {
    try {
        const categories = [
            'general',
            'cleaning-tips',
            'industry-news',
            'training',
            'equipment',
            'business',
            'health-safety',
            'sustainability',
            'case-studies'
        ];

        const counts = await this.aggregate([
            { $match: { status: 'published' } },
            { $group: { _id: '$category', count: { $sum: 1 } } }
        ]);

        const countMap = {};
        counts.forEach(item => {
            countMap[item._id] = item.count;
        });

        return categories.map(category => ({
            name: category,
            count: countMap[category] || 0
        }));
    } catch (error) {
        console.error('Error getting categories with counts:', error);
        throw error;
    }
};

module.exports = mongoose.model('Blog', blogSchema);