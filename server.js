const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 9000;
const SECRET = 'jatin-spy-secret-123';

const wss = new WebSocketServer({ port: PORT });
const phones = new Map();
const viewers = new Map();

console.log(`Relay server listening on port ${PORT}`);

wss.on('connection', (ws, req) => {
  const url = new URL(req.url, 'http://localhost');
  const role = url.searchParams.get('role');
  const deviceId = url.searchParams.get('device') || 'default';
  const auth = url.searchParams.get('token');

  if (auth !== SECRET) {
    ws.close(1008, 'Unauthorized');
    return;
  }

  ws.on('error', () => {});

  if (role === 'phone') {
    phones.set(deviceId, ws);
    console.log(`[phone] connected: ${deviceId}`);

    ws.on('message', (data, isBinary) => {
      const set = viewers.get(deviceId);
      if (!set) return;
      for (const v of set) {
        if (v.readyState === 1) {
          try { v.send(data, { binary: isBinary }); } catch (_) {}
        }
      }
    });

    ws.on('close', () => {
      if (phones.get(deviceId) === ws) phones.delete(deviceId);
      console.log(`[phone] disconnected: ${deviceId}`);
    });

  } else if (role === 'viewer') {
    if (!viewers.has(deviceId)) viewers.set(deviceId, new Set());
    viewers.get(deviceId).add(ws);
    console.log(`[viewer] connected: ${deviceId}`);

    ws.on('message', (data, isBinary) => {
      const phone = phones.get(deviceId);
      console.log(`[viewer->phone] ${data.toString()}`);
      if (phone && phone.readyState === 1) {
        try { phone.send(data, { binary: isBinary }); } catch (_) {}
      }
    });

    ws.on('close', () => {
      viewers.get(deviceId)?.delete(ws);
      console.log(`[viewer] disconnected: ${deviceId}`);
    });
  } else {
    ws.close(1008, 'Unknown role');
  }
});