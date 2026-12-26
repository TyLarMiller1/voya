// Screens, input and the loop. Game rules live in sim.js and match.js, drawing in view.js.
import { GUNS, HATS, COLORS, POWERS, PAY, DIFFS, LANES, gun } from './data.js';
import { LEVELS, CHAPTERS, level, find, arrived } from './levels.js';
import { daysLeft } from './weekly.js';
import { spread, Match, roster, hostOf, card, cleanName } from './match.js';
import { solo, connect, newCode } from './net.js';
import { View } from './view.js';
import { icon } from './paint.js';
import * as snd from './sound.js';
import * as store from './save.js';

const $ = (i) => document.getElementById(i), ui = $('ui'), hud = $('hud'), cv = $('c');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`), ORD = ['', '1st', '2nd', '3rd', '4th', '5th'], uid = () => Math.random().toString(36).slice(2, 11);
const star = (on) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.8l3.1 6.6 7.2.9-5.300 5 1.400 7.100L12 17.900l-6.400 3.500L7 14.300l-5.300-5 7.200-.9z" fill="${on ? '#ffc61a' : '#0000'}" stroke="${on ? '#c98a00' : 'currentColor'}" stroke-width="1.700" stroke-linejoin="round" opacity="${on ? 1 : 0.55}"/></svg>`;
const stars = (id) => `<span class="stars" aria-label="${(store.me.stars[id] || []).filter(Boolean).length} of 3 stars">${[0, 1, 2].map((i) => star(store.me.stars[id]?.[i])).join('')}</span>`;
const BACK = '<button class="back" data-go="back" aria-label="Back"><svg viewBox="0 0 24 24" width="24"><path d="M15 4l-8 8 8 8" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg></button>', tix = (n) => `<span class="tix">${n} ${String(n).replace('+', '') === '1' ? 'ticket' : 'tickets'}</span>`;
const LOCK = '<svg viewBox="0 0 24 24" width="38"><path d="M6 11V8a6 6 0 0 1 12 0v3" fill="none" stroke="#fff" stroke-width="3"/><rect x="3.500" y="10.500" width="17" height="11.500" rx="3" fill="#fff"/></svg>';

const me = store.load(); snd.vol.music = me.music; snd.vol.sfx = me.sfx;
let view, match = null, mode = 'home', paused = false, lv = 'fair', seedDemo = 3, noteT = 0, screen = 'home', results = null;
const inp = { x: 0, y: 1.2, fire: false }, keys = new Set();
// online state
let net, netTried = false, plaza = null, ch = null, code = '', pick = { lv: 'fair', diff: 'normal', bots: true }, lastMid = '', lobbyKey = '', wins = 0, joinedAt = 0, downAt = 0;

