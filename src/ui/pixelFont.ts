/**
 * "DL Pixel": a 5x7 bitmap font drawn as text below and turned into a real
 * TrueType font at startup (no font files, no network). One font pixel is
 * 100 units on a 1000-unit em, so at `font-size: calc(var(--u) * 10)` one
 * font pixel is exactly one 320x240 game pixel and HUD text sits on the same
 * chunky grid as the 3D image.
 *
 * Each glyph is 7 rows above the baseline plus up to 2 descender rows, 5
 * columns wide (6 for dashes that must join), advance 6. '#' = ink.
 * Characters not listed here fall back to the next font in the CSS stack.
 */

const G: Record<string, string> = {
  ' ': '',
  '!': '..#.. ..#.. ..#.. ..#.. ..#.. ..... ..#..',
  '"': '.#.#. .#.#. .#.#.',
  '#': '.#.#. .#.#. ##### .#.#. ##### .#.#. .#.#.',
  $: '..#.. .#### #.#.. .###. ..#.# ####. ..#..',
  '%': '##... ##..# ...#. ..#.. .#... #..## ...##',
  '&': '.##.. #..#. #.#.. .#... #.#.# #..#. .##.#',
  "'": '..#.. ..#.. .#...',
  '(': '...#. ..#.. .#... .#... .#... ..#.. ...#.',
  ')': '.#... ..#.. ...#. ...#. ...#. ..#.. .#...',
  '*': '..... ..#.. #.#.# .###. #.#.# ..#.. .....',
  '+': '..... ..#.. ..#.. ##### ..#.. ..#.. .....',
  ',': '..... ..... ..... ..... ..... .##.. .##.. ..#.. .#...',
  '-': '..... ..... ..... .###. ..... ..... .....',
  '.': '..... ..... ..... ..... ..... .##.. .##..',
  '/': '..... ....# ...#. ..#.. .#... #.... .....',
  '0': '.###. #...# #..## #.#.# ##..# #...# .###.',
  '1': '..#.. .##.. ..#.. ..#.. ..#.. ..#.. .###.',
  '2': '.###. #...# ....# ...#. ..#.. .#... #####',
  '3': '##### ...#. ..#.. ...#. ....# #...# .###.',
  '4': '...#. ..##. .#.#. #..#. ##### ...#. ...#.',
  '5': '##### #.... ####. ....# ....# #...# .###.',
  '6': '..##. .#... #.... ####. #...# #...# .###.',
  '7': '##### ....# ...#. ..#.. .#... .#... .#...',
  '8': '.###. #...# #...# .###. #...# #...# .###.',
  '9': '.###. #...# #...# .#### ....# ...#. .##..',
  ':': '..... .##.. .##.. ..... .##.. .##.. .....',
  ';': '..... .##.. .##.. ..... .##.. .##.. ..#.. .#...',
  '<': '...#. ..#.. .#... #.... .#... ..#.. ...#.',
  '=': '..... ..... ##### ..... ##### ..... .....',
  '>': '.#... ..#.. ...#. ....# ...#. ..#.. .#...',
  '?': '.###. #...# ....# ...#. ..#.. ..... ..#..',
  '@': '.###. #...# ....# .##.# #.#.# #.#.# .###.',
  A: '.###. #...# #...# ##### #...# #...# #...#',
  B: '####. #...# #...# ####. #...# #...# ####.',
  C: '.###. #...# #.... #.... #.... #...# .###.',
  D: '###.. #..#. #...# #...# #...# #..#. ###..',
  E: '##### #.... #.... ####. #.... #.... #####',
  F: '##### #.... #.... ####. #.... #.... #....',
  G: '.###. #...# #.... #.### #...# #...# .####',
  H: '#...# #...# #...# ##### #...# #...# #...#',
  I: '.###. ..#.. ..#.. ..#.. ..#.. ..#.. .###.',
  J: '..### ...#. ...#. ...#. ...#. #..#. .##..',
  K: '#...# #..#. #.#.. ##... #.#.. #..#. #...#',
  L: '#.... #.... #.... #.... #.... #.... #####',
  M: '#...# ##.## #.#.# #.#.# #...# #...# #...#',
  N: '#...# #...# ##..# #.#.# #..## #...# #...#',
  O: '.###. #...# #...# #...# #...# #...# .###.',
  P: '####. #...# #...# ####. #.... #.... #....',
  Q: '.###. #...# #...# #...# #.#.# #..#. .##.#',
  R: '####. #...# #...# ####. #.#.. #..#. #...#',
  S: '.#### #.... #.... .###. ....# ....# ####.',
  T: '##### ..#.. ..#.. ..#.. ..#.. ..#.. ..#..',
  U: '#...# #...# #...# #...# #...# #...# .###.',
  V: '#...# #...# #...# #...# #...# .#.#. ..#..',
  W: '#...# #...# #...# #.#.# #.#.# #.#.# .#.#.',
  X: '#...# #...# .#.#. ..#.. .#.#. #...# #...#',
  Y: '#...# #...# #...# .#.#. ..#.. ..#.. ..#..',
  Z: '##### ....# ...#. ..#.. .#... #.... #####',
  '[': '.###. .#... .#... .#... .#... .#... .###.',
  '\\': '..... #.... .#... ..#.. ...#. ....# .....',
  ']': '.###. ...#. ...#. ...#. ...#. ...#. .###.',
  '^': '..#.. .#.#. #...#',
  _: '..... ..... ..... ..... ..... ..... ..... #####',
  '`': '.#... ..#..',
  a: '..... ..... .###. ....# .#### #...# .####',
  b: '#.... #.... #.##. ##..# #...# #...# ####.',
  c: '..... ..... .###. #.... #.... #...# .###.',
  d: '....# ....# .##.# #..## #...# #...# .####',
  e: '..... ..... .###. #...# ##### #.... .###.',
  f: '..##. .#..# .#... ###.. .#... .#... .#...',
  g: '..... ..... .#### #...# #...# #...# .#### ....# .###.',
  h: '#.... #.... #.##. ##..# #...# #...# #...#',
  i: '..#.. ..... .##.. ..#.. ..#.. ..#.. .###.',
  j: '...#. ..... ..##. ...#. ...#. ...#. ...#. #..#. .##..',
  k: '#.... #.... #..#. #.#.. ##... #.#.. #..#.',
  l: '.##.. ..#.. ..#.. ..#.. ..#.. ..#.. .###.',
  m: '..... ..... ##.#. #.#.# #.#.# #...# #...#',
  n: '..... ..... #.##. ##..# #...# #...# #...#',
  o: '..... ..... .###. #...# #...# #...# .###.',
  p: '..... ..... ####. #...# #...# #...# ####. #.... #....',
  q: '..... ..... .#### #...# #...# #...# .#### ....# ....#',
  r: '..... ..... #.##. ##..# #.... #.... #....',
  s: '..... ..... .###. #.... .###. ....# ####.',
  t: '.#... .#... ###.. .#... .#... .#..# ..##.',
  u: '..... ..... #...# #...# #...# #..## .##.#',
  v: '..... ..... #...# #...# #...# .#.#. ..#..',
  w: '..... ..... #...# #...# #.#.# #.#.# .#.#.',
  x: '..... ..... #...# .#.#. ..#.. .#.#. #...#',
  y: '..... ..... #...# #...# #...# #...# .#### ....# .###.',
  z: '..... ..... ##### ...#. ..#.. .#... #####',
  '{': '...#. ..#.. ..#.. .#... ..#.. ..#.. ...#.',
  '|': '..#.. ..#.. ..#.. ..#.. ..#.. ..#.. ..#..',
  '}': '.#... ..#.. ..#.. ...#. ..#.. ..#.. .#...',
  '~': '..... ..... .#... #.#.# ...#. ..... .....',
  // typography from script.md and the UI
  '—': '...... ...... ...... ###### ...... ...... ......', // em dash: joins across cells
  '–': '..... ..... ..... ##### ..... ..... .....', // en dash
  '·': '..... ..... ..... ..#.. ..... ..... .....', // middle dot
  '›': '..... .#... ..#.. ...#. ..#.. .#... .....', // menu path separator
  '…': '..... ..... ..... ..... ..... ..... #.#.#', // ellipsis
  '‘': '..#.. .#... .#...',
  '’': '..#.. ..#.. .#...',
  '“': '.#.#. #.#.. #.#..',
  '”': '.#.#. .#.#. #.#..',
  'é': '...#. ..#.. .###. #...# ##### #.... .###.',
  '°': '.##.. #..#. .##..',
  // VCR on-screen display and UI glyphs
  '▶': '#.... ##... ###.. ####. ###.. ##... #....', // play
  '◀': '....# ...## ..### .#### ..### ...## ....#', // selection marker
  '❚': '.##.. .##.. .##.. .##.. .##.. .##.. .##..', // heavy bar
  '‖': '##.## ##.## ##.## ##.## ##.## ##.## ##.##', // pause
  '■': '..... ##### ##### ##### ##### ##### .....', // stop / record block
  '●': '..... .###. ##### ##### ##### .###. .....', // record dot
  '▸': '..... .#... .##.. .###. .##.. .#... .....', // small marker
  '✕': '..... #...# .#.#. ..#.. .#.#. #...# .....', // gamepad cross
  '○': '..... .###. #...# #...# #...# .###. .....', // gamepad circle
  '△': '..... ..#.. .#.#. .#.#. #...# ##### .....', // gamepad triangle
  '□': '..... ##### #...# #...# #...# ##### .....', // gamepad square
  '▲': '..... ..... ..#.. .###. ##### ..... .....', // up (stick, more above)
  '▼': '..... ..... ##### .###. ..#.. ..... .....', // down (stick, more below)
};

