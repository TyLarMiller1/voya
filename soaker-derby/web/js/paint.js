// Everything drawn by hand on a canvas: the ten backdrops, signs, targets and prize icons.
const TAU = Math.PI * 2;
export function canvas(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; }
const rnd = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
const grad = (g, y0, y1, ...st) => { const G = g.createLinearGradient(0, y0, 0, y1); st.forEach(([o, c]) => G.addColorStop(o, c)); return G; };
const sky = (g, w, h, ...st) => { g.fillStyle = grad(g, 0, h, ...st); g.fillRect(0, 0, w, h); };
const disc = (g, x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
const glow = (g, x, y, r, c) => { const G = g.createRadialGradient(x, y, 0, x, y, r); G.addColorStop(0, c); G.addColorStop(1, 'transparent'); g.fillStyle = G; g.fillRect(x - r, y - r, 2 * r, 2 * r); };
const poly = (g, c, ...p) => { g.fillStyle = c; g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); };
const hills = (g, w, h, base, amp, f, ph, c) => { g.fillStyle = c; g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += 8) g.lineTo(x, base + Math.sin(x * f + ph) * amp + Math.sin(x * f * 2.3 + ph * 3) * amp * 0.4); g.lineTo(w, h); g.fill(); };
const stars = (g, w, h, n, s = 5, col = '#fff') => { const r = rnd(s); for (let i = 0; i < n; i++) { g.globalAlpha = 0.25 + r() * 0.75; disc(g, r() * w, r() * h, 0.7 + r() * r() * 3, col); } g.globalAlpha = 1; };
const cloud = (g, x, y, s, c) => { for (const [a, b, r] of [[-60, 6, 34], [-24, -14, 44], [22, -8, 40], [60, 8, 30], [0, 14, 44]]) disc(g, x + a * s, y + b * s, r * s, c); };
const tent = (g, x, y, w, h, a, b) => {
  const n = 8; for (let i = 0; i < n; i++) { const x0 = x - w / 2 + (w * i) / n, x1 = x0 + w / n, m = 0.12 * w; poly(g, i % 2 ? a : b, [x + (x0 - x) * 0.06, y - h], [x + (x1 - x) * 0.06, y - h], [x1, y - h * 0.42], [x0, y - h * 0.42]); poly(g, i % 2 ? a : b, [x0, y - h * 0.43], [x1, y - h * 0.43], [x1 - (x1 - x) * (m / w), y], [x0 - (x0 - x) * (m / w), y]); disc(g, (x0 + x1) / 2, y - h * 0.42, w / n / 2, i % 2 ? a : b); }
  g.strokeStyle = b; g.lineWidth = 4; g.beginPath(); g.moveTo(x, y - h); g.lineTo(x, y - h - 34); g.stroke(); poly(g, a, [x, y - h - 34], [x + 30, y - h - 24], [x, y - h - 14]);
};
const wheel = (g, x, y, r, c, lights) => {
  g.strokeStyle = c; g.lineWidth = 7; g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke(); g.lineWidth = 3; g.beginPath(); g.arc(x, y, r * 0.86, 0, TAU); g.stroke();
  g.lineWidth = 9; g.beginPath(); g.moveTo(x, y); g.lineTo(x - r * 0.55, y + r * 1.5); g.moveTo(x, y); g.lineTo(x + r * 0.55, y + r * 1.5); g.stroke(); g.lineWidth = 3;
  for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU, X = x + Math.cos(a) * r, Y = y + Math.sin(a) * r; g.beginPath(); g.moveTo(x, y); g.lineTo(X, Y); g.stroke(); g.fillStyle = lights[i % lights.length]; g.beginPath(); g.roundRect(X - 14, Y + 4, 28, 22, 8); g.fill(); glow(g, X, Y, 34, lights[i % lights.length] + '88'); disc(g, X, Y, 6, '#fff6d8'); }
  disc(g, x, y, 16, c);
};
const strand = (g, x0, y0, x1, y1, sag, n, cols) => { for (let i = 0; i <= n; i++) { const t = i / n, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t + sag * 4 * t * (1 - t), c = cols[i % cols.length]; glow(g, x, y, 24, c + '77'); disc(g, x, y, 5, c); } };

