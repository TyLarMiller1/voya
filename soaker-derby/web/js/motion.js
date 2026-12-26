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

/** The pose for a stride, in the pixels of the racer's picture (640 wide): hop, rock of the body, reach of the legs, tail, head. */
export function pose(gait, s, t, seed, out) {
  const { w, run, go } = s, breath = Math.sin(t * 1.9 + seed), sin = Math.sin, half = (a) => 0.5 - 0.5 * Math.cos(a);
  out.leg = out.nod = 0; out.tail = 0.03 * breath + go * (0.08 + 0.1 * run) * sin(w - 0.9) + 0.1 * run;
  if (gait === 'hover') { out.hop = 5 + 4 * breath + 5 * go * sin(w * 0.5); out.rock = 0.1 * run + 0.045 * go * sin(w * 0.5 + 1); out.tail = 0; }
  else if (gait === 'swim') { out.hop = 4 + 3 * breath + 11 * go * sin(w * 0.6); out.rock = 0.08 * run + 0.06 * go * sin(w * 0.6 + 1.3); out.nod = 0.04 * go * sin(w * 0.6); out.tail *= 0.6; }
  else if (gait === 'waddle') { out.hop = go * (5 + 5 * run) * half(1.4 * w); out.rock = go * (0.06 + 0.04 * run) * sin(w * 0.7) + 0.04 * run; out.leg = go * (0.16 + 0.16 * run) * half(w * 0.7); out.nod = go * 0.04 * sin(w * 0.7 + 1); }
  else { out.leg = go * (0.26 + 0.4 * run) * half(w); out.hop = go * (3 + 13 * run) * half(w + 0.5); out.rock = go * (0.02 + 0.05 * run) * sin(w - 0.4); out.nod = go * (0.03 + 0.06 * run) * sin(w + 0.6); }
  return out;
}
export const blank = () => ({ hop: 0, rock: 0, leg: 0, tail: 0, nod: 0 });
