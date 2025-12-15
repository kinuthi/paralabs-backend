const Course = require('../models/Course');

// ============================================================================
// DISCOUNT CODE MANAGEMENT
// ============================================================================

// Add Discount Code to Course
exports.addDiscountCode = async (req, res) => {
    try {
        const course = await Course.findById(req.params.courseId);

        if (!course) {
            return res.status(404).json({
                success: false,
                message: 'Course not found'
            });
        }

        // Check authorization
        if (course.tutor.toString() !== req.user.id && req.user.role !== 'admin') {
            return res.status(403).json({
                success: false,
                message: 'Not authorized to add discounts to this course'
            });
        }

        const {
            code,
            type,
            value,
            usageLimit,
            validFrom,
            validUntil,
            applicableFor,
            minPurchaseAmount,
            description
        } = req.body;

        // Validate required fields
        if (!code || !type || !value) {
            return res.status(400).json({
                success: false,
                message: 'Code, type, and value are required'
            });
        }

        // Check if code already exists for this course
        const existingDiscount = course.discounts.find(
            d => d.code === code.toUpperCase() && d.isActive
        );

        if (existingDiscount) {
            return res.status(400).json({
                success: false,
                message: 'Discount code already exists for this course'
            });
        }

        course.discounts.push({
            code: code.toUpperCase(),
            type,
            value,
            isActive: true,
            usageLimit: usageLimit || null,
            validFrom: validFrom || new Date(),
            validUntil: validUntil || null,
            applicableFor: applicableFor || 'all',
            minPurchaseAmount: minPurchaseAmount || 0,
            description,
            createdBy: req.user.id
        });

        await course.save();

        const addedDiscount = course.discounts[course.discounts.length - 1];

        return res.status(201).json({
            success: true,
            message: 'Discount code added successfully',
            discount: addedDiscount
        });
    } catch (error) {
        console.error('Add discount error:', error);
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

// Get All Discount Codes for a Course
exports.getCourseDiscounts = async (req, res) => {
    try {
        const course = await Course.findById(req.params.courseId);

        if (!course) {
            return res.status(404).json({
                success: false,
                message: 'Course not found'
            });
        }

        // Check authorization
        if (course.tutor.toString() !== req.user.id && req.user.role !== 'admin') {
            return res.status(403).json({
                success: false,
                message: 'Not authorized'
            });
        }

        return res.json({
            success: true,
            discounts: course.discounts
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

// Get Active Discount Codes for a Course (Public)
exports.getActiveDiscounts = async (req, res) => {
    try {
        const course = await Course.findById(req.params.courseId);

        if (!course) {
            return res.status(404).json({
                success: false,
                message: 'Course not found'
            });
        }

        const now = new Date();

        const activeDiscounts = course.discounts.filter(discount => {
            return discount.isActive &&
                (!discount.validUntil || discount.validUntil > now) &&
                discount.validFrom <= now &&
                (!discount.usageLimit || discount.usageCount < discount.usageLimit);
        });

        // Don't expose sensitive data to public
        const publicDiscounts = activeDiscounts.map(d => ({
            code: d.code,
            type: d.type,
            description: d.description,
            validUntil: d.validUntil,
            minPurchaseAmount: d.minPurchaseAmount
        }));

        return res.json({
            success: true,
            discounts: publicDiscounts,
            currentSale: course.saleActive ? {
                salePrice: course.salePrice,
                originalPrice: course.price,
                savings: course.price - course.salePrice,
                savingsPercentage: (((course.price - course.salePrice) / course.price) * 100).toFixed(2),
                endDate: course.saleEndDate
            } : null
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

// Validate Discount Code
exports.validateDiscountCode = async (req, res) => {
    try {
        const { code } = req.params;
        const course = await Course.findById(req.params.courseId);

        if (!course) {
            return res.status(404).json({
                success: false,
                message: 'Course not found'
            });
        }

        const validation = course.validateDiscountCode(code);

        if (!validation.valid) {
            return res.status(400).json({
                success: false,
                message: validation.message
            });
        }

        const discount = validation.discount;
        const basePrice = course.getEffectivePrice();

        let finalPrice;
        let discountAmount;

        if (discount.type === 'percentage') {
            discountAmount = (basePrice * discount.value) / 100;
            finalPrice = basePrice - discountAmount;
        } else {
            discountAmount = Math.min(discount.value, basePrice);
            finalPrice = Math.max(0, basePrice - discountAmount);
        }

        return res.json({
            success: true,
            valid: true,
            discount: {
                code: discount.code,
                type: discount.type,
                value: discount.value,
                description: discount.description
            },
            pricing: {
                originalPrice: course.price,
                basePrice,
                discountAmount,
                finalPrice,
                savings: discountAmount,
                savingsPercentage: ((discountAmount / basePrice) * 100).toFixed(2)
            }
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

// Update Discount Code
exports.updateDiscountCode = async (req, res) => {
    try {
        const course = await Course.findById(req.params.courseId);

        if (!course) {
            return res.status(404).json({
                success: false,
                message: 'Course not found'
            });
        }

        if (course.tutor.toString() !== req.user.id && req.user.role !== 'admin') {
            return res.status(403).json({
                success: false,
                message: 'Not authorized'
            });
        }

        const discount = course.discounts.id(req.params.discountId);

        if (!discount) {
            return res.status(404).json({
                success: false,
                message: 'Discount not found'
            });
        }

        // Update allowed fields
        const allowedUpdates = [
            'isActive',
            'usageLimit',
            'validUntil',
            'description',
            'minPurchaseAmount'
        ];

        Object.keys(req.body).forEach(key => {
            if (allowedUpdates.includes(key)) {
                discount[key] = req.body[key];
            }
        });

        await course.save();

        return res.json({
            success: true,
            message: 'Discount updated successfully',
            discount
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

// Delete Discount Code
exports.deleteDiscountCode = async (req, res) => {
    try {
        const course = await Course.findById(req.params.courseId);

        if (!course) {
            return res.status(404).json({
                success: false,
                message: 'Course not found'
            });
        }

        if (course.tutor.toString() !== req.user.id && req.user.role !== 'admin') {
            return res.status(403).json({
                success: false,
                message: 'Not authorized'
            });
        }

        course.discounts.pull(req.params.discountId);
        await course.save();

        return res.json({
            success: true,
            message: 'Discount deleted successfully'
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

// ============================================================================
// SALE MANAGEMENT
// ============================================================================

// Create/Update Course Sale
exports.createCourseSale = async (req, res) => {
    try {
        const course = await Course.findById(req.params.courseId);

        if (!course) {
            return res.status(404).json({
                success: false,
                message: 'Course not found'
            });
        }

        if (course.tutor.toString() !== req.user.id && req.user.role !== 'admin') {
            return res.status(403).json({
                success: false,
                message: 'Not authorized'
            });
        }

        const { salePrice, startDate, endDate } = req.body;

        if (!salePrice || !startDate || !endDate) {
            return res.status(400).json({
                success: false,
                message: 'Sale price, start date, and end date are required'
            });
        }

        if (salePrice >= course.price) {
            return res.status(400).json({
                success: false,
                message: 'Sale price must be less than regular price'
            });
        }

        course.salePrice = salePrice;
        course.saleStartDate = new Date(startDate);
        course.saleEndDate = new Date(endDate);

        await course.save();

        return res.json({
            success: true,
            message: 'Sale created successfully',
            sale: {
                originalPrice: course.price,
                salePrice: course.salePrice,
                savings: course.price - course.salePrice,
                savingsPercentage: (((course.price - course.salePrice) / course.price) * 100).toFixed(2),
                startDate: course.saleStartDate,
                endDate: course.saleEndDate,
                isActive: course.saleActive
            }
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

// End Course Sale
exports.endCourseSale = async (req, res) => {
    try {
        const course = await Course.findById(req.params.courseId);

        if (!course) {
            return res.status(404).json({
                success: false,
                message: 'Course not found'
            });
        }

        if (course.tutor.toString() !== req.user.id && req.user.role !== 'admin') {
            return res.status(403).json({
                success: false,
                message: 'Not authorized'
            });
        }

        course.salePrice = null;
        course.saleActive = false;
        course.saleStartDate = null;
        course.saleEndDate = null;

        await course.save();

        return res.json({
            success: true,
            message: 'Sale ended successfully'
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

// ============================================================================
// CORPORATE PRICING MANAGEMENT
// ============================================================================

// Setup Corporate Pricing
exports.setupCorporatePricing = async (req, res) => {
    try {
        const course = await Course.findById(req.params.courseId);

        if (!course) {
            return res.status(404).json({
                success: false,
                message: 'Course not found'
            });
        }

        if (course.tutor.toString() !== req.user.id && req.user.role !== 'admin') {
            return res.status(403).json({
                success: false,
                message: 'Not authorized'
            });
        }

        const { bulkDiscounts, customQuote } = req.body;

        if (!bulkDiscounts || !Array.isArray(bulkDiscounts)) {
            return res.status(400).json({
                success: false,
                message: 'Bulk discounts array is required'
            });
        }

        // Validate bulk discounts
        for (const discount of bulkDiscounts) {
            if (!discount.minSeats || !discount.discountPercentage) {
                return res.status(400).json({
                    success: false,
                    message: 'Each bulk discount must have minSeats and discountPercentage'
                });
            }
        }

        // Sort by minSeats ascending
        bulkDiscounts.sort((a, b) => a.minSeats - b.minSeats);

        course.corporatePricing = {
            enabled: true,
            bulkDiscounts,
            customQuote: customQuote || false
        };

        await course.save();

        return res.json({
            success: true,
            message: 'Corporate pricing configured successfully',
            corporatePricing: course.corporatePricing
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

// Get Corporate Pricing Quote
exports.getCorporatePricingQuote = async (req, res) => {
    try {
        const { numberOfSeats } = req.query;

        if (!numberOfSeats || numberOfSeats < 1) {
            return res.status(400).json({
                success: false,
                message: 'Valid number of seats is required'
            });
        }

        const course = await Course.findById(req.params.courseId);

        if (!course) {
            return res.status(404).json({
                success: false,
                message: 'Course not found'
            });
        }

        const totalAmount = course.getCorporatePrice(parseInt(numberOfSeats));
        const pricePerSeat = totalAmount / numberOfSeats;
        const regularTotal = course.getEffectivePrice() * numberOfSeats;
        const savings = regularTotal - totalAmount;
        const savingsPercentage = ((savings / regularTotal) * 100).toFixed(2);

        // Find applicable discount tier
        let applicableDiscount = null;
        if (course.corporatePricing.enabled) {
            applicableDiscount = course.corporatePricing.bulkDiscounts
                .filter(d => numberOfSeats >= d.minSeats)
                .sort((a, b) => b.discountPercentage - a.discountPercentage)[0];
        }

        return res.json({
            success: true,
            quote: {
                courseTitle: course.title,
                numberOfSeats: parseInt(numberOfSeats),
                pricePerSeat,
                regularPricePerSeat: course.getEffectivePrice(),
                totalAmount,
                regularTotal,
                savings,
                savingsPercentage: parseFloat(savingsPercentage),
                applicableDiscount: applicableDiscount ? {
                    minSeats: applicableDiscount.minSeats,
                    discountPercentage: applicableDiscount.discountPercentage
                } : null,
                requiresCustomQuote: course.corporatePricing.customQuote || false
            }
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

// Disable Corporate Pricing
exports.disableCorporatePricing = async (req, res) => {
    try {
        const course = await Course.findById(req.params.courseId);

        if (!course) {
            return res.status(404).json({
                success: false,
                message: 'Course not found'
            });
        }

        if (course.tutor.toString() !== req.user.id && req.user.role !== 'admin') {
            return res.status(403).json({
                success: false,
                message: 'Not authorized'
            });
        }

        course.corporatePricing.enabled = false;
        await course.save();

        return res.json({
            success: true,
            message: 'Corporate pricing disabled successfully'
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};