/* ---------- screens ---------- */
function show(html, name) { screen = name; ui.innerHTML = html; hud.hidden = true; ui.firstElementChild?.scrollTo?.(0, 0); }
function home() {
  mode = 'home'; demo();
  show(`<section class="sheet home"><div class="who"><label for="name"><span class="lab">Your name</span><input type="text" id="name" maxlength="14" autocomplete="off" placeholder="Name on your racer" value="${esc(me.name)}"></label><div><span class="lab">Your colour</span><div class="dots">${COLORS.map((c, i) => `<button data-color="${i}" style="background:${c}" aria-label="Colour ${i + 1}" aria-pressed="${i === me.color}"></button>`).join('')}</div></div></div>
  <div class="row"><button class="btn grow" data-go="map">Play</button><button class="btn b grow" data-go="friends">Play with friends</button>${prizeButton()}<button class="btn c sm snd" data-go="snd">${sndLabel()}</button></div></section>`, 'home');
}
const art = (x) => { const k = GUNS.includes(x) ? 'gun' : 'hat'; return `<i class="pic ${k}"><img src="photo/${k}-${x.id}.webp" alt=""></i>`; };
/** The way into the prize booth: shows off what is new, or the next thing to save for. */
function prizeButton() {
  const n = store.newPrizes(), t = store.tickets(), nx = store.nextPrize(), can = [...GUNS, ...HATS].filter((x) => !me.own.includes(x.id) && x.cost <= t);
  const line = n.length > 1 ? `Spend your ${t} tickets` : n.length ? `You can get the ${n[0].name}` : can.length ? `You have ${t} ${t === 1 ? 'ticket' : 'tickets'} to spend` : nx ? `${nx.cost - t} more ${nx.cost - t === 1 ? 'ticket' : 'tickets'} for the ${nx.name}` : 'You own every prize';
  return `<button class="prizes ${n.length ? 'new' : ''}" data-go="shop">${art(n[n.length - 1] || can[can.length - 1] || nx || HATS[HATS.length - 1])}<span><b>Prize booth</b><small>${esc(line)}</small></span>${n.length ? `<em>${n.length} new</em>` : ''}</button>`;
}
/** After a race: the tickets just earned can buy something the player has not been shown. */
function prizeNews() {
  const n = store.newPrizes(); if (!n.length) return ''; const w = n.map((x) => `the ${x.name}`), list = w.length > 1 ? `${w.slice(0, -1).join(', ')} or ${w[w.length - 1]}` : w[0];
  return `<div class="news" role="status"><div class="pics">${n.slice(-3).map(art).join('')}</div><div><h3>New in the prize booth!</h3><p>You have ${store.tickets()} tickets, enough for ${esc(list)}.</p></div><button class="btn b sm" data-go="shop">See prizes</button></div>`;
}
const sndLabel = () => (me.sfx ? (me.music ? 'Sound on' : 'Music off') : 'Muted');
function cycleSound() { if (me.sfx && me.music) me.music = false; else if (me.sfx) me.sfx = false; else me.sfx = me.music = true; snd.vol.music = me.music; snd.vol.sfx = me.sfx; snd.levels(); store.save(); }
const boothCard = (l, i, open, sel) => `<button class="booth ${l.week ? 'trav' : ''}" data-lv="${l.id}" ${open ? '' : 'disabled'} ${sel === undefined ? '' : `aria-pressed="${sel}"`}><i class="shot"><img src="img/${l.look}.jpg" alt="" loading="lazy"></i>${open ? '' : `<em>${LOCK}Finish top three in ${esc(LEVELS[i - 1].name)}</em>`}<span><b>${esc(l.name)}</b><small>${esc(l.goal)}</small>${stars(l.id)}</span></button>`;
/** All the booths: this week's new arrival, then the ladder chapter by chapter, then the older travelling booths. */
function shelves(card) {
  const [now, ...old] = arrived(), d = daysLeft(Date.now()), grid = (a) => `<div class="booths">${a.map((l) => card(l, LEVELS.indexOf(l))).join('')}</div>`;
  return `<div class="fresh"><div class="tell"><h3>New this week</h3><p>A new travelling booth rolls in every week and stays for good.</p><p><b>Next one in ${d} ${d === 1 ? 'day' : 'days'}</b></p></div>${card(now, -1)}</div>${CHAPTERS.map((c) => `<h3 class="chap">${esc(c.name)}</h3>${grid(c.ids.map(level))}`).join('')}${old.length ? `<h3 class="chap">Travelling booths</h3>${grid(old)}` : ''}`;
}
function map() {
  const done = LEVELS.filter((l) => me.stars[l.id]?.[0]).length;
  show(`<section class="full"><div class="top"><div>${BACK}<h2>Pick a booth</h2>${tix(store.tickets())}</div></div><div class="wrap"><p class="tally">${done} of ${LEVELS.length} booths beaten, ${store.starCount()} stars</p>${shelves((l, i) => boothCard(l, i, store.unlocked(i)))}</div></section>`, 'map'); ui.firstElementChild.scrollTop = mapY;
}
const gunCards = () => `<div class="guns" role="group" aria-label="Your water gun">${GUNS.filter((g) => me.own.includes(g.id)).map((g) => `<button class="gun" data-gun="${g.id}" aria-pressed="${g.id === me.gun}"><b>${g.name}</b>${statBars(g)}</button>`).join('')}</div>`;
const statBars = (g) => `<div class="st">${['Power', 'Forgiving', 'Control'].map((n, i) => `${n}<i style="--v:${g.stats[i]}"></i>`).join('')}</div>`;
function brief() {
  const l = level(lv), s = me.stars[lv] || [];
  if (match?.L.id !== lv || mode !== 'brief') { mode = 'brief'; startSolo(true); }
  show(`<section class="sheet brief"><div class="row" style="flex-wrap:nowrap;align-items:flex-start">${BACK}<div><h2>${esc(l.name)}</h2><p class="place">${esc(l.place)}</p></div></div><p class="tip">${esc(l.tip)}</p>
  <ul class="goals">${['Finish in the top three', l.goal.startsWith('Last') ? 'Be the last one standing' : 'Come first', l.extra.text].map((t, i) => `<li><span class="stars">${star(s[i])}</span>${esc(t)}</li>`).join('')}</ul><div class="pickgun"><h3 class="lab">Select your soaker</h3>${gunCards()}</div>
  <div class="row go"><div><h3 class="lab">Difficulty level</h3><div class="seg" role="group" aria-label="Difficulty level">${DIFFS.map((d) => `<button data-diff="${d.id}" aria-pressed="${d.id === me.diff}">${d.name}</button>`).join('')}</div></div><button class="btn grow" data-go="race">Start</button></div></section>`, 'brief');
}
let newIn = [], shopBack = 'home', mapY = 0;
function openShop() {
  shopBack = ch ? 'lobby' : screen === 'home' ? 'home' : 'map'; if (ch) { if (screen !== 'lobby') lobby(); } else if (mode !== 'home') { mode = 'home'; demo(); }
  newIn = store.tell(); shop();
}
function shop() {
  show(`<section class="full shop"><div class="top"><div>${BACK}<h2>Prize booth</h2>${tix(store.tickets())}</div></div><div class="wrap"><h3>Water guns</h3><div class="goods">${GUNS.map((g) => good(g, `<img src="photo/gun-${g.id}.webp" alt="">`, `<p>${esc(g.blurb)}</p>${statBars(g)}`, me.gun === g.id)).join('')}</div><h3>Hats</h3><div class="goods">${HATS.map((h) => good(h, h.id === 'none' ? '' : `<img src="photo/hat-${h.id}.webp" alt="">`, '', me.hat === h.id)).join('')}</div></div></section>`, 'shop');
}
const good = (g, art, body, on) => { const own = me.own.includes(g.id), can = store.tickets() >= g.cost; return `<div class="good ${newIn.includes(g.id) ? 'new' : ''}">${newIn.includes(g.id) ? '<em>New</em>' : ''}${art}<b>${esc(g.name)}</b>${body}<button class="btn sm ${own ? 'c' : 'b'}" data-buy="${g.id}" ${on || (!own && !can) ? 'disabled' : ''}>${on ? 'In use' : own ? 'Use this' : `${g.cost} tickets`}</button></div>`; };

