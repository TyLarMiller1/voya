/**
 * The eater's wrongness on the chase (Phase 8, the owner: "the chase is pretty lame mostly because
 * the eater is lame"; at mid distance it read as a tall man in a coat), pure and allocation-free
 * (tests/menaceLogic.test.ts). EaterGait lays it over whatever take the gait plays; the scene
 * feeds it the eater's ground speed, whether it has lost her, and its distance to her eye.
 *
 *  - Proportions no person has (`MenaceTuning` `neck`, `arm`, `finger`, `scale`): the neck drawn
 *    out (the head bone pushed up its parent's axis), the forearms and hands pushed further down
 *    their bones (the sleeves stretch over them: the hands hang near its ankles when it stands),
 *    the fingers long, the whole of it a size up. Constant while it hunts; the ending's takes get
 *    the plain model back (EaterGait.release).
 *  - The head, past any human range: a standing roll (`rollRun` deg) as it runs, jerked further by
 *    twitches (a snap of `twitchDeg`, one side then the other at uneven `twitchEvery` s, eased back
 *    over `twitchBack` s), and when it has lost her and stopped (`still` eased in over `stillIn` s)
 *    the head tips right over on its side (`rollStill` deg) and hangs there, listening.
 *  - The face: its seam held split as it closes on her (`gape`, from `gapeFar` m to all of
 *    `gapeMax` at `gapeNear`, never under `gapeMin`): the petals ajar on the cold light in its
 *    throat. The shriek opens it all the way (the take's own).
 *  - Clicks: while it stands still listening, a rattle in its throat every `clickEvery` s
 *    (`clickDue` for one step).
 *
 * Unreal: an AnimBP layer after the locomotion blend space: Transform (Modify) Bone nodes on
 * neck_01/head (translation), lowerarm/hand (translation), the *_01 finger bones (scale), a roll
 * on `head` after its Look At, the shriek montage's pose at `GAPE_AT` blended by `gape`, and the
 * actor scaled by `scale` (its play rates divided by it). Numbers: DT_SceneTuning 2_7 `menace*`.
 */

export interface MenaceTuning {
  /** The neck drawn out by this share of its length (head bone offset), and bent at its root (deg, about the bone's x: negative is forward): the head carried out ahead of it on a stalk. */
  neck: number;
  neckBend: number;
  /** The back hunched over its two upper spine bones (deg, shared; negative is forward), and the elbows bent past straight the wrong way (deg, the same axis). */
  hunch: number;
  elbow: number;
  /** The forearm and the hand pushed this share further down their bones. */
  arm: number;
  /** The fingers' length (scale of their first bones, along them). */
  finger: number;
  /** The whole model's scale while it hunts (the gait's stride divided by it: no skating). */
  scale: number;
  /** The head's roll while it runs (deg), a twitch's snap (deg), the mean time between two (s), its ease back (s). */
  rollRun: number;
  twitchDeg: number;
  twitchEvery: number;
  twitchBack: number;
  /** Stopped, having lost her: the head over on its side (deg), eased in over `stillIn` s. */
  rollStill: number;
  stillIn: number;
  /** The seam held open by distance: from `gapeFar` m (gapeMin) to `gapeNear` m (gapeMax). */
  gapeFar: number;
  gapeNear: number;
  gapeMin: number;
  gapeMax: number;
  /** While it stands listening: a click every this many seconds. */
  clickEvery: number;
}

export const MENACE_DEFAULTS: MenaceTuning = {
  neck: 0.55,
  neckBend: -28,
  hunch: -16,
  elbow: -20,
  arm: 0.28,
  finger: 1.7,
  scale: 1.12,
  rollRun: 28,
  twitchDeg: 34,
  twitchEvery: 1.1,
  twitchBack: 0.35,
  rollStill: 105,
  stillIn: 0.5,
  gapeFar: 14,
  gapeNear: 3,
  gapeMin: 0.18,
  gapeMax: 0.6,
  clickEvery: 1.4,
};

/** The scenes.json tuning key of each field (`menace` + its name, capitalised). */
export function menaceKey(k: keyof MenaceTuning): string {
  return 'menace' + k[0].toUpperCase() + k.slice(1);
}

/** A_SoulEater_Shriek's most open moment (s): the gape holds the take here. */
export const GAPE_AT = 0.55;
/** Under this ground speed (m/s), having lost her, it is standing still. */
export const STILL_BELOW = 0.5;

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (u: number) => {
  const k = clamp01(u);
  return k * k * (3 - 2 * k);
};

/**
 * The menace's state: `step(dt, speed, lost, dist)` each frame; read `roll` (rad, + = over to its
 * left), `gape` (0..1), `still` (0..1) and `clickDue` (a click this step). Deterministic: its own
 * small generator, no Math.random.
 */
export class MenaceState {
  roll = 0;
  gape = 0;
  still = 0;
  clickDue = false;
  /** Seconds to the next twitch, the twitch's offset (rad, easing back to 0), its side. */
  private next = 0.6;
  private twitch = 0;
  private side = 1;
  private clickT = 0;
  private seed = 0x2b7e1516;

  reset(): void {
    this.roll = this.gape = this.still = 0;
    this.clickDue = false;
    this.next = 0.6;
    this.twitch = 0;
    this.side = 1;
    this.clickT = 0;
    this.seed = 0x2b7e1516;
  }

  /** A value in [0, 1) from its generator (xorshift32). */
  private rand(): number {
    let x = this.seed;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.seed = x >>> 0;
    return this.seed / 4294967296;
  }

  /** A snap of the head now (a near miss, a shriek): the next twitch at once. */
  jerk(): void {
    this.next = 0;
  }

  step(dt: number, speed: number, lost: boolean, dist: number, T: MenaceTuning = MENACE_DEFAULTS): void {
    this.clickDue = false;
    if (!(dt > 0)) return;
    const D = Math.PI / 180;
    // stillness: lost her and standing
    const wantStill = lost && speed < STILL_BELOW ? 1 : 0;
    const k = 1 - Math.exp(-dt / Math.max(0.01, T.stillIn * 0.5));
    this.still += (wantStill - this.still) * k;
    // twitches: a snap one way then the other at uneven intervals, easing back
    this.next -= dt;
    if (this.next <= 0) {
      this.side = -this.side;
      this.twitch = this.side * T.twitchDeg * D * (0.6 + 0.4 * this.rand());
      this.next = T.twitchEvery * (0.45 + 1.1 * this.rand());
    }
    this.twitch *= Math.exp(-dt / Math.max(0.02, T.twitchBack));
    const base = T.rollRun * D + (T.rollStill - T.rollRun) * D * smooth(this.still);
    this.roll = base + this.twitch * (1 - 0.6 * this.still);
    // the seam: split wider the nearer it is
    const near = smooth((T.gapeFar - dist) / Math.max(0.01, T.gapeFar - T.gapeNear));
    this.gape = T.gapeMin + (T.gapeMax - T.gapeMin) * near;
    // clicks while it stands listening
    if (this.still > 0.6) {
      this.clickT -= dt;
      if (this.clickT <= 0) {
        this.clickDue = true;
        this.clickT = T.clickEvery * (0.7 + 0.6 * this.rand());
      }
    } else this.clickT = 0.15;
  }
}
