// Host the game yourself: `npm install && npm start`, then open http://<this machine>:8080 on every phone and computer.
// Serves web/ and relays the small per-player objects of net.js. Holds nothing once a room empties.
import { createServer } from 'node:http'; import { readFile } from 'node:fs/promises'; import { extname, join, normalize, sep } from 'node:path'; import { fileURLToPath } from 'node:url'; import { randomBytes } from 'node:crypto';
import { WebSocketServer } from 'ws';
const ROOT = fileURLToPath(new URL('./web', import.meta.url)), PORT = Number(process.env.PORT) || 8080;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.txt': 'text/plain' };
const http = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (path === '/relay') return res.end('soaker-relay');
  const file = normalize(join(ROOT, path === '/' ? 'index.html' : path));
  if (!file.startsWith(ROOT + sep)) return res.writeHead(403).end();
  try { const b = await readFile(file); res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' }).end(b); } catch { res.writeHead(404).end('Not found'); }
});
const rooms = new Map(), MAX = 4096;
const wss = new WebSocketServer({ server: http, path: '/relay', maxPayload: MAX });
wss.on('connection', (ws, req) => {
  const q = new URL(req.url, 'http://x').searchParams, name = (q.get('room') || '').slice(0, 24), want = q.get('id'); if (!name) return ws.close();
  const room = rooms.get(name) || new Map(); rooms.set(name, room); if (room.size > 64) return ws.close();
  const id = want && /^[a-f0-9]{12}$/.test(want) && !room.has(want) ? want : randomBytes(6).toString('hex'); let state = {}, n = 0;
  const others = (m) => { const t = JSON.stringify(m); for (const [k, c] of room) if (k !== id && c.ws.readyState === 1) c.ws.send(t); };
  room.set(id, { ws, get s() { return state; } });
  ws.alive = true; ws.on('pong', () => { ws.alive = true; });
  ws.send(JSON.stringify({ you: id, all: [...room].filter(([k]) => k !== id).map(([k, c]) => [k, c.s]) })); others({ id, s: {} });
  const tick = setInterval(() => { n = 0; }, 1000);
  ws.on('message', (b) => { if (++n > 60) return; let p; try { p = JSON.parse(b); } catch { return; } if (!p || typeof p !== 'object' || Array.isArray(p)) return; const next = { ...state, ...p }; if (JSON.stringify(next).length > MAX * 2) return; state = next; others({ id, s: p }); });
  ws.on('close', () => { clearInterval(tick); room.delete(id); others({ gone: id }); if (!room.size) rooms.delete(name); });
  ws.on('error', () => {});
});
setInterval(() => { for (const ws of wss.clients) { if (!ws.alive) { ws.terminate(); continue; } ws.alive = false; ws.ping(); } }, 15000);
http.listen(PORT, () => console.log(`Soaker Derby on http://localhost:${PORT}`));