/* ---------- friends ---------- */
async function friends() {
  leaveRoom(); if (mode !== 'home') { mode = 'home'; demo(); }
  show(`<section class="full"><div class="top"><div>${BACK}<h2>Play with friends</h2></div></div><div class="wrap friends" id="fr"><p>Looking for the midway…</p></div></section>`, 'friends');
  if (!net) { net = await Promise.race([connect(), new Promise((r) => setTimeout(() => r(null), 12000))]); netTried = true; if (net) plaza = await net.plaza().catch(() => null); }
  if (screen !== 'friends') return;
  if (!net) { $('fr').innerHTML = `<div class="panel"><h3>Friends can't join from here</h3><p>Live races need everyone signed in to Claude and invited to this page. Open the game on claude.ai, use Share to invite your friends, then come back here.</p><button class="btn" data-go="map">Play on your own</button></div>`; return; }
  $('fr').innerHTML = `<div class="two"><div class="panel"><h3>Open a booth</h3><p>You get a four-letter code. Up to five can race, on phones and computers together.</p><button class="btn" data-go="host">Open a booth</button></div>
  <form class="panel" id="jf"><h3>Join a booth</h3><label for="code" class="lab">Booth code</label><input type="text" id="code" maxlength="4" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABCD"><button class="btn b">Join</button></form></div>
  <div class="panel"><h3>Open right now</h3><div id="open"></div></div>${net.kind === 'claude' ? '<div class="panel"><h3>Invite people</h3><p>Friends need a Claude account and an invitation to this page. Share it with them, then give them your booth code.</p><div><claude-share></claude-share></div></div>' : net.kind === 'relay' ? `<div class="panel"><h3>Invite people</h3><p>Anyone who can open <b>${esc(location.host)}</b> can join with your code.</p></div>` : ''}`;
  $('jf').addEventListener('submit', (e) => { e.preventDefault(); const c = $('code').value.toUpperCase().replace(/[^A-Z]/g, ''); if (c.length === 4) enter(c); else $('code').focus(); }); lobbyKey = ''; listOpen();
}
function listOpen() {
  const el = $('open'); if (!el || !plaza) return; const o = plaza.peers().filter((p) => p.id !== plaza.id && p.s.open && /^[A-Z]{4}$/.test(p.s.open.code)).slice(0, 12), k = JSON.stringify(o.map((p) => p.s.open)); if (k === lobbyKey) return; lobbyKey = k;
  el.innerHTML = o.length ? o.map((p) => `<div class="seat"><i style="background:${COLORS[card('', p.s.open).c]}"></i><span>${esc(cleanName(p.s.open.n))}'s booth</span><small>${Math.min(99, Number(p.s.open.k) || 1)} here</small><button class="btn b sm" data-join="${p.s.open.code}">Join</button></div>`).join('') : '<p>No booths open yet. Open one and your friends will see it here.</p>';
}
async function enter(c) {
  snd.unlock(); show('<section class="load"><p>Walking over to the booth…</p></section>', 'joining');
  try { ch = await net.join(c); } catch { ch = null; toastHome('That booth could not be reached. Try again.'); return; }
  code = c; joinedAt = Date.now(); lastMid = ''; wins = 0; ch.set({ n: me.name || 'Player', c: me.color, h: me.hat, t: joinedAt, w: 0, pick: { ...pick }, mid: null }); lobby();
}
async function toastHome(t) { await friends(); say(t, 3); }
function leaveRoom() { if (ch) { ch.leave(); ch = null; } plaza?.set({ open: null }); code = ''; }
const amHost = () => !!ch && hostOf(ch.peers()) === ch.id, hostPeer = () => { const h = hostOf(ch.peers()); return ch.peers().find((p) => p.id === h); };
function lobby() { mode = 'lobby'; lobbyKey = ''; ch.set({ mid: null }); show('<section class="full"><div class="top"><div>' + BACK + '<h2>Your booth</h2></div></div><div class="wrap friends" id="lb"></div></section>', 'lobby'); demo(); drawLobby(); }
function drawLobby() {
  const ps = spread(ch.peers().map((p) => ({ ...card(p.id, p.s), w: Number(p.s.w) || 0, busy: !!p.s.mid })).sort((a, b) => a.t - b.t)), host = amHost(), hp = hostPeer(); if (!host && hp?.s.pick) pick = { lv: level(hp.s.pick.lv).id, diff: DIFFS.find((d) => d.id === hp.s.pick.diff)?.id || 'normal', bots: !!hp.s.pick.bots };
  const k = JSON.stringify([ps, host, pick, me.gun, ch.up()]); if (k === lobbyKey) return; lobbyKey = k; const l = level(pick.lv), y = ui.firstElementChild.scrollTop, gx = document.querySelector('.guns')?.scrollLeft || 0;
  plaza?.set({ open: host ? { code, n: me.name || 'Player', c: me.color, k: ps.length } : null });
  $('lb').innerHTML = `<div class="two"><div class="panel"><h3>Booth code</h3><div class="code">${code}</div><p>Friends open this page, choose Play with friends and type the code.</p></div>
  <div class="panel"><h3>At the counter</h3><div>${ps.map((p, i) => `<div class="seat"><i style="background:${COLORS[p.c]}"></i><span>${esc(p.n)}${p.id === ch.id ? ' (you)' : ''}</span><small>${[i === 0 ? 'host' : '', p.w ? `${p.w} ${p.w === 1 ? 'win' : 'wins'}` : '', i >= LANES ? 'watching' : ''].filter(Boolean).join(', ')}</small></div>`).join('')}${ps.length < LANES ? `<div class="seat empty"><i></i><span>${pick.bots ? `${LANES - ps.length} ${LANES - ps.length === 1 ? 'bot' : 'bots'} will fill in` : `${LANES - ps.length} empty lanes`}</span></div>` : ''}</div>
  ${host ? `<button class="btn" data-go="start" ${ps.length < 2 && !pick.bots ? 'disabled' : ''}>Start the race</button>` : `<p>${ch.up() ? 'The host starts the race.' : 'Reconnecting…'}</p>`}</div></div>
  <div class="panel"><h3>Select your soaker</h3>${gunCards()}${prizeButton()}</div>
  <div class="panel"><h3>${host ? 'Pick a booth' : `Next up: ${esc(l.name)}`}</h3>${host ? `<div class="row go"><div><p class="lab">Difficulty level</p><div class="seg" role="group" aria-label="Difficulty level">${DIFFS.map((d) => `<button data-diff="${d.id}" aria-pressed="${d.id === pick.diff}">${d.name}</button>`).join('')}</div></div><div class="seg" role="group" aria-label="Bots">${[1, 0].map((b) => `<button data-bots="${b}" aria-pressed="${!!b === pick.bots}">${b ? 'Bots fill in' : 'Friends only'}</button>`).join('')}</div></div>${shelves((q, i) => boothCard(q, i, true, q.id === pick.lv))}` : `<img src="img/${l.look}.jpg" alt="" style="width:100%;max-width:420px;border-radius:14px"><p>${esc(l.tip)}</p>`}</div>`;
  ui.firstElementChild.scrollTop = y; const gs = document.querySelector('.guns'); if (gs) gs.scrollLeft = gx;
}
function hostStart() { const seed = (Math.random() * 1e9) | 0, m = { id: uid(), lv: pick.lv, seed, diff: pick.diff, roster: roster(ch.peers(), { seed, bots: pick.bots }) }; ch.set({ m, r: null, mid: m.id }); begin(m); }
function begin(m, late) { lastMid = m.id; match = new Match(ch, m, { gunId: me.gun }); if (late) match.count = 0; view.load(match, me.gun); enterRace(); }
/** Follow the host into the next race. */
function watchHost() { const h = hostPeer(); if (!h || h.id === ch.id) return; const m = h.s.m, r = h.s.r; if (!m || m.id === lastMid || !Array.isArray(m.roster) || !find(m.lv)) return; if (r && r.id === m.id && r.res) { lastMid = m.id; return; } begin({ id: String(m.id), lv: m.lv, seed: Number(m.seed) | 0, diff: m.diff, roster: m.roster.slice(0, LANES) }, r && r.id === m.id && r.t > 2); }