/** Painted to 2048 x 1024. The middle quarter is what a phone sees, so the story sits there. */
export const BACK = {
  fair(g, w, h) {
    sky(g, w, h, [0, '#1a1147'], [0.45, '#5a2a86'], [0.75, '#d4537e'], [1, '#ffae5c']); stars(g, w, h * 0.5, 160, 7);
    wheel(g, 640, 470, 250, '#2c1457', ['#ffd23e', '#ff5f7e', '#48e0e4']); disc(g, 1420, 190, 62, '#fff0c9'); disc(g, 1398, 178, 56, '#4a2680');
    hills(g, w, h, 760, 26, 0.004, 1, '#3a1a62'); tent(g, 1040, 860, 430, 330, '#e8293f', '#ffe9c4'); tent(g, 1530, 880, 380, 270, '#17a5b8', '#ffe9c4'); tent(g, 330, 880, 380, 250, '#ffb80d', '#e8293f');
    strand(g, 0, 330, 1024, 360, 70, 26, ['#ffe08a', '#ff8d6b', '#8df1ee']); strand(g, 1024, 360, w, 320, 80, 26, ['#ffe08a', '#ff8d6b', '#8df1ee']);
    hills(g, w, h, 890, 12, 0.006, 2, '#25104a');
  },
  pond(g, w, h) {
    sky(g, w, h, [0, '#0f6d8c'], [0.35, '#4cc3bd'], [0.55, '#ffe39b'], [0.56, '#3fb0b5'], [1, '#0b4a68']); disc(g, 1024, 480, 120, '#fff3c4'); glow(g, 1024, 480, 420, '#fff1b088');
    for (const [x, y, s] of [[420, 180, 1.4], [1560, 150, 1.7], [980, 110, 1]]) cloud(g, x, y, s, '#ffffff55'); hills(g, w, 580, 520, 26, 0.006, 0, '#1d7f77'); g.fillStyle = '#2d97a3'; g.fillRect(0, 575, w, h);
    const r = rnd(9); for (let i = 0; i < 150; i++) { const y = 585 + r() * 430; g.fillStyle = i % 3 ? '#ffffff2b' : '#083f5c44'; g.beginPath(); g.ellipse(r() * w, y, 30 + (y - 560) * 0.22, 3 + (y - 560) * 0.012, 0, 0, TAU); g.fill(); }
    for (let i = 0; i < 26; i++) { const x = r() * w, y = 700 + r() * 300, s = 22 + (y - 600) * 0.09; g.fillStyle = '#2f9a53'; g.beginPath(); g.moveTo(x, y); g.ellipse(x, y, s * 1.5, s * 0.5, 0, 0.35, TAU - 0.1); g.fill(); if (i % 3 === 0) for (let k = 0; k < 5; k++) disc(g, x + Math.cos(k * 1.256) * 9, y - 10 + Math.sin(k * 1.256) * 5, 8, '#ff9cc2'); }
    for (let i = 0; i < 90; i++) { const x = i < 45 ? r() * 560 : w - r() * 560, H = 150 + r() * 260; g.strokeStyle = r() > 0.5 ? '#1c6b45' : '#2e8a4f'; g.lineWidth = 6; g.beginPath(); g.moveTo(x, h); g.quadraticCurveTo(x, h - H / 2, x + r() * 50 - 25, h - H); g.stroke(); if (i % 3 === 0) { g.fillStyle = '#7a4326'; g.beginPath(); g.roundRect(x - 8, h - H - 16, 15, 60, 8); g.fill(); } }
  },
  pier(g, w, h) {
    sky(g, w, h, [0, '#16303f'], [0.4, '#3f6f7c'], [0.62, '#a7c4b5'], [1, '#1f5c66']); const r = rnd(4);
    for (let i = 0; i < 34; i++) cloud(g, r() * w, 40 + r() * 270, 1 + r() * 1.7, ['#22404e', '#2d5361', '#1a3441'][i % 3]);
    g.strokeStyle = '#fff7c9'; g.lineJoin = 'round'; for (const [x, s] of [[700, 1], [1480, 0.8]]) { glow(g, x, 330, 240, '#fff3a055'); g.lineWidth = 9 * s; g.beginPath(); g.moveTo(x, 190); g.lineTo(x - 40 * s, 300); g.lineTo(x + 14 * s, 300); g.lineTo(x - 50 * s, 460); g.stroke(); }
    poly(g, '#e9e3d2', [1230, 640], [1300, 640], [1290, 350], [1240, 350]); for (let i = 0; i < 3; i++) poly(g, '#d8383f', [1232 + i * 3, 600 - i * 90], [1298 - i * 3, 600 - i * 90], [1296 - i * 3, 555 - i * 90], [1234 + i * 3, 555 - i * 90]); g.fillStyle = '#22404e'; g.fillRect(1232, 316, 66, 36); glow(g, 1265, 332, 260, '#ffe37a99'); disc(g, 1265, 332, 15, '#fff6cf');
    for (let k = 0; k < 6; k++) { const y = 610 + k * 72, c = ['#2f7d86', '#2a717c', '#23636f', '#1d5663', '#174856', '#123c49'][k]; g.fillStyle = c; g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += 6) g.lineTo(x, y - Math.abs(Math.sin(x * 0.009 + k * 1.7)) * 44); g.lineTo(w, h); g.fill(); g.strokeStyle = '#e9fff755'; g.lineWidth = 6; g.beginPath(); for (let x = 0; x <= w; x += 6) { const Y = y - Math.abs(Math.sin(x * 0.009 + k * 1.7)) * 44; x ? g.lineTo(x, Y) : g.moveTo(x, Y); } g.stroke(); }
  },
  haunt(g, w, h) {
    sky(g, w, h, [0, '#160d3a'], [0.6, '#4b2a7c'], [1, '#7c4a9a']); stars(g, w, 420, 120, 3, '#e9dcff'); glow(g, 1430, 210, 330, '#e8ffb455'); disc(g, 1430, 210, 105, '#f1f7c5'); for (const [x, y, q] of [[1400, 180, 20], [1465, 240, 28], [1450, 160, 11]]) disc(g, x, y, q, '#d8deA0');
    const wall = '#5d4a86', trim = '#3a2a60'; g.fillStyle = wall; g.fillRect(560, 250, 930, 780); for (let y = 270; y < h; y += 30) { g.fillStyle = '#51407a'; g.fillRect(560, y, 930, 4); }
    poly(g, trim, [510, 260], [1540, 260], [1330, 90], [720, 90]); poly(g, trim, [900, 100], [1150, 100], [1025, -40]); g.fillStyle = trim; g.fillRect(545, 250, 26, 780); g.fillRect(1480, 250, 26, 780);
    for (const s of [-1, 1]) { const x = 1024 + s * 800; g.strokeStyle = '#1c1138'; g.lineCap = 'round'; const br = (x0, y0, a, l, t) => { const x1 = x0 + Math.cos(a) * l, y1 = y0 + Math.sin(a) * l; g.lineWidth = t; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); if (t > 4) { br(x1, y1, a - 0.45, l * 0.75, t * 0.66); br(x1, y1, a + 0.4, l * 0.7, t * 0.62); } }; br(x, h, -Math.PI / 2, 240, 46); }
    g.fillStyle = '#1c1138'; for (const [x, y, s] of [[420, 180, 1], [560, 120, 0.7], [1700, 330, 1.1]]) { g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x - 30 * s, y - 34 * s, x - 70 * s, y - 14 * s); g.quadraticCurveTo(x - 36 * s, y - 8 * s, x, y + 16 * s); g.quadraticCurveTo(x + 36 * s, y - 8 * s, x + 70 * s, y - 14 * s); g.quadraticCurveTo(x + 30 * s, y - 34 * s, x, y); g.fill(); }
  },
  orbit(g, w, h) {
    sky(g, w, h, [0, '#060818'], [0.6, '#101c46'], [1, '#1b3a7a']); stars(g, w, h, 420, 11); glow(g, 380, 260, 420, '#7a3fd433'); glow(g, 1650, 160, 380, '#1fc4d633');
    glow(g, 1024, 1700, 1130, '#63c6ff'); disc(g, 1024, 1720, 960, '#1f74c9'); g.save(); g.beginPath(); g.arc(1024, 1720, 960, 0, TAU); g.clip(); const r = rnd(21); for (let i = 0; i < 20; i++) cloud(g, r() * w, 800 + r() * 260, 0.8 + r() * 1.3, i % 2 ? '#3fae6a' : '#4fb873'); for (let i = 0; i < 24; i++) { g.fillStyle = '#ffffffaa'; g.beginPath(); g.ellipse(r() * w, 780 + r() * 260, 50 + r() * 110, 9 + r() * 8, 0, 0, TAU); g.fill(); } g.restore();
    disc(g, 1560, 330, 84, '#f0a35a'); g.strokeStyle = '#ffe0b0'; g.lineWidth = 15; g.beginPath(); g.ellipse(1560, 330, 150, 34, -0.35, -0.2, Math.PI + 0.25); g.stroke(); disc(g, 520, 420, 44, '#c9d3e6'); disc(g, 505, 408, 10, '#a6b2ca'); disc(g, 536, 432, 13, '#a6b2ca');
  },
  volcano(g, w, h) {
    sky(g, w, h, [0, '#2a0b1e'], [0.4, '#8f1f2b'], [0.7, '#ff7b2e'], [1, '#ffd257']); glow(g, 1024, 260, 640, '#ffcf5a99'); const r = rnd(8); for (let i = 0; i < 26; i++) cloud(g, 1024 + (r() - 0.5) * 900, 30 + r() * 170, 0.9 + r() * 1.5, ['#4b1828', '#5f1e2c', '#381020'][i % 3]);
    poly(g, '#5a1d2c', [300, h], [880, 330], [1168, 330], [1760, h]); poly(g, '#7a2a33', [1024, 330], [1168, 330], [1760, h], [1180, h]); poly(g, '#ffb02e', [880, 330], [1168, 330], [1120, 372], [930, 372]);
    g.lineCap = 'round'; for (const [x, d, t] of [[960, -210, 34], [1030, 40, 44], [1110, 260, 30]]) { for (const [c, k] of [['#ff5a1f', 1], ['#ffd34d', 0.45]]) { g.strokeStyle = c; g.lineWidth = t * k; g.beginPath(); g.moveTo(x, 350); g.bezierCurveTo(x + d * 0.1, 520, x + d * 0.8, 620, x + d, h); g.stroke(); } }
    for (let i = 0; i < 80; i++) { const x = 1024 + (r() - 0.5) * 1500, y = r() * 700; glow(g, x, y, 16, '#ffd25a99'); disc(g, x, y, 1.5 + r() * 4, '#fff0ad'); } hills(g, w, h, 940, 26, 0.012, 4, '#2c0d18');
  },
  void(g, w, h) {
    sky(g, w, h, [0, '#0b0420'], [1, '#1c0738']); stars(g, w, h, 460, 31); g.save(); g.translate(1024, 560); g.globalCompositeOperation = 'lighter';
    for (let a = 0; a < 3; a++) for (let i = 0; i < 90; i++) { const t = i / 90, A = a * 2.094 + t * 5.2, R = 110 + t * 860; g.globalAlpha = 0.17 * (1 - t * 0.55); glow(g, Math.cos(A) * R, Math.sin(A) * R * 0.52, 70 + t * 150, ['#ff4fa0', '#7a5bff', '#22d3e8'][a]); } g.restore(); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  },
  reef(g, w, h) {
    sky(g, w, h, [0, '#5fe3df'], [0.4, '#1793b8'], [1, '#0a3569']); g.globalAlpha = 0.16; for (let i = 0; i < 9; i++) poly(g, '#fff', [260 + i * 190, 0], [330 + i * 190, 0], [160 + i * 230, h], [-40 + i * 230, h]); g.globalAlpha = 1; hills(g, w, h, 800, 50, 0.005, 2, '#0f4b7d');
    const r = rnd(12); for (let i = 0; i < 22; i++) { const x = r() * w, y = 960, s = 0.6 + r(), c = ['#ff6f91', '#ffb347', '#c264d9', '#ff5a5f'][i % 4]; g.strokeStyle = c; g.lineCap = 'round'; const b = (X, Y, a, l, t) => { const x1 = X + Math.cos(a) * l, y1 = Y + Math.sin(a) * l; g.lineWidth = t; g.beginPath(); g.moveTo(X, Y); g.lineTo(x1, y1); g.stroke(); if (t > 9) { b(x1, y1, a - 0.5, l * 0.8, t * 0.72); b(x1, y1, a + 0.45, l * 0.8, t * 0.72); } }; b(x, y, -1.57, 60 * s, 24 * s); }
    for (let i = 0; i < 30; i++) { const x = r() * w, y = 200 + r() * 500, s = 10 + r() * 20, d = r() > 0.5 ? 1 : -1, c = ['#ffd23e', '#ff8a5c', '#d9f7ff'][i % 3]; g.fillStyle = c; g.beginPath(); g.ellipse(x, y, s, s * 0.6, 0, 0, TAU); g.fill(); poly(g, c, [x - d * s * 0.8, y], [x - d * s * 1.6, y - s * 0.6], [x - d * s * 1.6, y + s * 0.6]); disc(g, x + d * s * 0.5, y - s * 0.12, s * 0.13, '#123'); } hills(g, w, h, 970, 14, 0.01, 1, '#e8cf94');
  },
  mirror(g, w, h) {
    g.fillStyle = '#ff4f8b'; g.fillRect(0, 0, w, h); g.save(); g.translate(1024, 610); const n = 20; for (let k = 26; k > 0; k--) { const R = 15 * Math.pow(1.19, k), Q = 15 * Math.pow(1.19, k - 1); for (let i = 0; i < n; i++) { const a = (i / n) * TAU + k * 0.12, b = a + TAU / n; g.fillStyle = (i + k) % 2 ? '#ffd02e' : k % 2 ? '#e52f74' : '#f2407f'; g.beginPath(); g.arc(0, 0, R, a, b); g.arc(0, 0, Q, b, a, true); g.fill(); } } g.restore();
    const G = g.createRadialGradient(1024, 610, 60, 1024, 610, 1150); G.addColorStop(0, '#3a0b4acc'); G.addColorStop(0.35, '#3a0b4a55'); G.addColorStop(1, '#3a0b4a99'); g.fillStyle = G; g.fillRect(0, 0, w, h);
  },
  grand(g, w, h) {
    const n = 34; for (let i = 0; i < n; i++) { const x = (i / n) * w, G = g.createLinearGradient(x, 0, x + w / n, 0); G.addColorStop(0, '#5c0716'); G.addColorStop(0.45, '#d3203c'); G.addColorStop(0.7, '#a8142c'); G.addColorStop(1, '#4a0512'); g.fillStyle = G; g.fillRect(x, 0, w / n + 1, h); }
    for (let k = 0; k < 9; k++) { const x = k * 256; g.fillStyle = '#e0a21c'; g.beginPath(); g.moveTo(x - 128, 0); g.quadraticCurveTo(x, 330, x + 128, 0); g.fill(); g.fillStyle = '#b3172f'; g.beginPath(); g.moveTo(x - 118, 0); g.quadraticCurveTo(x, 290, x + 118, 0); g.fill(); }
    g.globalCompositeOperation = 'lighter'; for (const [x, a] of [[500, 0.35], [1550, -0.35], [1024, 0]]) { g.save(); g.translate(x, -60); g.rotate(-a); g.fillStyle = grad(g, 0, h * 1.1, [0, '#ffe9a855'], [1, '#ffe9a800']); g.beginPath(); g.moveTo(-26, 0); g.lineTo(26, 0); g.lineTo(290, h * 1.2); g.lineTo(-290, h * 1.2); g.fill(); g.restore(); } g.globalCompositeOperation = 'source-over';
    const r = rnd(5); for (let i = 0; i < 130; i++) { g.save(); g.translate(r() * w, 260 + r() * 760); g.rotate(r() * 6); g.fillStyle = ['#ffd23e', '#fff1c9', '#ff7a8f', '#48e0e4'][i % 4]; g.fillRect(-6, -3, 12, 6); g.restore(); }
  },
};

