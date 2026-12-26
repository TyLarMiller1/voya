// Channels: named rooms where everyone keeps one small object of their own that all the others can read.
// channel = { id, set(patch), peers() -> [{ id, s }], leave(), up() }. Three ways to get one:
//   Claude artifact rooms (when the page runs on claude.ai), the relay in server.js (when you host it yourself),
//   and BroadcastChannel (two tabs of one browser, for development).
const uid = () => Math.random().toString(36).slice(2, 12);

/** Alone at the booth. */
export function solo(card) { const s = { ...card, t: 1 }, me = [{ id: 'me', s }]; return { id: 'me', set: (p) => { Object.assign(s, p); }, peers: () => me, leave() {}, up: () => true }; }

function claudeNet(room) {
  const wrap = (r, leave) => ({
    get id() { return r.peers().find((p) => p.sameTab)?.peer || 'me'; },
    set: (p) => { r.presence(p).catch(() => {}); },
    peers: () => r.peers().filter((p) => p.kind !== 'agent').map((p) => ({ id: p.peer, s: p.presence })),
    leave, up: () => r.connected(),
  });
  return {
    kind: 'claude', plaza: async () => wrap(room, () => {}),
    join: async (code) => { const r = await room.join('derby-' + code.toLowerCase()); for (let i = 0; i < 40 && !r.peers().some((p) => p.sameTab); i++) await new Promise((f) => setTimeout(f, 100)); return wrap(r, () => { r.leave().catch(() => {}); }); },
  };
}

function relayNet(url) {
  const join = (code) => new Promise((ok, no) => {
    let id = null, ws, dead = false, mine = {}; const all = new Map();
    const open = () => {
      ws = new WebSocket(`${url}?room=${encodeURIComponent(code)}${id ? '&id=' + id : ''}`);
      ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.you) { id = m.you; all.clear(); for (const [k, s] of m.all) all.set(k, s); all.set(id, mine); if (Object.keys(mine).length) ws.send(JSON.stringify(mine)); ok(ch); } else if (m.gone) all.delete(m.gone); else if (m.id !== id) all.set(m.id, { ...(all.get(m.id) || {}), ...m.s }); };
      ws.onclose = () => { if (!id) no(new Error('relay closed')); else if (!dead) setTimeout(open, 1000); };
    };
    const ch = { get id() { return id; }, set: (p) => { mine = { ...mine, ...p }; all.set(id, mine); if (ws.readyState === 1) ws.send(JSON.stringify(p)); }, peers: () => [...all].map(([k, s]) => ({ id: k, s })), leave: () => { dead = true; ws.close(); }, up: () => ws.readyState === 1 };
    open();
  });
  return { kind: 'relay', join, plaza: () => join('plaza') };
}

function tabNet() {
  const join = async (code) => {
    const id = uid(), bc = new BroadcastChannel('soaker-' + code), all = new Map([[id, { s: {}, at: Infinity }]]); let mine = {};
    const say = () => bc.postMessage({ id, s: mine }); const beat = setInterval(say, 700);
    bc.onmessage = ({ data: d }) => { if (d.bye) all.delete(d.id); else { const fresh = !all.has(d.id); all.set(d.id, { s: d.s, at: Date.now() }); if (fresh) say(); } };
    say();
    return { id, set: (p) => { mine = { ...mine, ...p }; all.set(id, { s: mine, at: Infinity }); say(); }, peers: () => [...all].filter(([, v]) => v.at > Date.now() - 4000).map(([k, v]) => ({ id: k, s: v.s })), leave: () => { clearInterval(beat); bc.postMessage({ id, bye: 1 }); bc.close(); }, up: () => true };
  };
  return { kind: 'tabs', join, plaza: () => join('plaza') };
}

/** The best way to reach friends from here, or null. */
export async function connect() {
  if (window.claude?.use) { const r = await window.claude.use('room').catch(() => null); return r ? claudeNet(r) : null; }
  if (location.protocol.startsWith('http')) {
    const ok = await fetch('relay', { cache: 'no-store' }).then((r) => r.ok && r.text()).then((t) => t === 'soaker-relay').catch(() => false);
    if (ok) return relayNet(new URL('relay', location.href).href.replace(/^http/, 'ws'));
  }
  return 'BroadcastChannel' in window ? tabNet() : null;
}
export const newCode = () => Array.from({ length: 4 }, () => 'BCDFGHJKLMNPQRSTVWXZ'[Math.floor(Math.random() * 20)]).join('');
