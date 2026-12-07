import * as THREE from 'three';
import type { FootstepsStopScare } from '../../data/schema';
import { FollowerSteps, SCARE_DEFAULTS, pathLength, pointOnPath, projectOnPath } from '../scareLogic';
import type { ScareEnv, ScareRunner } from '../types';

const _at = new THREE.Vector3();

/**
 * footstepsStop: someone walks behind Leah. Its steps sound on the path (`path`, a scenes.json
 * `paths` entry or a registered PathTarget's points), `distance` m behind her along it (behind:
 * against the way she is walking along it; clamped to its ends), each `lag` s after one of
 * hers, so at first they read as her own echo.
 * The first of its steps is captioned "[Footsteps behind]". When she stops, it takes `after`
 * more steps on her rhythm and stops too: "[The footsteps stop]". Nothing is ever there.
 * Over once it has stopped after at least `minSteps` of its steps (she stopping earlier only
 * re-arms it: it waits for her to walk on), or after `maxSeconds`.
 * The steps are 3D (`sound`, sfx bus, reverb like her own) and listen to `player:footstep`, so
 * they keep time with walking, running and crouching; a running step is louder.
 * Unreal: an actor component that binds to the player's footstep notify and plays a Sound Cue at
 * a spline point (USplineComponent::FindInputKeyClosestToWorldLocation minus the distance).
 */
export function footstepsStop(env: ScareEnv<FootstepsStopScare>, points: readonly THREE.Vector3[]): ScareRunner {
  const { ctx, def } = env;
  const D = SCARE_DEFAULTS.footstepsStop;
  const distance = def.distance ?? D.distance;
  const minSteps = def.minSteps ?? D.minSteps;
  const maxSeconds = def.maxSeconds ?? D.maxSeconds;
  const sound = def.sound ?? D.sound;
  const volume = def.volume ?? D.volume;
  const steps = new FollowerSteps(def.lag ?? D.lag, def.after ?? D.after);
  const length = pathLength(points);
  let t = 0;
  let running = false;
  let crouched = false;
  let captioned = false;
  let done = false;
  const off = ctx.events.on('player:footstep', (e) => {
    running = e.running;
    crouched = e.crouched;
    steps.hers(t);
  });
  // which way along the path she is walking (+1 toward its end): "behind" is the other way
  let lastS = projectOnPath(points, ctx.player.position);
  let dir = 1;
  const step = (): void => {
    const here = projectOnPath(points, ctx.player.position);
    if (Math.abs(here - lastS) > 0.25) {
      dir = here > lastS ? 1 : -1;
      lastS = here;
    }
    const s = here - dir * distance;
    pointOnPath(points, s < 0 ? 0 : s > length ? length : s, _at);
    _at.y = ctx.player.position.y;
    const v = volume * (running ? 1.4 : crouched ? 0.55 : 1);
    ctx.audio.play(sound, { position: _at, refDistance: 1.5, volume: v, noCaption: true });
    if (!captioned) {
      captioned = true;
      ctx.audio.caption('sfx.scare.steps', 'threat');
    }
  };
  return {
    update(dt) {
      t += dt;
      while (steps.due(t)) step();
      if (steps.stopped) {
        if (steps.count >= minSteps) {
          ctx.audio.caption('sfx.scare.steps.stop', 'threat');
          return true;
        }
      }
      return t >= maxSeconds;
    },
    stop() {
      if (done) return;
      done = true;
      off();
    },
  };
}