/** The look of each booth: frame colours, light and fog. */
export const THEME = {
  derby: { a: '#b3201a', b: '#f3e3bd', wood: '#8a4a22', trim: '#e0a030', hemi: ['#fff1dc', '#7a5a48', 2.0], key: ['#ffe0b0', 2.4], bulb: '#ffe2a0', shelf: '#120a08' },
  fair: { a: '#e8293f', b: '#fff1d6', wood: '#9c4f2c', trim: '#ffb80d', hemi: ['#ffe9f2', '#7a4a8a', 1.7], key: ['#ffd9a0', 2.2], bulb: '#ffe28a', shelf: '#7d2748' },
  pond: { a: '#1597a5', b: '#fff6d8', wood: '#8a5a34', trim: '#ffcf3a', hemi: ['#f2ffff', '#3c8f8f', 1.9], key: ['#fff0c0', 2.2], bulb: '#fff2ae', shelf: '#0e5f70' },
  pier: { a: '#23576b', b: '#f3ead2', wood: '#8b8577', trim: '#e3553e', hemi: ['#d9f1f5', '#345a62', 1.7], key: ['#e8fff4', 1.8], bulb: '#ffd98a', shelf: '#1b4453' },
  haunt: { a: '#4a2b78', b: '#a5e05a', wood: '#4a3558', trim: '#a5e05a', hemi: ['#cbb8ff', '#3a2560', 1.6], key: ['#d9d0ff', 1.6], bulb: '#c8ff7a', shelf: '#2a1a4a' },
  orbit: { a: '#e9eef8', b: '#ff6a3d', wood: '#a9b4c8', trim: '#40d5ff', hemi: ['#dfeaff', '#24356e', 1.6], key: ['#ffffff', 2.4], bulb: '#8fe9ff', shelf: '#33477f' },
  volcano: { a: '#3b1420', b: '#ff8a1f', wood: '#5a2b28', trim: '#ffd23e', hemi: ['#ffdcb0', '#8a2a20', 1.7], key: ['#ffc070', 2.4], bulb: '#ffc43a', shelf: '#4a1722' },
  void: { a: '#5b2bd0', b: '#ff5fb0', wood: '#4a3a86', trim: '#30e3e8', hemi: ['#e2d4ff', '#3a1a70', 1.6], key: ['#ffd0f0', 2.0], bulb: '#ff9ad6', shelf: '#2f1a68' },
  reef: { a: '#ff6f6a', b: '#fff4dc', wood: '#c58a5a', trim: '#ffd23e', hemi: ['#e0ffff', '#1d6f98', 1.8], key: ['#d8ffff', 2.0], bulb: '#fff3a8', shelf: '#0d4f7c' },
  mirror: { a: '#6a1f9a', b: '#ffd02e', wood: '#7a2a6a', trim: '#3fe0d0', hemi: ['#fff0fb', '#8a3a7a', 1.7], key: ['#fff0c8', 2.2], bulb: '#fff08a', shelf: '#4a1270' },
  grand: { a: '#e8b32a', b: '#a8142c', wood: '#7a3a1a', trim: '#ffe08a', hemi: ['#fff0d0', '#8a2a2a', 1.6], key: ['#ffe2a0', 2.6], bulb: '#fff0a0', shelf: '#6a0f20' },
};

