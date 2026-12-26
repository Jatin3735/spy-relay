const http = require('http');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 9000;
const SECRET = 'jatin-spy-secret-123';

const phones = new Map();   // deviceId -> Set<WebSocket>
const viewers = new Map();  // deviceId -> Set<WebSocket>

// ---------- HTTP Server (/devices endpoint) ----------
const server = http.createServer((req, res) => {
  // CORS headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', '*');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.url === '/devices' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    const list = [];
    for (const [deviceId, set] of phones.entries()) {
      list.push({
        id: deviceId,
        status: 'connected',
        connections: set.size
      });
    }
    res.end(JSON.stringify({ devices: list }));
    return;
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'not found' }));
});

// ---------- WebSocket Server (same HTTP server pe) ----------
const wss = new WebSocketServer({ server });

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

    // Phone se aaye frames → sabhi viewers ko bhejo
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
    console.log(`[viewer] connected: ${deviceId}`);

    // Viewer se aaye commands → sabhi phones ko bhejo
    ws.on('message', (data, isBinary) => {
      const set = phones.get(deviceId);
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

server.listen(PORT, () => {
  console.log(`Relay + HTTP listening on port ${PORT}`);
  console.log(`  WS:      ws://localhost:${PORT}/?role=...&device=...&token=...`);
  console.log(`  Devices: http://localhost:${PORT}/devices`);
});