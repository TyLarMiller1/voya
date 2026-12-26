// How a racer moves on screen. The race hands over a position that arrives in uneven steps (60 a second from your
// own board, 12 a second from a friend's); this turns it into one smooth run. No drawing in here, so it can be tested.
//
// The stride is a phase that is added to every frame. Never compute it as time x speed: a tiny change of speed late
// in a race then throws the legs to a random place in the stride.

export const FOLLOW = 0.16; // seconds the picture trails the race, to round off its steps
const DASH = 0.22; // fastest a racer may cross the board while catching up, in tracks a second

export class Stride {
  constructor(p = 0, seed = 0) { this.p = p; this.vel = 0; this.sp = 0; this.w = seed; this.run = 0; this.go = 0; this.last = p; this.age = 0; }

  /** p, v: where the race says it is and how fast. live: still racing. prance: a speed to trot on the spot at. */
  step(dt, p, v, live = true, prance = 0) {
    if (dt <= 0) return this;
    // between two messages, carry on at the last known speed
    if (p !== this.last) { this.last = p; this.age = 0; } else this.age += dt;
    const aim = live ? Math.max(0, Math.min(1, p + v * Math.min(this.age, 0.25))) : p;
    if (Math.abs(aim - this.p) > 0.3) { this.p = aim; this.vel = 0; } // joined late, or back from a hidden tab
    // a critically damped spring: position and speed both stay continuous, with no overshoot
    const o = 2 / FOLLOW, x = o * dt, e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x), far = DASH * FOLLOW, d = Math.max(-far, Math.min(far, this.p - aim)), k = (this.vel + o * d) * dt;
    this.vel = (this.vel - o * k) * e; this.p = this.p - d + (d + k) * e;
    // legs answer a change of pace over a few tenths of a second, like weight would
    this.sp += ((prance || this.vel) - this.sp) * (1 - Math.exp(-dt / 0.28));
    const h = Math.hypot(this.sp, 0.002), a = h - 0.002; this.run = 1 - Math.exp(-a * 32); this.go = 1 - Math.exp(-a * 260);
    this.w += (this.sp / h) * (4.5 + 9 * this.run) * dt; // eases to a stop, and runs backwards when it slides back
    return this;
  }
}

/** The pose for a stride: hop and lean of the body, swing of each leg, tail. t is a clock for idle movement. */
export function pose(gait, s, t, seed, out) {
  const { w, run, go } = s, breath = Math.sin(t * 1.9 + seed);
  out.y = out.lean = out.tail = 0;
  if (gait === 'hover') { out.y = 0.03 + 0.025 * breath + 0.02 * go * Math.sin(w * 0.5); out.lean = -0.2 * run + 0.045 * go * Math.sin(w * 0.5 + 1); }
  else if (gait === 'swim') { out.y = 0.03 + 0.012 * breath + 0.05 * go * Math.sin(w * 0.6); out.lean = -0.2 * run + 0.07 * go * Math.sin(w * 0.6 + 1.3); }
  else if (gait === 'waddle') { out.y = go * (0.025 + 0.03 * run) * (1 - Math.cos(2 * w * 0.7)) * 0.5 + 0.006 * (1 + breath); out.lean = go * (0.07 + 0.05 * run) * Math.sin(w * 0.7) - 0.05 * run; }
  else {
    // a trot (diagonal pairs) opens into a gallop (hind pair, then front pair) as it speeds up
    const g = run * run * (3 - 2 * run), A = go * (0.3 + 0.42 * run), at = (a, b) => A * Math.sin(w + a + (b - a) * g);
    out.legs[0] = at(0, 0); out.legs[1] = at(Math.PI, 0.6); out.legs[2] = at(Math.PI, 3.1); out.legs[3] = at(Math.PI * 2, 3.7);
    out.y = go * (0.02 + 0.075 * run) * (0.5 + 0.5 * Math.cos(w - 1.27)) + 0.004 * (1 + breath); // highest with the legs gathered
    out.lean = go * (0.03 + 0.075 * run) * Math.cos(w - 2.84); out.tail = 0.05 * breath + go * (0.1 + 0.12 * run) * Math.sin(w - 0.6) - 0.22 * run;
  }
  return out;
}
export const blank = () => ({ y: 0, lean: 0, tail: 0, legs: [0, 0, 0, 0] });
