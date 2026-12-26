// The little that is drawn by hand on a canvas: name tags and prize icons.
const TAU = Math.PI * 2, FACE = '"Bowlby One", "Arial Black", sans-serif';
export function canvas(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; }
const disc = (g, x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
const poly = (g, c, ...p) => { g.fillStyle = c; g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); };

export const nameTag = (name, color, mine) => canvas(320, 56, (g, w, h) => { g.font = `30px ${FACE}`; const t = mine ? 'You' : name, W = Math.min(w - 4, g.measureText(t).width + 34), x0 = w - W - 2; g.canvas.tagW = W; g.fillStyle = mine ? '#fff' : '#1d0d33e6'; g.beginPath(); g.roundRect(x0, 4, W, h - 8, 24); g.fill(); g.fillStyle = mine ? '#1d0d33' : '#fff'; g.textBaseline = 'middle'; g.fillText(t, x0 + 17, h / 2 + 2, w - 40); });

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
