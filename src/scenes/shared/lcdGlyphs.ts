/**
 * The 3x5 pixel font of Leah's phone's LCD (rows top to bottom, 3 bits each, the high bit on the
 * left): capitals, digits and the punctuation the phone shows. The same table as 1.2's text screen
 * (shop/phoneScreen.ts draws Peter's text with it), so every page of her phone is set in one face.
 * `drawLcdText` puts a string on a 2D canvas, one canvas pixel per LCD dot (nothing per frame:
 * pages are redrawn only when they change). Unreal: a bitmap font asset (F_PhoneLCD, 3x5 cells).
 */
export const LCD_GLYPHS: Readonly<Record<string, readonly number[]>> = {
  A: [2, 5, 7, 5, 5], B: [6, 5, 6, 5, 6], C: [3, 4, 4, 4, 3], D: [6, 5, 5, 5, 6], E: [7, 4, 6, 4, 7],
  F: [7, 4, 6, 4, 4], G: [3, 4, 5, 5, 3], H: [5, 5, 7, 5, 5], I: [7, 2, 2, 2, 7], J: [1, 1, 1, 5, 2],
  K: [5, 5, 6, 5, 5], L: [4, 4, 4, 4, 7], M: [5, 7, 7, 5, 5], N: [6, 5, 5, 5, 5], O: [2, 5, 5, 5, 2],
  P: [6, 5, 6, 4, 4], Q: [2, 5, 5, 6, 3], R: [6, 5, 6, 5, 5], S: [3, 4, 2, 1, 6], T: [7, 2, 2, 2, 2],
  U: [5, 5, 5, 5, 7], V: [5, 5, 5, 5, 2], W: [5, 5, 7, 7, 5], X: [5, 5, 2, 5, 5], Y: [5, 5, 2, 2, 2],
  Z: [7, 1, 2, 4, 7],
  '0': [7, 5, 5, 5, 7], '1': [2, 6, 2, 2, 7], '2': [6, 1, 2, 4, 7], '3': [6, 1, 2, 1, 6], '4': [5, 5, 7, 1, 1],
  '5': [7, 4, 6, 1, 6], '6': [3, 4, 7, 5, 7], '7': [7, 1, 2, 2, 2], '8': [7, 5, 7, 5, 7], '9': [7, 5, 7, 1, 6],
  "'": [2, 2, 0, 0, 0], ',': [0, 0, 0, 2, 4], '.': [0, 0, 0, 0, 2], '!': [2, 2, 2, 0, 2], '?': [6, 1, 2, 0, 2],
  ':': [0, 2, 0, 2, 0], '-': [0, 0, 7, 0, 0], ' ': [0, 0, 0, 0, 0],
};
/** Glyph advance (3 + 1 dots) and line advance (5 + 1). */
export const LCD_CELL = 4;
export const LCD_LINE = 6;

/** Width in dots of `s` set in the LCD face (no trailing gap). */
export function lcdTextWidth(s: string): number {
  return s.length > 0 ? s.length * LCD_CELL - 1 : 0;
}

/** Draw `s` (upper-cased; unknown characters as '?') at dot (x, y) in `color`. */
export function drawLcdText(g: CanvasRenderingContext2D, s: string, x: number, y: number, color: string): void {
  g.fillStyle = color;
  const t = s.toUpperCase();
  for (let i = 0; i < t.length; i++) {
    const rows = LCD_GLYPHS[t[i]] ?? LCD_GLYPHS['?'];
    const cx = x + i * LCD_CELL;
    for (let r = 0; r < 5; r++) {
      const bits = rows[r];
      if (bits & 4) g.fillRect(cx, y + r, 1, 1);
      if (bits & 2) g.fillRect(cx + 1, y + r, 1, 1);
      if (bits & 1) g.fillRect(cx + 2, y + r, 1, 1);
    }
  }
}