const FACE = '"Bowlby One", "Arial Black", sans-serif';
export const signCanvas = (text, T, w = 1024, h = 168) => canvas(w, h, (g) => {
  g.fillStyle = T.a; g.fillRect(0, 0, w, h); g.fillStyle = '#00000026'; g.fillRect(0, h * 0.72, w, h); g.strokeStyle = T.trim; g.lineWidth = 9; g.strokeRect(11, 11, w - 22, h - 22);
  let s = 96; do { g.font = `${s}px ${FACE}`; s -= 4; } while (g.measureText(text).width > w - 110); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; const light = parseInt(T.a.slice(1, 3), 16) * 0.3 + parseInt(T.a.slice(3, 5), 16) * 0.59 + parseInt(T.a.slice(5, 7), 16) * 0.11 > 150;
  g.fillStyle = '#0006'; g.fillText(text, w / 2 + 4, h / 2 + 11); g.fillStyle = light ? '#33104a' : '#fff8e2'; g.fillText(text, w / 2, h / 2 + 4);
});
export const lanePlate = (name, color, mine) => canvas(1024, 40, (g, w, h) => { g.fillStyle = color; g.fillRect(0, 0, w, h); g.fillStyle = '#ffffff30'; g.fillRect(0, 0, w, 8); g.fillStyle = '#00000030'; g.fillRect(0, h - 7, w, 7); if (mine) { g.fillStyle = '#ffffff44'; for (let x = 0; x < w; x += 44) poly(g, '#ffffff33', [x, h], [x + 18, h], [x + 38, 0], [x + 20, 0]); } });
export const nameTag = (name, color, mine) => canvas(320, 56, (g, w, h) => { g.font = `30px ${FACE}`; const t = mine ? 'You' : name, W = Math.min(w - 4, g.measureText(t).width + 34), x0 = w - W - 2; g.canvas.tagW = W; g.fillStyle = mine ? '#fff' : '#1d0d33e6'; g.beginPath(); g.roundRect(x0, 4, W, h - 8, 24); g.fill(); g.fillStyle = mine ? '#1d0d33' : '#fff'; g.textBaseline = 'middle'; g.fillText(t, x0 + 17, h / 2 + 2, w - 40); });

