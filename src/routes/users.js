const express = require('express');
const router = express.Router();
const User = require('../models/User');
const auth = require('../middleware/auth');

// Middleware to check if user is admin
const isAdmin = (req, res, next) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ message: 'Access denied. Admin only.' });
  }
  next();
};

// Get all users (Admin only)
router.get('/', auth, isAdmin, async (req, res) => {
  try {
    const { role, search, status } = req.query;
    const filter = {};

    if (role) {
      filter.role = role;
    }

    if (status) {
      filter.isActive = status === 'active';
    }

    if (search) {
      filter.$or = [
        { name: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } },
      ];
    }

    const users = await User.find(filter)
      .select('-password')
      .sort({ createdAt: -1 });

    res.json({ users });
  } catch (error) {
    console.error('Error fetching users:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Create user (Admin only)
router.post('/', auth, isAdmin, async (req, res) => {
  try {
    const { name, email, phone, password, role } = req.body;

    // Validate required fields
    if (!name || !email || !password) {
      return res.status(400).json({ message: 'Name, email, and password are required' });
    }

    // Check if user already exists
    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json({ message: 'User with this email already exists' });
    }

    // Create user
    const user = await User.create({
      name,
      email,
      phone,
      password,
      role: role || 'student',
      emailVerified: true, // Admin-created users are auto-verified
      isActive: true,
    });

    const userWithoutPassword = await User.findById(user._id).select('-password');

    res.status(201).json({
      message: 'User created successfully',
      user: userWithoutPassword,
    });
  } catch (error) {
    console.error('Error creating user:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Get single user (Admin or own profile)
router.get('/:id', auth, async (req, res) => {
  try {
    // Allow users to view their own profile, admin can view any
    if (req.user.role !== 'admin' && req.user.userId !== req.params.id) {
      return res.status(403).json({ message: 'Not authorized' });
    }

    const user = await User.findById(req.params.id).select('-password');

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    res.json({ user });
  } catch (error) {
    console.error('Error fetching user:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Update user (Admin or own profile)
router.put('/:id', auth, async (req, res) => {
  try {
    // Allow users to update their own profile, admin can update any
    if (req.user.role !== 'admin' && req.user.userId !== req.params.id) {
      return res.status(403).json({ message: 'Not authorized' });
    }

    const user = await User.findById(req.params.id);

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const { name, email, phone, password } = req.body;

    if (name) user.name = name;
    if (email) user.email = email;
    if (phone) user.phone = phone;
    if (password) user.password = password; // Will be hashed by pre-save hook

    // Only admin can update role and isActive
    if (req.user.role === 'admin') {
      if (req.body.role) user.role = req.body.role;
      if (req.body.isActive !== undefined) user.isActive = req.body.isActive;
    }

    await user.save();

    const updatedUser = await User.findById(req.params.id).select('-password');

    res.json({ message: 'User updated successfully', user: updatedUser });
  } catch (error) {
    console.error('Error updating user:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Delete user (Admin only)
router.delete('/:id', auth, isAdmin, async (req, res) => {
  try {
    const user = await User.findById(req.params.id);

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Prevent admin from deleting themselves
    if (req.user.userId === req.params.id) {
      return res.status(400).json({ message: 'Cannot delete your own account' });
    }

    await User.findByIdAndDelete(req.params.id);

    res.json({ message: 'User deleted successfully' });
  } catch (error) {
    console.error('Error deleting user:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Suspend/Unsuspend user (Admin only)
router.put('/:id/suspend', auth, isAdmin, async (req, res) => {
  try {
    const user = await User.findById(req.params.id);

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Prevent admin from suspending themselves
    if (req.user.userId === req.params.id) {
      return res.status(400).json({ message: 'Cannot suspend your own account' });
    }

    user.isActive = !user.isActive;
    await user.save();

    const updatedUser = await User.findById(req.params.id).select('-password');

    res.json({
      message: `User ${user.isActive ? 'activated' : 'suspended'} successfully`,
      user: updatedUser,
    });
  } catch (error) {
    console.error('Error suspending user:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Toggle user active status (Admin only) - Alias for suspend
router.put('/:id/toggle-active', auth, isAdmin, async (req, res) => {
  try {
    const user = await User.findById(req.params.id);

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Prevent admin from deactivating themselves
    if (req.user.userId === req.params.id) {
      return res.status(400).json({ message: 'Cannot deactivate your own account' });
    }

    user.isActive = !user.isActive;
    await user.save();

    const updatedUser = await User.findById(req.params.id).select('-password');

    res.json({
      message: `User ${user.isActive ? 'activated' : 'deactivated'} successfully`,
      user: updatedUser,
    });
  } catch (error) {
    console.error('Error toggling user active status:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// ============================================
// DEVICE MANAGEMENT ROUTES
// ============================================

// Get user devices (User or Admin)
router.get('/:id/devices', auth, async (req, res) => {
  try {
    // Allow users to view their own devices, admin can view any
    if (req.user.role !== 'admin' && req.user.userId !== req.params.id) {
      return res.status(403).json({ message: 'Not authorized' });
    }

    const user = await User.findById(req.params.id);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    res.json({
      success: true,
      devices: user.devices.map(d => ({
        deviceId: d.deviceId,
        deviceName: d.deviceName,
        deviceType: d.deviceType,
        lastActive: d.lastActive,
        isCurrent: d.deviceId === req.user.deviceId
      })),
      maxDevices: user.maxDevices,
      currentDeviceId: req.user.deviceId
    });
  } catch (error) {
    console.error('Get devices error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error'
    });
  }
});

// Remove device (User or Admin)
router.delete('/:id/devices/:deviceId', auth, async (req, res) => {
  try {
    const { id, deviceId } = req.params;

    // Allow users to manage their own devices, admin can manage any
    if (req.user.role !== 'admin' && req.user.userId !== id) {
      return res.status(403).json({
        success: false,
        message: 'Not authorized'
      });
    }

    const user = await User.findById(id);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    // Don't allow removing current device (unless admin removing someone else's device)
    if (deviceId === req.user.deviceId && req.user.userId === id) {
      return res.status(400).json({
        success: false,
        message: 'Cannot remove current device. Please logout instead.'
      });
    }

    // Check if device exists
    const deviceExists = user.devices.some(d => d.deviceId === deviceId);
    if (!deviceExists) {
      return res.status(404).json({
        success: false,
        message: 'Device not found'
      });
    }

    await user.removeDevice(deviceId);

    res.json({
      success: true,
      message: 'Device removed successfully',
      devices: user.devices.map(d => ({
        deviceId: d.deviceId,
        deviceName: d.deviceName,
        deviceType: d.deviceType,
        lastActive: d.lastActive,
        isCurrent: d.deviceId === req.user.deviceId
      }))
    });
  } catch (error) {
    console.error('Remove device error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
      error: error.message
    });
  }
});

// ============================================
// STATISTICS ROUTES
// ============================================

// Get user statistics (Admin only)
router.get('/stats/overview', auth, isAdmin, async (req, res) => {
  try {
    const totalUsers = await User.countDocuments();
    const students = await User.countDocuments({ role: 'student' });
    const tutors = await User.countDocuments({ role: 'tutor' });
    const admins = await User.countDocuments({ role: 'admin' });
    const activeUsers = await User.countDocuments({ isActive: true });
    const inactiveUsers = await User.countDocuments({ isActive: false });

    // Get users created in last 30 days
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const newUsers = await User.countDocuments({
      createdAt: { $gte: thirtyDaysAgo },
    });

    res.json({
      totalUsers,
      students,
      tutors,
      admins,
      activeUsers,
      inactiveUsers,
      newUsers,
    });
  } catch (error) {
    console.error('Error fetching user stats:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

module.exports = router;