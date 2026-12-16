// Cloudflare 없이 화면을 시험하는 로컬 서버. (배포에는 쓰이지 않음)
// 사용: NODE_PATH=<ws 패키지가 있는 node_modules> node scripts/local-server.mjs [포트]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { Room } from '../src/worker.js';

const require = createRequire(import.meta.url);
const { WebSocketServer } = require(process.env.WS_PATH || 'ws');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', 'public');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };
const rooms = new Map();

function roomFor(code) {
  if (!rooms.has(code)) {
    const data = new Map(), sockets = new Set();
    const ctx = {
      storage: { get: async k => data.get(k), put: async (k, v) => { data.set(k, structuredClone(v)); } },
      acceptWebSocket: ws => sockets.add(ws),
      getWebSockets: () => [...sockets].filter(w => w.raw.readyState === 1),
      sockets,
    };
    rooms.set(code, { room: new Room(ctx, {}), ctx });
  }
  return rooms.get(code);
}

const server = http.createServer((req, res) => {
  let p = new URL(req.url, 'http://x').pathname;
  if (p === '/') p = '/index.html';
  const file = path.join(root, path.normalize(p));
  if (!file.startsWith(root) || !fs.existsSync(file)) { res.writeHead(404); return res.end('not found'); }
  res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});

const wss = new WebSocketServer({ noServer: true });
server.on('upgrade', (req, sock, head) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname !== '/ws') return sock.destroy();
  wss.handleUpgrade(req, sock, head, raw => {
    const code = (url.searchParams.get('room') || '').toUpperCase();
    const { room, ctx } = roomFor(code);
    let att = null;
    const ws = { raw, send: d => raw.send(d), close: () => raw.close(), serializeAttachment: a => { att = a; }, deserializeAttachment: () => att };
    ctx.acceptWebSocket(ws);
    raw.on('message', d => room.webSocketMessage(ws, d.toString()));
    raw.on('close', () => { ctx.sockets.delete(ws); room.webSocketClose(ws); });
    room.join(ws, { code, token: url.searchParams.get('token') || '', name: url.searchParams.get('name') || '', host: url.searchParams.get('host') === '1' });
  });
});

const port = Number(process.argv[2] || 8787);
server.listen(port, () => console.log(`http://localhost:${port}/host.html`));
