require('dotenv').config();
const express = require('express');
const cors = require('cors');
const connectDB = require('./src/config/db');

const app = express();

connectDB();

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// API Routes
app.use('/api/auth', require('./src/routes/auth'));
app.use('/api/courses', require('./src/routes/courses'));
app.use('/api/payments', require('./src/routes/payments'));
app.use('/api/enrollments', require('./src/routes/enrollments'));
app.use('/api/reviews', require('./src/routes/reviews'));
app.use('/api/dashboard', require('./src/routes/dashboard'));
app.use('/api/users', require('./src/routes/users'));
app.use('/api/notifications', require('./src/routes/notifications'));
app.use('/api/otp', require('./src/routes/otp'));
app.use('/api/contact', require('./src/routes/contact'));
app.use('/api/blogs', require('./src/routes/blogs'));
app.use('/api/live-sessions', require('./src/routes/liveSession'));

app.get('/', (req, res) => {
    res.json({
        message: 'Cleaning School Kenya LMS API',
        version: '1.0.0',
        status: 'running',
        features: [
            'Authentication & Authorization',
            'Course Management',
            'Payment Processing',
            'Enrollments & Progress Tracking',
            'Reviews & Ratings',
            'Dashboard Analytics',
            'User Management',
            'Notifications',
            'OTP Verification',
            'Contact Forms',
            'Blog Management',
            'Live Video Sessions' // NEW
        ]
    });
});

app.get('/api/health', (req, res) => {
    res.json({ status: 'OK', timestamp: new Date() });
});

const PORT = process.env.PORT || 3001;

app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
    console.log(`API available at http://localhost:${PORT}/api`);
    console.log(`✅ Live Sessions API: http://localhost:${PORT}/api/live-sessions`);
});