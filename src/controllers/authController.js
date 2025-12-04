const User = require('../models/User');
const jwt = require('jsonwebtoken');

const generateToken = (id) => {
    return jwt.sign({ id }, process.env.JWT_SECRET || 'your-secret-key', {
        expiresIn: process.env.JWT_EXPIRE || '30d'
    });
};

exports.register = async (req, res) => {
    try {
        const { name, email, phone, password, role } = req.body;

        console.log('Registration attempt:', { name, email, phone, role });

        const userExists = await User.findOne({ $or: [{ email }, { phone }] });
        if (userExists) {
            return res.status(400).json({ message: 'User already exists' });
        }

        const user = await User.create({
            name,
            email,
            phone,
            password,
            role: role || 'student'
        });

        const token = generateToken(user._id);

        console.log('User registered successfully:', user.email);

        res.status(201).json({
            success: true,
            token,
            user: {
                id: user._id,
                name: user.name,
                email: user.email,
                phone: user.phone,
                role: user.role
            }
        });
    } catch (error) {
        console.error('Register error:', error);
        res.status(500).json({ message: error.message });
    }
};

exports.login = async (req, res) => {
    try {
        const { email, password } = req.body;

        console.log('Login attempt for email:', email);

        if (!email || !password) {
            return res.status(400).json({ message: 'Please provide email and password' });
        }

        // Select password field explicitly since it's excluded by default
        const user = await User.findOne({ email }).select('+password');

        if (!user) {
            console.log('User not found:', email);
            return res.status(401).json({ message: 'Invalid credentials' });
        }

        console.log('User found, checking account lock status');

        // Check if account is locked
        if (user.accountLocked && user.lockUntil && user.lockUntil > Date.now()) {
            console.log('Account is locked');
            return res.status(403).json({
                message: 'Account locked due to too many failed login attempts'
            });
        }

        console.log('Verifying password');

        // Check password
        const isPasswordMatch = await user.matchPassword(password);

        if (!isPasswordMatch) {
            console.log('Password mismatch for user:', email);
            
            user.failedLoginAttempts = (user.failedLoginAttempts || 0) + 1;

            if (user.failedLoginAttempts >= 5) {
                user.accountLocked = true;
                user.lockUntil = Date.now() + 3600000; // 1 hour
                console.log('Account locked due to failed attempts');
            }

            await user.save();
            return res.status(401).json({ message: 'Invalid credentials' });
        }

        console.log('Password verified, resetting failed attempts');

        // Reset failed login attempts on successful login
        user.failedLoginAttempts = 0;
        user.accountLocked = false;
        user.lockUntil = undefined;
        await user.save();

        const token = generateToken(user._id);

        console.log('Login successful for user:', email);

        res.json({
            success: true,
            token,
            user: {
                id: user._id,
                name: user.name,
                email: user.email,
                phone: user.phone,
                role: user.role
            }
        });
    } catch (error) {
        console.error('Login error:', error);
        res.status(500).json({ message: error.message });
    }
};

exports.getMe = async (req, res) => {
    try {
        const user = await User.findById(req.user.id).select('-password');
        
        if (!user) {
            return res.status(404).json({ message: 'User not found' });
        }

        res.json({
            success: true,
            user: {
                id: user._id,
                name: user.name,
                email: user.email,
                phone: user.phone,
                role: user.role
            }
        });
    } catch (error) {
        console.error('Get me error:', error);
        res.status(500).json({ message: error.message });
    }
};

exports.updateProfile = async (req, res) => {
    try {
        const { name, phone, profilePicture } = req.body;

        const user = await User.findByIdAndUpdate(
            req.user.id,
            { name, phone, profilePicture },
            { new: true, runValidators: true }
        ).select('-password');

        res.json({
            success: true,
            user: {
                id: user._id,
                name: user.name,
                email: user.email,
                phone: user.phone,
                role: user.role,
                profilePicture: user.profilePicture
            }
        });
    } catch (error) {
        console.error('Update profile error:', error);
        res.status(500).json({ message: error.message });
    }
};
