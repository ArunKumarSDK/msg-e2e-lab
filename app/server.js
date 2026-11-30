// Tiny chat service used as the system under test.
// HTTP + WebSocket. MODE=memory (default, simulated broker) or MODE=real (Postgres + Kafka API/Redpanda).
// Users/tokens/room membership stay in memory in both modes (auth cache); messages go through the backend.
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;
const MODE = process.env.MODE || 'memory';

const users = new Map(); // token -> {id,name}
const rooms = new Map(); // roomId -> Set<userId>
const sockets = new Map(); // userId -> Set<ws>

function deliver(msg) {
  for (const memberId of rooms.get(msg.roomId) || []) {
    for (const ws of sockets.get(memberId) || []) {
      if (ws.readyState === 1) ws.send(JSON.stringify({ type: 'message', message: msg }));
    }
  }
}
const backend = (MODE === 'real' ? require('./backends/real') : require('./backends/memory'))(deliver);

const uid = () => crypto.randomUUID();
const json = (res, code, body) => {
  res.writeHead(code, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
};
const readBody = (req) =>
  new Promise((resolve) => {
    let d = '';
    req.on('data', (c) => (d += c));
    req.on('end', () => {
      try {
        resolve(d ? JSON.parse(d) : {});
      } catch {
        resolve({});
      }
    });
  });
const authUser = (req) => users.get((req.headers.authorization || '').replace('Bearer ', ''));

const routes = {
  'POST /users': async (req, res) => {
    const { name } = await readBody(req);
    if (!name) return json(res, 400, { error: 'name required' });
    const user = { id: uid(), name };
    const token = uid();
    users.set(token, user);
    json(res, 201, { ...user, token });
  },
  'POST /rooms': async (req, res) => {
    const me = authUser(req);
    if (!me) return json(res, 401, { error: 'unauthorized' });
    const { members = [] } = await readBody(req);
    const id = uid();
    rooms.set(id, new Set([me.id, ...members]));
    await backend.addRoom(id);
    json(res, 201, { id, members: [...rooms.get(id)] });
  },
  'POST /messages': async (req, res) => {
    const me = authUser(req);
    if (!me) return json(res, 401, { error: 'unauthorized' });
    const { roomId, clientId, text } = await readBody(req);
    const members = rooms.get(roomId);
    if (!members || !members.has(me.id)) return json(res, 403, { error: 'not a member' });
    if (!clientId || !text) return json(res, 400, { error: 'clientId and text required' });
    const { msg, created } = await backend.accept({ roomId, clientId, text, sender: me.name, senderId: me.id });
    json(res, created ? 202 : 200, msg);
  },
  'GET /rooms/:id/messages': async (req, res, params) => {
    const me = authUser(req);
    if (!me) return json(res, 401, { error: 'unauthorized' });
    const members = rooms.get(params.id);
    if (!members || !members.has(me.id)) return json(res, 403, { error: 'not a member' });
    json(res, 200, await backend.list(params.id));
  },
  'GET /health': async (_req, res) => json(res, 200, { ok: true, mode: backend.mode }),
  'GET /admin/state': async (_req, res) => json(res, 200, await backend.state()),
  'POST /admin/fault': async (req, res) => json(res, 200, await backend.setFault(await readBody(req))),
  'POST /admin/reset': async (_req, res) => json(res, 200, await backend.reset()),
};

function match(method, url) {
  const p = url.split('?')[0];
  const exact = routes[`${method} ${p}`];
  if (exact) return { handler: exact, params: {} };
  const m = p.match(/^\/rooms\/([^/]+)\/messages$/);
  if (m && method === 'GET') return { handler: routes['GET /rooms/:id/messages'], params: { id: m[1] } };
  return null;
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'GET' && (req.url === '/' || req.url.startsWith('/?'))) {
    res.writeHead(200, { 'content-type': 'text/html' });
    return res.end(fs.readFileSync(path.join(__dirname, 'public', 'index.html')));
  }
  const r = match(req.method, req.url);
  if (!r) return json(res, 404, { error: 'not found' });
  try {
    await r.handler(req, res, r.params);
  } catch (e) {
    json(res, 500, { error: e.message });
  }
});

const wss = new WebSocketServer({ server, path: '/ws' });
wss.on('connection', (ws, req) => {
  const user = users.get(new URL(req.url, 'http://x').searchParams.get('token'));
  if (!user) return ws.close(4401, 'unauthorized');
  if (!sockets.has(user.id)) sockets.set(user.id, new Set());
  sockets.get(user.id).add(ws);
  ws.on('close', () => sockets.get(user.id)?.delete(ws));
});

backend.init().then(() => {
  server.listen(PORT, () => console.log(`chat app on :${PORT} (mode=${MODE})`));
});