/* ---------- races ---------- */
const cardOf = () => ({ n: me.name || 'You', c: me.color, h: me.hat });
function demo() { const c = solo(cardOf()), seed = ++seedDemo * 77; match = new Match(c, { id: uid(), lv: 'fair', seed, diff: 'easy', roster: roster(c.peers(), { seed }) }, { gunId: me.gun }); match.count = 0; match.title = 'Soaker Derby'; view.load(match, me.gun); snd.music('fair'); hud.hidden = true; snd.water(false); }
function startSolo(wait) { const c = solo(cardOf()), seed = (Math.random() * 1e9) | 0; match = new Match(c, { id: uid(), lv, seed, diff: me.diff, roster: roster(c.peers(), { seed }) }, { gunId: me.gun }); view.load(match, me.gun); snd.music(match.L.look); if (!wait) enterRace(); }
function enterRace() { mode = 'race'; paused = false; results = null; ui.innerHTML = ''; screen = 'race'; hud.hidden = false; inp.x = 0; inp.y = 1.2; inp.fire = false; keys.clear(); $('lens').className = ''; $('lens').innerHTML = ''; lastHud = ''; snd.music(match.L.look); say(match.my ? match.L.goal : 'Watching this one. You are in the next race.', 3.4); if (!match.my) $('prize').hidden = true; else $('prize').hidden = false; view.intro = 1; }
function pause() {
  if (mode !== 'race' || results) return; if (paused) return resume(); paused = true; inp.fire = false; snd.water(false);
  show(`<section class="sheet brief"><h2>${ch ? 'Race menu' : 'Paused'}</h2><p class="tip">${esc(match.L.tip)}</p><p>${'ontouchstart' in window ? 'Drag anywhere to aim and spray. Tap the round button to use a prize.' : 'Mouse to aim, hold the button or Space to spray. Right click or E uses your prize.'}</p><div class="row" style="margin-top:18px"><button class="btn grow" data-go="resume">Keep racing</button>${ch ? '' : '<button class="btn b" data-go="race">Start over</button>'}<button class="btn c" data-go="quit">Leave</button><button class="btn c sm" data-go="snd">${sndLabel()}</button></div></section>`, 'pause'); hud.hidden = false;
}
function resume() { paused = false; ui.innerHTML = ''; screen = 'race'; }
function finish() {
  const r = match.report(), l = match.L; snd.water(false); inp.fire = false; let got = [], pay = 0, news = 0;
  if (match.my) {
    got = [r.rank <= 3, r.rank === 1, !!l.extra.ok(r)]; const old = me.stars[l.id] || [0, 0, 0]; news = got.filter((g, i) => g && !old[i]).length;
    pay = Math.round(PAY[r.rank - 1] * (ch ? 1.5 : DIFFS.find((d) => d.id === match.m.diff).pay) * (1 + (l.week ? 14 : LEVELS.indexOf(l)) * 0.06)) + Math.min(6, r.pops) + news * 10;
    me.earned += pay; me.stars[l.id] = old.map((o, i) => (o || got[i] ? 1 : 0)); store.save(); if (ch && r.rank === 1) { wins++; ch.set({ w: wins }); }
  }
  results = { r, got, pay, news, at: performance.now() }; snd.play(match.my && r.rank <= 3 ? 'win' : 'lose'); if (match.my && r.rank === 1) view.cheer(200); const id = match.m.id; setTimeout(() => { if (results && match.m.id === id) resultScreen(); }, 1500);
}
function resultScreen() {
  const { r, got, pay } = results, i = LEVELS.indexOf(match.L), nx = i < 0 ? null : LEVELS[i + 1], can = nx && store.unlocked(i + 1), st = match.standings();
  show(`<section class="sheet result"><h2>${!match.my ? `${esc(st[0].n)} wins` : r.rank === 1 ? 'You win!' : r.rank <= 3 ? `${ORD[r.rank]} place` : 'Washed out'}</h2>
  <ol class="order">${st.map((q, k) => `<li class="${q.id === match.me ? 'me' : ''}"><b>${ORD[k + 1]}</b><i style="background:${COLORS[q.c]}"></i><span>${esc(q.id === match.me ? 'You' : q.n)}</span>${q.fin ? `${q.fin.toFixed(1)} s` : q.out ? 'Knocked out' : `${Math.round(q.p * 100)}%`}</li>`).join('')}</ol>
  ${match.my ? `<div class="earned"><ul class="goals">${['Top three', match.L.knock ? 'Last one standing' : 'Come first', match.L.extra.text].map((t, k) => `<li class="${got[k] ? 'on' : ''}"><span class="stars">${star(got[k])}</span>${esc(t)}</li>`).join('')}</ul><div class="row" style="justify-content:center">${tix(`+${pay}`)}<b>${Math.round(r.acc * 100)}% accuracy</b></div></div>${prizeNews()}` : ''}
  <div class="row" style="justify-content:center">${ch ? '<button class="btn" data-go="lobby">Back to the counter</button>' : `${can ? `<button class="btn" data-go="next">Next: ${esc(nx.name)}</button>` : ''}<button class="btn ${can ? 'b' : ''}" data-go="race">Race again</button><button class="btn c" data-go="map">All booths</button>`}</div></section>`, 'result');
  got.forEach((g, k) => g && setTimeout(() => snd.play('star', { i: k }), 250 + k * 230)); if (document.querySelector('.news')) setTimeout(() => screen === 'result' && snd.play('buy'), 1100);
}