export const targetCanvas = (accent = '#e8293f') => canvas(256, 256, (g) => {
  [[126, '#fff8e6'], [122, accent], [93, '#fff8e6'], [90, '#fff8e6'], [72 * 1.28, accent]].slice(0, 2).forEach(([r, c]) => disc(g, 128, 128, r, c));
  disc(g, 128, 128, 90, '#fff8e6'); disc(g, 128, 128, 72, accent); disc(g, 128, 128, 50, '#ffd02e'); disc(g, 128, 128, 20, accent); g.fillStyle = '#ffffff30'; g.beginPath(); g.ellipse(94, 74, 62, 26, -0.7, 0, TAU); g.fill();
});
export const clownCanvas = () => canvas(256, 256, (g) => { disc(g, 128, 128, 126, '#fff3e0'); for (const x of [84, 172]) { poly(g, '#19b5c9', [x, 40], [x + 22, 92], [x, 140], [x - 22, 92]); disc(g, x, 92, 15, '#1d0d33'); disc(g, x + 5, 87, 5, '#fff'); } disc(g, 128, 126, 27, '#e8293f'); disc(g, 119, 117, 8, '#ffffff88'); g.fillStyle = '#e8293f'; g.beginPath(); g.arc(128, 150, 74, 0.15, Math.PI - 0.15); g.fill(); g.fillStyle = '#5a0a20'; g.beginPath(); g.arc(128, 160, 50, 0.1, Math.PI - 0.1); g.fill(); g.fillStyle = '#fff'; g.fillRect(88, 164, 80, 13); });

