const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const corporateController = require('../controllers/corporateController');

// Middleware to check if user is corporate
const isCorporate = (req, res, next) => {
    if (req.user.role !== 'corporate' && !req.user.isCorporate) {
        return res.status(403).json({
            success: false,
            message: 'Corporate account access required'
        });
    }
    next();
};

// ============================================================================
// CORPORATE ACCOUNT MANAGEMENT
// ============================================================================

// Create corporate account (public registration)
router.post('/accounts', corporateController.createCorporateAccount);

// Get corporate account details
router.get('/account', auth, isCorporate, corporateController.getCorporateAccount);

// Update corporate account
router.put('/account', auth, isCorporate, corporateController.updateCorporateAccount);

// ============================================================================
// TEAM MEMBER MANAGEMENT
// ============================================================================

// Add single team member
router.post('/team-members', auth, isCorporate, corporateController.addTeamMember);

// Bulk add team members
router.post('/team-members/bulk', auth, isCorporate, corporateController.bulkAddTeamMembers);

// Get team members
router.get('/team-members', auth, isCorporate, corporateController.getTeamMembers);

// Remove team member
router.delete('/team-members/:memberId', auth, isCorporate, corporateController.removeTeamMember);

// ============================================================================
// CORPORATE PURCHASES
// ============================================================================

// Get all corporate purchases
router.get('/purchases', auth, isCorporate, corporateController.getCorporatePurchases);

// Get specific purchase details
router.get('/purchases/:purchaseId', auth, corporateController.getCorporatePurchaseDetails);

// Assign course to team members
router.post('/purchases/:purchaseId/assign', auth, isCorporate, corporateController.assignCourseToTeamMembers);

// Unassign course from team member
router.delete('/purchases/:purchaseId/unassign/:studentId', auth, isCorporate, corporateController.unassignCourseFromTeamMember);

// ============================================================================
// CORPORATE DASHBOARD & ANALYTICS
// ============================================================================

// Get corporate dashboard
router.get('/dashboard', auth, isCorporate, corporateController.getCorporateDashboard);

// Get team learning progress
router.get('/team-progress', auth, isCorporate, corporateController.getTeamLearningProgress);

module.exports = router;