/* ---------- HUD ---------- */
let lastHud = '', heldShown;
function say(t, s = 1.6) { const n = $('note'); n.textContent = t; n.classList.add('on'); noteT = s; if (hud.hidden) { hud.hidden = false; for (const e of ['place', 'bars', 'prize', 'pause']) $(e).style.visibility = 'hidden'; } }
function slam(t) { $('big').innerHTML = `<span>${esc(t)}</span>`; }
function drawHud(dt) {
  if (noteT > 0 && (noteT -= dt) <= 0) $('note').classList.remove('on'); if (mode !== 'race') return; for (const e of ['place', 'bars', 'prize', 'pause']) if ($(e).style.visibility) $(e).style.visibility = '';
  const s = match.sim, rk = match.my ? match.rank() : 0, k = `${rk}|${match.t.toFixed(1)}`; if (k !== lastHud) { lastHud = k; $('rank').textContent = rk ? ORD[rk] : 'Live'; $('clock').textContent = `${match.t.toFixed(1)} s`; $('place').classList.toggle('lead', rk === 1); }
  $('tank').style.transform = `scaleX(${s.G.pump ? s.pump : s.tank})`; $('tank').parentElement.classList.toggle('dry', s.dry); $('heat').style.transform = `scaleX(${s.heat})`;
  if (s.held !== heldShown) { heldShown = s.held; const p = $('prize'), g = $('picon').getContext('2d'); p.disabled = !s.held; g.clearRect(0, 0, 120, 120); if (s.held) icon(g, s.held, 120); $('pname').textContent = s.held ? POWERS[s.held].name : 'Pop a balloon'; p.style.background = s.held ? POWERS[s.held].color : ''; }
  const f = s.fx_, L = $('lens'), c = f.soak > 0 ? 'soak' : f.freeze > 0 ? 'freeze' : f.boo > 0.3 && !match.L.need ? 'boo' : ''; if (L.className !== c) { L.className = c; L.innerHTML = c === 'soak' ? Array.from({ length: 16 }, () => { const z = 30 + Math.random() * 90; return `<i style="left:${Math.random() * 100}%;top:${Math.random() * 85 - 8}%;width:${z}px;height:${z * 1.15}px;animation-delay:${Math.random() * 0.7}s"></i>`; }).join('') : ''; }
}
function hear() {
  const quiet = mode !== 'race';
  for (const e of match.sim.ev) { view.fx(e); if (quiet) continue; e.heat = match.sim.heat; snd.play(e.k, e); if (e.say) say(e.say); if (e.k === 'pop') say(`${POWERS[e.kind].name}: ${POWERS[e.kind].blurb}`); if (e.k === 'goose' && !e.say) say('Not the goose!'); if (e.k === 'boo') say('You woke a ghost!'); if (e.k === 'laugh') say('Wrong mirror!'); if (e.k === 'dry') say('Out of water. Let go to refill.', 1.8); }
  match.sim.ev.length = 0;
  for (const e of match.ev) { view.fx(e); if (quiet) { continue; }
    if (e.k === 'count') { slam(e.n); snd.play('count'); } if (e.k === 'go') { slam('Go!'); snd.play('go'); } if (e.k === 'sent') { const v = match.lanes.find((l) => l.id === e.to); say(e.kind === 'freeze' ? 'You froze everyone!' : v ? `You soaked ${v.n}!` : 'Splash!'); snd.play('sent'); } if (e.k === 'ouch') say(e.kind === 'soak' ? `${e.from} soaked you!` : `${e.from} froze you!`); if (e.k === 'saved') say(`Umbrella! ${e.from} missed you.`); if (e.k === 'out') { snd.play('gong'); if (e.me) slam('Out!'); say(e.me ? 'Last at the gong.' : `${e.n} is out!`, 2.4); } if (e.k === 'home') slam(match.rank() === 1 ? 'Winner!' : 'Home!'); if (e.k === 'done') finish(); }
  match.ev.length = 0;
}

