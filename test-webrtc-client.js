const WebSocket = require('ws');

// Change port to 3001
const ws = new WebSocket('ws://localhost:3001/webrtc');

ws.on('open', () => {
    console.log('Connected to signaling server');

    // Join a room
    ws.send(JSON.stringify({
        type: 'join-room',
        roomId: 'test-room'
    }));
});

ws.on('message', (msg) => {
    const data = JSON.parse(msg);
    console.log('Received:', data);
});

ws.on('close', () => console.log('Connection closed'));
ws.on('error', (err) => console.error('Error:', err));
