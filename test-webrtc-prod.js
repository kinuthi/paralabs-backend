const WebSocket = require('ws');

const ws = new WebSocket('wss://api.online.cleaningschool.co.ke/webrtc');

ws.on('open', () => {
    console.log('✅ Connected to production signaling server');

    // Join a test room
    ws.send(JSON.stringify({ type: 'join-room', roomId: 'test-room-1' }));
});

ws.on('message', (message) => {
    const data = JSON.parse(message);
    console.log('Received:', data);
});

ws.on('close', () => {
    console.log('Connection closed');
});

ws.on('error', (err) => {
    console.error('WebSocket error:', err);
});