/* ---------- input ---------- */
const lim = () => { inp.x = Math.max(-2.7, Math.min(2.7, inp.x)); inp.y = Math.max(-0.9, Math.min(3.4, inp.y)); }; let finger = null;
cv.addEventListener('pointerdown', (e) => { snd.unlock(); if (mode !== 'race' || paused) return; if (e.pointerType === 'mouse') { if (e.button === 2) return match.power(); if (e.button !== 0) return; const p = view.pick(e.clientX, e.clientY); inp.x = p.x; inp.y = p.y; } else { if (finger !== null) return; finger = e.pointerId; inp.px = e.clientX; inp.py = e.clientY; } inp.fire = true; lim(); try { cv.setPointerCapture(e.pointerId); } catch { /* already gone */ } });
cv.addEventListener('pointermove', (e) => { if (mode !== 'race' || paused) return; if (e.pointerType === 'mouse') { const p = view.pick(e.clientX, e.clientY); inp.x = p.x; inp.y = p.y; } else if (e.pointerId === finger) { const k = view.perPx * 1.35; inp.x += (e.clientX - inp.px) * k; inp.y -= (e.clientY - inp.py) * k; inp.px = e.clientX; inp.py = e.clientY; } lim(); });
for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) cv.addEventListener(t, (e) => { if (e.pointerType === 'mouse' ? e.button <= 0 : e.pointerId === finger) { finger = null; inp.fire = false; } });
cv.addEventListener('contextmenu', (e) => e.preventDefault()); $('prize').addEventListener('pointerdown', (e) => { e.preventDefault(); match.power(); }); $('prize').addEventListener('keydown', (e) => { if (e.key === 'Enter') match.power(); }); $('pause').addEventListener('click', pause);
addEventListener('keydown', (e) => { if (e.target.matches?.('input')) return; if (e.key === 'Escape') { if (mode === 'race') pause(); else if (screen !== 'home') go('back'); return; } if (mode !== 'race' || paused) return; const k = e.key.toLowerCase(); if ([' ', 'arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'w', 'a', 's', 'd'].includes(k)) { keys.add(k); e.preventDefault(); snd.unlock(); } if ((k === 'e' || k === 'shift') && !e.repeat) match.power(); });
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase())); addEventListener('blur', () => { keys.clear(); inp.fire = false; });
function keyAim(dt) { const h = (a, b) => (keys.has(a) || keys.has(b) ? 1 : 0), v = 2.7 * dt; inp.x += (h('arrowright', 'd') - h('arrowleft', 'a')) * v; inp.y += (h('arrowup', 'w') - h('arrowdown', 's')) * v; if (keys.size) lim(); return { x: inp.x, y: inp.y, fire: inp.fire || keys.has(' ') }; }

function go(to) {
  if (to === 'back') to = { map: 'home', shop: shopBack, friends: 'home', brief: 'map', lobby: 'friends', pause: 'resume', result: 'map' }[screen] || 'home';
  if (to === 'home') { leaveRoom(); home(); } if (to === 'map') { if (mode !== 'home') { mode = 'home'; demo(); } map(); } if (to === 'shop') openShop(); if (to === 'friends') friends(); if (to === 'host') enter(newCode()); if (to === 'start') hostStart(); if (to === 'race') { ui.innerHTML = ''; startSolo(); } if (to === 'resume') resume(); if (to === 'next') { lv = LEVELS[LEVELS.indexOf(match.L) + 1].id; brief(); } if (to === 'lobby') lobby();
  if (to === 'quit') { if (ch) { if (match.my && !match.res) match.my.gone = true; lobby(); } else { lv = match.L.id; mode = 'home'; brief(); } } if (to === 'snd') { cycleSound(); for (const b of ui.querySelectorAll('[data-go=snd]')) b.textContent = sndLabel(); }
}
ui.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b || b.disabled) return; snd.unlock(); snd.play('ui'); const d = b.dataset; if (screen === 'map') mapY = ui.firstElementChild.scrollTop;
  if (d.color) { me.color = +d.color; store.save(); for (const q of ui.querySelectorAll('[data-color]')) q.setAttribute('aria-pressed', q === b); demo(); } if (d.lv) { if (screen === 'lobby') { pick.lv = d.lv; ch.set({ pick: { ...pick } }); drawLobby(); } else { lv = d.lv; brief(); } }
  if (d.gun) { me.gun = d.gun; store.save(); if (screen === 'lobby') drawLobby(); else { const x = ui.querySelector('.guns').scrollLeft; mode = ''; brief(); ui.querySelector('.guns').scrollLeft = x; } } if (d.diff) { if (screen === 'lobby') { pick.diff = d.diff; ch.set({ pick: { ...pick } }); drawLobby(); } else { me.diff = d.diff; store.save(); for (const q of ui.querySelectorAll('[data-diff]')) q.setAttribute('aria-pressed', q === b); } } if (d.bots) { pick.bots = d.bots === '1'; ch.set({ pick: { ...pick } }); drawLobby(); }
  if (d.buy) { const isGun = GUNS.some((g) => g.id === d.buy), y = ui.firstElementChild.scrollTop; if (!me.own.includes(d.buy)) { if (store.tickets() < store.cost(d.buy)) return; me.own.push(d.buy); snd.play('buy'); } me[isGun ? 'gun' : 'hat'] = d.buy; store.save(); if (ch) ch.set({ h: me.hat }); shop(); ui.firstElementChild.scrollTop = y; demo(); } if (d.join) enter(d.join); if (d.go) go(d.go);
});
ui.addEventListener('input', (e) => { if (e.target.id === 'name') { me.name = cleanName(e.target.value) === 'Someone' ? '' : cleanName(e.target.value); store.save(); } });