/** Prize icons on a 100 x 100 grid, used on balloons and in the HUD. */
export function icon(g, k, s = 100) {
  g.save(); g.scale(s / 100, s / 100); g.lineCap = g.lineJoin = 'round'; g.fillStyle = g.strokeStyle = '#fff';
  if (k === 'turbo') poly(g, '#fff', [58, 8], [22, 56], [46, 56], [38, 92], [78, 40], [53, 40]);
  if (k === 'soak') { g.beginPath(); g.moveTo(50, 8); g.bezierCurveTo(60, 34, 82, 48, 82, 66); g.bezierCurveTo(82, 98, 18, 98, 18, 66); g.bezierCurveTo(18, 48, 40, 34, 50, 8); g.fill(); g.strokeStyle = '#2f9bff'; g.lineWidth = 7; g.beginPath(); g.arc(50, 65, 19, 0.4, 1.7); g.stroke(); }
  if (k === 'freeze') { g.lineWidth = 8; for (let i = 0; i < 6; i++) { g.save(); g.translate(50, 50); g.rotate((i * Math.PI) / 3); g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -40); g.moveTo(-12, -34); g.lineTo(0, -22); g.lineTo(12, -34); g.stroke(); g.restore(); } }
  if (k === 'big') { disc(g, 50, 50, 42, '#fff'); disc(g, 50, 50, 30, '#e8293f'); disc(g, 50, 50, 18, '#fff'); disc(g, 50, 50, 8, '#e8293f'); }
  if (k === 'over') { g.lineWidth = 9; g.beginPath(); g.arc(50, 56, 36, Math.PI * 0.85, Math.PI * 2.15); g.stroke(); g.beginPath(); g.moveTo(50, 56); g.lineTo(73, 33); g.stroke(); disc(g, 50, 56, 9, '#fff'); }
  if (k === 'shield') { g.beginPath(); g.arc(50, 50, 40, Math.PI, 0); g.quadraticCurveTo(77, 38, 64, 50); g.quadraticCurveTo(50, 38, 36, 50); g.quadraticCurveTo(23, 38, 10, 50); g.fill(); g.lineWidth = 7; g.beginPath(); g.moveTo(50, 44); g.lineTo(50, 80); g.arc(60, 80, 10, Math.PI, 0, true); g.stroke(); }
  g.restore();
}