const PX = 100; // font units per pixel
const ADVANCE = 6 * PX;
const ASCENT = 8 * PX;
const DESCENT = 2 * PX;
export const PIXEL_FONT_FAMILY = 'DL Pixel';

interface Glyph {
  code: number;
  contours: number[][]; // flat [x,y,x,y,...] rectangles (4 points each)
  xMin: number;
  yMin: number;
  xMax: number;
  yMax: number;
}

/** Ink rows -> rectangles (horizontal runs, merged downward when identical). */
function buildGlyph(code: number, src: string): Glyph {
  const rows = src ? src.split(' ') : [];
  const rects: { x0: number; x1: number; r0: number; r1: number }[] = [];
  const open = new Map<string, { x0: number; x1: number; r0: number; r1: number }>();
  rows.forEach((row, r) => {
    const seen = new Set<string>();
    let x = 0;
    while (x < row.length) {
      if (row[x] !== '#') {
        x++;
        continue;
      }
      const s = x;
      while (x < row.length && row[x] === '#') x++;
      const key = `${s},${x}`;
      seen.add(key);
      const prev = open.get(key);
      if (prev && prev.r1 === r - 1) prev.r1 = r;
      else {
        const rect = { x0: s, x1: x, r0: r, r1: r };
        rects.push(rect);
        open.set(key, rect);
      }
    }
    for (const k of [...open.keys()]) if (!seen.has(k)) open.delete(k);
  });
  const contours: number[][] = [];
  let xMin = 1e9, yMin = 1e9, xMax = -1e9, yMax = -1e9;
  for (const q of rects) {
    // row 0 is the top cap row (y 600..700); row 6 sits on the baseline; 7-8 descend.
    const X0 = q.x0 * PX, X1 = q.x1 * PX;
    const Y1 = (7 - q.r0) * PX, Y0 = (6 - q.r1) * PX;
    contours.push([X0, Y0, X0, Y1, X1, Y1, X1, Y0]); // clockwise = filled
    xMin = Math.min(xMin, X0); xMax = Math.max(xMax, X1);
    yMin = Math.min(yMin, Y0); yMax = Math.max(yMax, Y1);
  }
  if (!contours.length) xMin = yMin = xMax = yMax = 0;
  return { code, contours, xMin, yMin, xMax, yMax };
}