/* ---------- loop ---------- */
let last = 0, poll = 0;
function advance(dt) {
  if (mode === 'home' || mode === 'lobby') { const s = match.sim, w = performance.now() / 1000; match.step(dt, { x: (s.tg?.x || 0) + Math.sin(w * 1.7) * 0.2, y: (s.tg?.y || 1.2) + Math.sin(w * 2.3) * 0.17, fire: match.ph === 'race' && Math.sin(w * 0.8) > -0.75 }); if (match.ph === 'done' && match.sim.t > 0 && (match.idle = (match.idle || 0) + dt) > 3 && mode === 'home') demo(); }
  else if (mode === 'race' && !ch && !view.photo.on) inp.fire = false; // the pictures are still on their way: hold the race
  else if (mode === 'race' && !(paused && !ch) && !(match.ph === 'done')) { const i = paused ? { x: inp.x, y: inp.y, fire: false } : keyAim(dt); match.step(dt, i); const near = match.lanes.some((l) => l.p > 0.8 && !l.out); snd.rush(near ? 1.22 : 1); snd.water(match.sim.firing, match.sim.G.power); }
  hear(); poll -= dt; if (poll <= 0) { poll = 0.25; if (screen === 'friends') listOpen(); if (ch) { if (screen === 'lobby') { drawLobby(); } if (['lobby', 'result', 'shop'].includes(screen)) watchHost(); } if (ch && !ch.up()) { downAt += 0.25; if (downAt === 2.5) say('Connection lost. Reconnecting…', 3); } else downAt = 0; }
}
function frame(now) { requestAnimationFrame(frame); const dt = Math.min(0.1, (now - last) / 1000 || 0.016); last = now; advance(dt); drawHud(dt); view.draw(paused && !ch ? 0 : dt, inp); }
// a hidden tab gets no frames: a solo race waits, a race with friends keeps running
document.addEventListener('visibilitychange', () => { if (document.hidden) { inp.fire = false; snd.hush(true); if (mode === 'race' && !ch && !paused) pause(); } else { snd.hush(false); last = performance.now(); } });
let bgLast = 0; setInterval(() => { if (!document.hidden || !ch) { bgLast = performance.now(); return; } let left = Math.min(3, (performance.now() - bgLast) / 1000); bgLast = performance.now(); while (left > 0) { advance(Math.min(0.25, left)); left -= 0.25; } }, 250);
addEventListener('pagehide', () => { ch?.leave(); }); let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => view?.size(), 120); });

try { await Promise.race([Promise.all([document.fonts.load('40px "Bowlby One"'), document.fonts.load('700 16px Figtree')]), new Promise((r) => setTimeout(r, 2500))]); } catch { /* fallbacks are fine */ }
try { view = new View(cv); home(); requestAnimationFrame(frame); store.sync(() => { if (screen === 'home' && document.activeElement?.id !== 'name') home(); }); window.__derby = { get match() { return match; }, view, inp, go, brief: (id) => { lv = id; mode = ''; brief(); }, me }; }
catch (e) { console.error(e); $('boot').textContent = 'This browser could not start 3D graphics. Try another browser, or turn on hardware acceleration.'; }
