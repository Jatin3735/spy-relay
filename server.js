const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 9000;
const SECRET = 'jatin-spy-secret-123';

const wss = new WebSocketServer({ port: PORT });
const phones = new Map();   // deviceId -> Set<WebSocket>
const viewers = new Map();  // deviceId -> Set<WebSocket>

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
    if (!phones.has(deviceId)) phones.set(deviceId, new Set());
    phones.get(deviceId).add(ws);
    console.log(`[phone] connected: ${deviceId} (total: ${phones.get(deviceId).size})`);

    // Phone se aaye frames/status → sabhi viewers ko bhejo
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
      phones.get(deviceId)?.delete(ws);
      if (phones.get(deviceId)?.size === 0) phones.delete(deviceId);
      console.log(`[phone] disconnected: ${deviceId}`);
    });

  } else if (role === 'viewer') {
    if (!viewers.has(deviceId)) viewers.set(deviceId, new Set());
    viewers.get(deviceId).add(ws);
    console.log(`[viewer] connected: ${deviceId} (total: ${viewers.get(deviceId).size})`);

    // Viewer se aaye control/command → sabhi phones ko bhejo
    ws.on('message', (data, isBinary) => {
      const set = phones.get(deviceId);
      console.log(`[viewer->phone] ${data.toString()}`);
      if (!set) return;
      for (const p of set) {
        if (p.readyState === 1) {
          try { p.send(data, { binary: isBinary }); } catch (_) {}
        }
      }
    });

    ws.on('close', () => {
      viewers.get(deviceId)?.delete(ws);
      if (viewers.get(deviceId)?.size === 0) viewers.delete(deviceId);
      console.log(`[viewer] disconnected: ${deviceId}`);
    });

  } else {
    ws.close(1008, 'Unknown role');
  }
});