class Buf {
  private bytes: number[] = [];
  u8(v: number) { this.bytes.push(v & 255); return this; }
  u16(v: number) { return this.u8(v >> 8).u8(v); }
  i16(v: number) { return this.u16(v < 0 ? v + 65536 : v); }
  u32(v: number) { return this.u16((v >>> 16) & 0xffff).u16(v & 0xffff); }
  tag(s: string) { for (const c of s) this.u8(c.charCodeAt(0)); return this; }
  pad4() { while (this.bytes.length % 4) this.u8(0); return this; }
  get length() { return this.bytes.length; }
  out(): Uint8Array { return Uint8Array.from(this.bytes); }
}

function checksum(b: Uint8Array): number {
  let sum = 0;
  for (let i = 0; i < b.length; i += 4) sum = (sum + (((b[i] << 24) | ((b[i + 1] ?? 0) << 16) | ((b[i + 2] ?? 0) << 8) | (b[i + 3] ?? 0)) >>> 0)) >>> 0;
  return sum;
}

/** Builds the TTF. Exported so tests or tools can inspect it. */
export function buildPixelFont(): ArrayBuffer {
  const chars = Object.keys(G).map((c) => c.codePointAt(0)!).sort((a, b) => a - b);
  const glyphs: Glyph[] = [buildGlyph(0, ''), ...chars.map((c) => buildGlyph(c, G[String.fromCodePoint(c)]))];
  const n = glyphs.length;

  // glyf + loca (long offsets)
  const glyf = new Buf();
  const loca: number[] = [];
  let maxPoints = 0, maxContours = 0;
  for (const g of glyphs) {
    loca.push(glyf.length);
    if (!g.contours.length) continue;
    glyf.i16(g.contours.length).i16(g.xMin).i16(g.yMin).i16(g.xMax).i16(g.yMax);
    g.contours.forEach((_, i) => glyf.u16(i * 4 + 3));
    glyf.u16(0); // no instructions
    const pts = g.contours.length * 4;
    maxPoints = Math.max(maxPoints, pts);
    maxContours = Math.max(maxContours, g.contours.length);
    for (let i = 0; i < pts; i++) glyf.u8(1); // on-curve, full int16 coords
    let px = 0, py = 0;
    const flat = g.contours.flat();
    for (let i = 0; i < flat.length; i += 2) { glyf.i16(flat[i] - px); px = flat[i]; }
    for (let i = 1; i < flat.length; i += 2) { glyf.i16(flat[i] - py); py = flat[i]; }
    glyf.pad4();
  }
  loca.push(glyf.length);
  const locaB = new Buf();
  for (const o of loca) locaB.u32(o);

  const ink = glyphs.filter((g) => g.contours.length);
  const bbox = {
    xMin: Math.min(...ink.map((g) => g.xMin)), yMin: Math.min(...ink.map((g) => g.yMin)),
    xMax: Math.max(...ink.map((g) => g.xMax)), yMax: Math.max(...ink.map((g) => g.yMax)),
  };

  const head = new Buf()
    .u32(0x00010000).u32(0x00010000).u32(0) // version, revision, checkSumAdjustment (patched below)
    .u32(0x5f0f3cf5).u16(0x0001).u16(1000)
    .u32(0).u32(0).u32(0).u32(0) // created, modified
    .i16(bbox.xMin).i16(bbox.yMin).i16(bbox.xMax).i16(bbox.yMax)
    .u16(0).u16(6).i16(2).i16(1).i16(0);

  const hhea = new Buf()
    .u32(0x00010000).i16(ASCENT).i16(-DESCENT).i16(0).u16(ADVANCE)
    .i16(0).i16(0).i16(bbox.xMax).i16(1).i16(0).i16(0)
    .i16(0).i16(0).i16(0).i16(0).i16(0).u16(n);

  const hmtx = new Buf();
  for (const g of glyphs) hmtx.u16(ADVANCE).i16(g.contours.length ? g.xMin : 0);

  const maxp = new Buf().u32(0x00010000).u16(n).u16(maxPoints).u16(maxContours)
    .u16(0).u16(0).u16(2).u16(0).u16(0).u16(0).u16(0).u16(0).u16(0).u16(0).u16(0);

  // cmap format 4, consecutive codes with consecutive glyph ids share a segment
  const segs: { start: number; end: number; delta: number }[] = [];
  chars.forEach((c, i) => {
    const gid = i + 1;
    const last = segs[segs.length - 1];
    if (last && c === last.end + 1 && gid - c === last.delta) last.end = c;
    else segs.push({ start: c, end: c, delta: gid - c });
  });
  segs.push({ start: 0xffff, end: 0xffff, delta: 1 });
  const segX2 = segs.length * 2;
  const sr = 2 * 2 ** Math.floor(Math.log2(segs.length));
  const sub = new Buf().u16(4).u16(16 + segs.length * 8).u16(0).u16(segX2).u16(sr).u16(Math.log2(sr / 2)).u16(segX2 - sr);
  segs.forEach((s) => sub.u16(s.end));
  sub.u16(0);
  segs.forEach((s) => sub.u16(s.start));
  segs.forEach((s) => sub.u16((s.delta + 65536) % 65536));
  segs.forEach(() => sub.u16(0));
  const cmap = new Buf().u16(0).u16(1).u16(3).u16(1).u32(12);
  for (const b of sub.out()) cmap.u8(b);

  const names: [number, string][] = [[1, PIXEL_FONT_FAMILY], [2, 'Regular'], [3, 'DLPixel-1.0'], [4, PIXEL_FONT_FAMILY], [5, 'Version 1.0'], [6, 'DLPixel-Regular']];
  const name = new Buf().u16(0).u16(names.length).u16(6 + names.length * 12);
  let off = 0;
  for (const [id, s] of names) { name.u16(3).u16(1).u16(0x409).u16(id).u16(s.length * 2).u16(off); off += s.length * 2; }
  for (const [, s] of names) for (const ch of s) name.u16(ch.charCodeAt(0));

  const post = new Buf().u32(0x00030000).u32(0).i16(-100).i16(100).u32(1).u32(0).u32(0).u32(0).u32(0);

  const os2 = new Buf()
    .u16(4).i16(ADVANCE).u16(400).u16(5).u16(0)
    .i16(500).i16(500).i16(0).i16(100).i16(500).i16(500).i16(0).i16(400).i16(PX).i16(3 * PX)
    .i16(0);
  [2, 0, 5, 9, 0, 0, 0, 0, 0, 0].forEach((v) => os2.u8(v)); // panose: monospaced
  os2.u32(0b11).u32(0).u32(0).u32(0).tag('NONE').u16(0x40)
    .u16(Math.min(chars[0], 0xffff)).u16(Math.min(chars[chars.length - 1], 0xffff))
    .i16(ASCENT).i16(-DESCENT).i16(0).u16(ASCENT).u16(DESCENT)
    .u32(1).u32(0).i16(5 * PX).i16(7 * PX).u16(0).u16(32).u16(1);

  const tables: [string, Uint8Array][] = [
    ['OS/2', os2.out()], ['cmap', cmap.out()], ['glyf', glyf.out()], ['head', head.out()], ['hhea', hhea.out()],
    ['hmtx', hmtx.out()], ['loca', locaB.out()], ['maxp', maxp.out()], ['name', name.out()], ['post', post.out()],
  ];
  const nt = tables.length;
  const tsr = 16 * 2 ** Math.floor(Math.log2(nt));
  const dir = new Buf().u32(0x00010000).u16(nt).u16(tsr).u16(Math.log2(tsr / 16)).u16(nt * 16 - tsr);
  let offset = 12 + nt * 16;
  const offsets: number[] = [];
  for (const [tag, data] of tables) {
    offsets.push(offset);
    dir.tag(tag).u32(checksum(data)).u32(offset).u32(data.length);
    offset += Math.ceil(data.length / 4) * 4;
  }
  const font = new Uint8Array(offset);
  font.set(dir.out(), 0);
  tables.forEach(([, data], i) => font.set(data, offsets[i]));
  const headAt = offsets[tables.findIndex(([t]) => t === 'head')];
  const adj = (0xb1b0afba - checksum(font)) >>> 0;
  new DataView(font.buffer).setUint32(headAt + 8, adj);
  return font.buffer;
}

let loading: Promise<boolean> | null = null;

/** Registers the font with the document once. Resolves false (fallback fonts) on failure. */
export function loadPixelFont(): Promise<boolean> {
  if (!loading) {
    loading = (async () => {
      try {
        const face = new FontFace(PIXEL_FONT_FAMILY, buildPixelFont(), { style: 'normal', weight: '400' });
        await face.load();
        document.fonts.add(face);
        document.documentElement.classList.add('pixel-font');
        return true;
      } catch (err) {
        console.warn('[hud] pixel font could not be built, using fallback monospace', err);
        return false;
      }
    })();
  }
  return loading;
}
