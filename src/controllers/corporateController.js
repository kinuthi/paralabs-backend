const User = require('../models/User');
const CorporatePurchase = require('../models/Corporatepurchase');
const Enrollment = require('../models/Enrollment');
const Course = require('../models/Course');
const { sendNotification } = require('../utils/notificationHelper');


exports.createCorporateAccount = async (req, res) => {
    try {
        const {
            name,
            email,
            phone,
            password,
            companyName,
            companyEmail,
            companyPhone,
            companyAddress,
            taxId,
            registrationNumber,
            industry,
            website,
            billingEmail
        } = req.body;

        // Check if email already exists
        const existingUser = await User.findOne({ email: email.toLowerCase() });
        if (existingUser) {
            return res.status(400).json({
                success: false,
                message: 'Email already registered'
            });
        }

        const corporateUser = new User({
            name,
            email: email.toLowerCase(),
            phone,
            password,
            role: 'corporate',
            isCorporate: true,
            corporateDetails: {
                companyName,
                companyEmail,
                companyPhone,
                companyAddress,
                taxId,
                registrationNumber,
                industry,
                website,
                billingEmail: billingEmail || email
            }
        });

        await corporateUser.save();

        return res.status(201).json({
            success: true,
            message: 'Corporate account created successfully',
            corporateAccount: {
                id: corporateUser._id,
                name: corporateUser.name,
                email: corporateUser.email,
                companyName: corporateUser.corporateDetails.companyName,
                role: corporateUser.role
            }
        });
    } catch (error) {
        console.error('Create corporate account error:', error);
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

// Get Corporate Account Details
exports.getCorporateAccount = async (req, res) => {
    try {
        const user = await User.findById(req.user.id);

        if (!user || !user.isCorporate) {
            return res.status(403).json({
                success: false,
                message: 'Not a corporate account'
            });
        }

        return res.json({
            success: true,
            corporateAccount: {
                id: user._id,
                name: user.name,
                email: user.email,
                phone: user.phone,
                corporateDetails: user.corporateDetails,
                createdAt: user.createdAt
            }
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

// Update Corporate Account
exports.updateCorporateAccount = async (req, res) => {
    try {
        const user = await User.findById(req.user.id);

        if (!user || !user.isCorporate) {
            return res.status(403).json({
                success: false,
                message: 'Not a corporate account'
            });
        }

        const allowedUpdates = ['name', 'phone', 'corporateDetails'];
        const updates = {};

        Object.keys(req.body).forEach(key => {
            if (allowedUpdates.includes(key)) {
                updates[key] = req.body[key];
            }
        });

        Object.assign(user, updates);
        await user.save();

        return res.json({
            success: true,
            message: 'Corporate account updated successfully',
            corporateAccount: user
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

// ============================================================================
// TEAM MEMBER MANAGEMENT
// ============================================================================

// Add Single Team Member
exports.addTeamMember = async (req, res) => {
    try {
        const corporateAccount = await User.findById(req.user.id);

        if (!corporateAccount || !corporateAccount.isCorporate) {
            return res.status(403).json({
                success: false,
                message: 'Only corporate accounts can add team members'
            });
        }

        const { name, email, phone, password, employeeId, department, position } = req.body;

        // Check if email already exists
        const existingUser = await User.findOne({ email: email.toLowerCase() });
        if (existingUser) {
            return res.status(400).json({
                success: false,
                message: 'Email already registered'
            });
        }

        const employee = new User({
            name,
            email: email.toLowerCase(),
            phone,
            password: password || 'Welcome@123', // Default password
            role: 'student',
            corporateAccount: req.user.id,
            addedBy: req.user.id,
            employeeId,
            department,
            position,
            emailVerified: false
        });

        await employee.save();

        // Send welcome notification
        try {
            await sendNotification(employee._id, 'team_member_added', {
                companyName: corporateAccount.corporateDetails.companyName,
                temporaryPassword: password || 'Welcome@123'
            });
        } catch (notifError) {
            console.error('Error sending notification:', notifError);
        }

        return res.status(201).json({
            success: true,
            message: 'Team member added successfully',
            employee: {
                id: employee._id,
                name: employee.name,
                email: employee.email,
                employeeId: employee.employeeId,
                department: employee.department,
                position: employee.position
            }
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

// Bulk Add Team Members
exports.bulkAddTeamMembers = async (req, res) => {
    try {
        const corporateAccount = await User.findById(req.user.id);

        if (!corporateAccount || !corporateAccount.isCorporate) {
            return res.status(403).json({
                success: false,
                message: 'Only corporate accounts can add team members'
            });
        }

        const { employees } = req.body;

        if (!Array.isArray(employees) || employees.length === 0) {
            return res.status(400).json({
                success: false,
                message: 'Employees array is required'
            });
        }

        const results = {
            success: [],
            failed: []
        };

        for (const emp of employees) {
            try {
                // Check if email already exists
                const existingUser = await User.findOne({ email: emp.email.toLowerCase() });
                if (existingUser) {
                    results.failed.push({
                        email: emp.email,
                        reason: 'Email already registered'
                    });
                    continue;
                }

                const employee = new User({
                    name: emp.name,
                    email: emp.email.toLowerCase(),
                    phone: emp.phone,
                    password: emp.password || 'Welcome@123',
                    role: 'student',
                    corporateAccount: req.user.id,
                    addedBy: req.user.id,
                    employeeId: emp.employeeId,
                    department: emp.department,
                    position: emp.position,
                    emailVerified: false
                });

                await employee.save();
                results.success.push({
                    id: employee._id,
                    email: employee.email,
                    name: employee.name
                });
            } catch (error) {
                results.failed.push({
                    email: emp.email,
                    reason: error.message
                });
            }
        }

        return res.status(201).json({
            success: true,
            message: `${results.success.length} team members added, ${results.failed.length} failed`,
            results
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

// Get Team Members
exports.getTeamMembers = async (req, res) => {
    try {
        const corporateAccount = await User.findById(req.user.id);

        if (!corporateAccount || !corporateAccount.isCorporate) {
            return res.status(403).json({
                success: false,
                message: 'Only corporate accounts can view team members'
            });
        }

        const { department, search, page = 1, limit = 20 } = req.query;

        const query = {
            corporateAccount: req.user.id,
            isActive: true
        };

        if (department) {
            query.department = department;
        }

        if (search) {
            query.$or = [
                { name: { $regex: search, $options: 'i' } },
                { email: { $regex: search, $options: 'i' } },
                { employeeId: { $regex: search, $options: 'i' } }
            ];
        }

        const skip = (parseInt(page) - 1) * parseInt(limit);

        const [teamMembers, total] = await Promise.all([
            User.find(query)
                .select('-password')
                .sort('name')
                .skip(skip)
                .limit(parseInt(limit)),
            User.countDocuments(query)
        ]);

        return res.json({
            success: true,
            teamMembers,
            totalPages: Math.ceil(total / limit),
            currentPage: parseInt(page),
            total
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

// Remove Team Member
exports.removeTeamMember = async (req, res) => {
    try {
        const corporateAccount = await User.findById(req.user.id);

        if (!corporateAccount || !corporateAccount.isCorporate) {
            return res.status(403).json({
                success: false,
                message: 'Only corporate accounts can remove team members'
            });
        }

        const employee = await User.findById(req.params.memberId);

        if (!employee || employee.corporateAccount?.toString() !== req.user.id) {
            return res.status(404).json({
                success: false,
                message: 'Team member not found'
            });
        }

        // Soft delete - deactivate instead of removing
        employee.isActive = false;
        await employee.save();

        return res.json({
            success: true,
            message: 'Team member removed successfully'
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

// ============================================================================
// CORPORATE PURCHASES MANAGEMENT
// ============================================================================

// Get Corporate Purchases
exports.getCorporatePurchases = async (req, res) => {
    try {
        const corporateAccount = await User.findById(req.user.id);

        if (!corporateAccount || !corporateAccount.isCorporate) {
            return res.status(403).json({
                success: false,
                message: 'Only corporate accounts can view purchases'
            });
        }

        const { status, page = 1, limit = 20 } = req.query;

        const query = { corporateAccount: req.user.id };
        if (status) query.status = status;

        const skip = (parseInt(page) - 1) * parseInt(limit);

        const [purchases, total] = await Promise.all([
            CorporatePurchase.find(query)
                .populate('course', 'title price thumbnail category')
                .populate('purchasedBy', 'name email')
                .sort('-createdAt')
                .skip(skip)
                .limit(parseInt(limit)),
            CorporatePurchase.countDocuments(query)
        ]);

        return res.json({
            success: true,
            purchases,
            totalPages: Math.ceil(total / limit),
            currentPage: parseInt(page),
            total
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

// Get Corporate Purchase Details
exports.getCorporatePurchaseDetails = async (req, res) => {
    try {
        const purchase = await CorporatePurchase.findById(req.params.purchaseId)
            .populate('course', 'title price description thumbnail')
            .populate('corporateAccount', 'name email corporateDetails')
            .populate('assignedTo.user', 'name email department position')
            .populate('assignedTo.enrollment');

        if (!purchase) {
            return res.status(404).json({
                success: false,
                message: 'Purchase not found'
            });
        }

        if (purchase.corporateAccount._id.toString() !== req.user.id && req.user.role !== 'admin') {
            return res.status(403).json({
                success: false,
                message: 'Not authorized to view this purchase'
            });
        }

        return res.json({
            success: true,
            purchase
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

// Assign Course to Team Members
exports.assignCourseToTeamMembers = async (req, res) => {
    try {
        const { purchaseId } = req.params;
        const { studentIds } = req.body;

        if (!Array.isArray(studentIds) || studentIds.length === 0) {
            return res.status(400).json({
                success: false,
                message: 'Student IDs array is required'
            });
        }

        const purchase = await CorporatePurchase.findById(purchaseId)
            .populate('course');

        if (!purchase) {
            return res.status(404).json({
                success: false,
                message: 'Corporate purchase not found'
            });
        }

        if (purchase.corporateAccount.toString() !== req.user.id) {
            return res.status(403).json({
                success: false,
                message: 'Not authorized'
            });
        }

        if (purchase.status !== 'active') {
            return res.status(400).json({
                success: false,
                message: `Purchase is ${purchase.status}`
            });
        }

        if (studentIds.length > purchase.seatsAvailable) {
            return res.status(400).json({
                success: false,
                message: `Only ${purchase.seatsAvailable} seats available`
            });
        }

        const results = {
            success: [],
            failed: []
        };

        for (const studentId of studentIds) {
            try {
                // Verify student belongs to corporate account
                const student = await User.findById(studentId);

                if (!student || student.corporateAccount?.toString() !== req.user.id) {
                    results.failed.push({
                        studentId,
                        reason: 'Student not part of corporate account'
                    });
                    continue;
                }

                // Check if already enrolled
                const existingEnrollment = await Enrollment.findOne({
                    student: studentId,
                    course: purchase.course._id
                });

                if (existingEnrollment) {
                    results.failed.push({
                        studentId,
                        reason: 'Already enrolled'
                    });
                    continue;
                }

                // Create enrollment
                const enrollment = new Enrollment({
                    student: studentId,
                    course: purchase.course._id,
                    isCorporatePurchase: true,
                    corporateAccount: req.user.id,
                    corporateBatchId: purchase.batchId,
                    assignedBy: req.user.id,
                    assignedAt: new Date(),
                    payment: purchase.payment,
                    amountPaid: purchase.pricePerSeat,
                    originalPrice: purchase.course.price,
                    discountApplied: purchase.discountApplied,
                    discountType: 'corporate',
                    finalPrice: purchase.pricePerSeat,
                    enrollmentSource: 'corporate',
                    status: 'active'
                });

                await enrollment.save();

                // Assign seat in corporate purchase
                await purchase.assignSeat(studentId, enrollment._id, req.user.id);

                // Send notification to student
                try {
                    await sendNotification(studentId, 'course_assigned', {
                        courseTitle: purchase.course.title,
                        courseId: purchase.course._id,
                        companyName: purchase.corporateAccount.corporateDetails?.companyName
                    });
                } catch (notifError) {
                    console.error('Error sending notification:', notifError);
                }

                results.success.push({
                    studentId,
                    enrollmentId: enrollment._id
                });
            } catch (error) {
                results.failed.push({
                    studentId,
                    reason: error.message
                });
            }
        }

        return res.json({
            success: true,
            message: `${results.success.length} assignments successful, ${results.failed.length} failed`,
            results,
            seatsRemaining: purchase.seatsAvailable
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

// Unassign Course from Team Member
exports.unassignCourseFromTeamMember = async (req, res) => {
    try {
        const { purchaseId, studentId } = req.params;

        const purchase = await CorporatePurchase.findById(purchaseId);

        if (!purchase) {
            return res.status(404).json({
                success: false,
                message: 'Corporate purchase not found'
            });
        }

        if (purchase.corporateAccount.toString() !== req.user.id) {
            return res.status(403).json({
                success: false,
                message: 'Not authorized'
            });
        }

        // Remove enrollment
        await Enrollment.findOneAndDelete({
            student: studentId,
            corporateBatchId: purchase.batchId
        });

        // Unassign seat
        await purchase.unassignSeat(studentId);

        return res.json({
            success: true,
            message: 'Course unassigned successfully',
            seatsAvailable: purchase.seatsAvailable
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

// ============================================================================
// CORPORATE DASHBOARD & ANALYTICS
// ============================================================================

// Get Corporate Dashboard
exports.getCorporateDashboard = async (req, res) => {
    try {
        const corporateAccount = await User.findById(req.user.id);

        if (!corporateAccount || !corporateAccount.isCorporate) {
            return res.status(403).json({
                success: false,
                message: 'Only corporate accounts can access dashboard'
            });
        }

        // Get team members count
        const teamMembersCount = await User.countTeamMembers(req.user.id);

        // Get corporate statistics
        const stats = await CorporatePurchase.getCorporateStatistics(req.user.id);

        // Get all enrollments
        const enrollments = await Enrollment.find({
            corporateAccount: req.user.id
        }).populate('course', 'title');

        // Calculate metrics
        const completedCourses = enrollments.filter(e => e.status === 'completed').length;
        const activeCourses = enrollments.filter(e => e.status === 'active').length;
        const averageProgress = enrollments.length > 0
            ? enrollments.reduce((acc, e) => acc + e.progress, 0) / enrollments.length
            : 0;

        return res.json({
            success: true,
            dashboard: {
                company: corporateAccount.corporateDetails.companyName,
                teamMembers: teamMembersCount,
                totalPurchases: stats.totalPurchases,
                totalEnrollments: enrollments.length,
                completedCourses,
                activeCourses,
                averageProgress: averageProgress.toFixed(2),
                purchaseBreakdown: stats.breakdown
            }
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

// Get Team Learning Progress
exports.getTeamLearningProgress = async (req, res) => {
    try {
        const { courseId } = req.query;

        const query = {
            corporateAccount: req.user.id
        };

        if (courseId) {
            query.course = courseId;
        }

        const enrollments = await Enrollment.find(query)
            .populate('student', 'name email department position')
            .populate('course', 'title')
            .sort('-progress');

        return res.json({
            success: true,
            enrollments
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};