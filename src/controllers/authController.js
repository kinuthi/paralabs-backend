const User = require('../models/User');
const jwt = require('jsonwebtoken');

// Login with device management and corporate support
exports.login = async (req, res) => {
    try {
        const { email, password, deviceId, deviceName, deviceType } = req.body;

        // Validate input
        if (!email || !password) {
            return res.status(400).json({ message: 'Please provide email and password' });
        }

        // Find user
        const user = await User.findOne({ email: email.toLowerCase() });
        if (!user) {
            return res.status(401).json({ message: 'Invalid credentials' });
        }

        // Check if user is active
        if (!user.isActive) {
            return res.status(403).json({ message: 'Account has been suspended. Please contact support.' });
        }

        // Verify password
        const isMatch = await user.comparePassword(password);
        if (!isMatch) {
            return res.status(401).json({ message: 'Invalid credentials' });
        }

        // For students (not corporate), handle device registration
        if (user.role === 'student' && !user.isCorporate && !user.corporateAccount) {
            if (!deviceId) {
                return res.status(400).json({
                    message: 'Device identification required',
                    requiresDeviceId: true
                });
            }

            try {
                await user.addDevice({
                    deviceId,
                    deviceName: deviceName || 'Unknown Device',
                    deviceType: deviceType || 'unknown',
                    ipAddress: req.ip,
                    userAgent: req.headers['user-agent']
                });
            } catch (error) {
                if (error.message.includes('Maximum')) {
                    return res.status(403).json({
                        success: false,
                        message: error.message,
                        code: 'DEVICE_LIMIT_REACHED',
                        devices: user.devices.map(d => ({
                            deviceId: d.deviceId,
                            deviceName: d.deviceName,
                            deviceType: d.deviceType,
                            lastActive: d.lastActive
                        }))
                    });
                }
                throw error;
            }
        }

        // Generate JWT token
        const token = jwt.sign(
            {
                id: user._id,
                userId: user._id,
                email: user.email,
                role: user.role,
                deviceId: deviceId,
                isCorporate: user.isCorporate || false,
                corporateAccount: user.corporateAccount || null
            },
            process.env.JWT_SECRET,
            { expiresIn: '7d' }
        );

        const responseData = {
            success: true,
            token,
            user: {
                id: user._id,
                name: user.name,
                email: user.email,
                role: user.role,
                phone: user.phone,
                emailVerified: user.emailVerified,
                phoneVerified: user.phoneVerified,
                devices: user.role === 'student' && !user.corporateAccount ? user.devices : undefined,
                isCorporate: user.isCorporate || false
            }
        };

        // Add corporate details if corporate account
        if (user.isCorporate && user.corporateDetails) {
            responseData.user.corporateDetails = {
                companyName: user.corporateDetails.companyName,
                companyEmail: user.corporateDetails.companyEmail
            };
        }

        // Add corporate account info if employee
        if (user.corporateAccount) {
            responseData.user.corporateEmployee = true;
            responseData.user.department = user.department;
            responseData.user.position = user.position;
            responseData.user.employeeId = user.employeeId;
        }

        res.json(responseData);
    } catch (error) {
        console.error('Login error:', error);
        res.status(500).json({
            success: false,
            message: 'Server error during login',
            error: error.message
        });
    }
};

// Get user devices
exports.getDevices = async (req, res) => {
    try {
        const user = await User.findById(req.user.userId);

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
};

// Remove device
exports.removeDevice = async (req, res) => {
    try {
        const { deviceId } = req.params;
        const user = await User.findById(req.user.userId);

        if (!user) {
            return res.status(404).json({
                success: false,
                message: 'User not found'
            });
        }

        // Don't allow removing current device
        if (deviceId === req.user.deviceId) {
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
            message: 'Server error'
        });
    }
};

// Logout (remove current device)
exports.logout = async (req, res) => {
    try {
        const user = await User.findById(req.user.userId);

        if (!user) {
            return res.status(404).json({
                success: false,
                message: 'User not found'
            });
        }

        // Remove current device if student and not corporate
        if (user.role === 'student' && !user.corporateAccount && req.user.deviceId) {
            await user.removeDevice(req.user.deviceId);
        }

        res.json({
            success: true,
            message: 'Logged out successfully'
        });
    } catch (error) {
        console.error('Logout error:', error);
        res.status(500).json({
            success: false,
            message: 'Server error'
        });
    }
};