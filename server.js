require('dotenv').config();
const express = require('express');
const cors = require('cors');
const connectDB = require('./src/config/db');
const { WebSocketServer } = require('ws');
const { v4: uuidv4 } = require('uuid');
const http = require('http');

const app = express();
connectDB();

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// ============================================================================
// API ROUTES
// ============================================================================

// Core routes (existing)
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

// New corporate routes
app.use('/api/corporate', require('./src/routes/corporate'));

// ============================================================================
// ROOT & HEALTH ENDPOINTS
// ============================================================================

app.get('/', (req, res) => {
    res.json({
        message: 'Cleaning School Kenya LMS API',
        version: '2.0.0',
        status: 'running',
        features: [
            'Authentication & Authorization',
            'Course Management',
            'Payment Processing (M-Pesa & Card)',
            'Enrollments & Progress Tracking',
            'Reviews & Ratings',
            'Dashboard Analytics',
            'User Management',
            'Notifications',
            'OTP Verification',
            'Contact Forms',
            'Blog Management',
            'Live Video Sessions',
            '🆕 Corporate Accounts & Team Management',
            '🆕 Bulk Course Purchases',
            '🆕 Discount Codes & Coupons',
            '🆕 Corporate Pricing Tiers',
            '🆕 Limited-Time Sales'
        ],
        newFeatures: {
            corporate: {
                description: 'Enterprise features for companies',
                endpoints: [
                    'POST /api/corporate/accounts - Create corporate account',
                    'POST /api/corporate/team-members - Add team members',
                    'POST /api/payments/corporate-purchase - Bulk purchase',
                    'POST /api/corporate/purchases/:id/assign - Assign courses'
                ]
            },
            discounts: {
                description: 'Discount and pricing management',
                endpoints: [
                    'POST /api/courses/:id/discounts - Create discount code',
                    'GET /api/courses/:id/discounts/:code/validate - Validate code',
                    'POST /api/courses/:id/sale - Create sale',
                    'POST /api/courses/:id/corporate-pricing - Setup bulk pricing'
                ]
            }
        }
    });
});

app.get('/api/health', (req, res) => {
    res.json({
        status: 'OK',
        timestamp: new Date(),
        version: '2.0.0',
        features: {
            corporate: true,
            discounts: true,
            bulkPurchases: true
        }
    });
});

// ============================================================================
// WEBRTC SIGNALING SERVER (for Live Sessions)
// ============================================================================

const PORT = process.env.PORT || 3010;
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/webrtc' });
const rooms = {};

wss.on('connection', (ws) => {
    let currentRoomId = null;
    let currentPeerId = uuidv4();

    ws.on('message', (message) => {
        try {
            const data = JSON.parse(message);
            switch (data.type) {
                case 'join-room':
                    currentRoomId = data.roomId;
                    if (!rooms[currentRoomId]) rooms[currentRoomId] = {};
                    rooms[currentRoomId][currentPeerId] = ws;

                    Object.entries(rooms[currentRoomId]).forEach(([peerId, peerWs]) => {
                        if (peerId !== currentPeerId) {
                            peerWs.send(JSON.stringify({
                                type: 'new-peer',
                                peerId: currentPeerId
                            }));
                        }
                    });

                    const existingPeers = Object.keys(rooms[currentRoomId]).filter(id => id !== currentPeerId);
                    ws.send(JSON.stringify({
                        type: 'existing-peers',
                        peers: existingPeers
                    }));
                    break;

                case 'offer':
                case 'answer':
                case 'ice-candidate':
                    const targetWs = rooms[currentRoomId][data.target];
                    if (targetWs) targetWs.send(JSON.stringify({ ...data, from: currentPeerId }));
                    break;
            }
        } catch (err) {
            console.error('WebRTC message error:', err);
        }
    });

    ws.on('close', () => {
        if (currentRoomId && rooms[currentRoomId]) {
            delete rooms[currentRoomId][currentPeerId];
            Object.values(rooms[currentRoomId]).forEach(peerWs => {
                peerWs.send(JSON.stringify({
                    type: 'peer-left',
                    peerId: currentPeerId
                }));
            });
        }
    });
});

// ============================================================================
// START SERVER
// ============================================================================

server.listen(PORT, () => {
    console.log('='.repeat(80));
    console.log(`🚀 Server running on port ${PORT}`);
    console.log('='.repeat(80));
    console.log(`📡 API available at http://localhost:${PORT}/api`);
    console.log(`🏥 Health check: http://localhost:${PORT}/api/health`);
    console.log('');
    console.log('📚 EXISTING FEATURES:');
    console.log(`   ✅ Authentication: http://localhost:${PORT}/api/auth`);
    console.log(`   ✅ Courses: http://localhost:${PORT}/api/courses`);
    console.log(`   ✅ Payments: http://localhost:${PORT}/api/payments`);
    console.log(`   ✅ Enrollments: http://localhost:${PORT}/api/enrollments`);
    console.log(`   ✅ Live Sessions: http://localhost:${PORT}/api/live-sessions`);
    console.log(`   ✅ WebRTC Signaling: ws://localhost:${PORT}/webrtc`);
    console.log('');
    console.log('🆕 NEW FEATURES:');
    console.log(`   ✨ Corporate Accounts: http://localhost:${PORT}/api/corporate`);
    console.log(`   ✨ Discount Management: http://localhost:${PORT}/api/courses/:id/discounts`);
    console.log(`   ✨ Corporate Pricing: http://localhost:${PORT}/api/courses/:id/corporate-pricing`);
    console.log(`   ✨ Bulk Purchases: http://localhost:${PORT}/api/payments/corporate-purchase`);
    console.log('='.repeat(80));
});

// ============================================================================
// ERROR HANDLING
// ============================================================================

// Handle unhandled promise rejections
process.on('unhandledRejection', (err) => {
    console.error('❌ UNHANDLED REJECTION:', err);
});

// Handle uncaught exceptions
process.on('uncaughtException', (err) => {
    console.error('❌ UNCAUGHT EXCEPTION:', err);
});

// Graceful shutdown
process.on('SIGTERM', () => {
    console.log('📴 SIGTERM received. Shutting down gracefully...');
    server.close(() => {
        console.log('✅ Server closed');
        process.exit(0);
    });
});

process.on('SIGINT', () => {
    console.log('\n📴 SIGINT received. Shutting down gracefully...');
    server.close(() => {
        console.log('✅ Server closed');
        process.exit(0);
    });
});