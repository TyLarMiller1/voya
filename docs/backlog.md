# Backlog

Known issues that are not blockers. Fix them during playtesting or in Phase 8 (polish); no blind-review rounds chase them.

## How we work (from Phase 5 on)

1. **Build:** one worker per phase, or a few in parallel on separate scenes. Each worker runs the unit tests, the build and the smoke checks for the scenes it touched.
2. **Gate:** the lead merges and runs one full smoke at the end of the phase.
3. **Review:** one blind review per phase, all axes in one pass. It sorts what it finds into:
   - **Blockers:** soft-locks, crashes, script/dialogue breaks, a scene that can't be finished, an invisible wall, a missing story beat.
   - **Polish:** everything else.
4. **Fix:** one fix round for blockers only. Polish goes in this file.
5. **Done:** the phase is marked done and the owner playtests. Issues from playtesting are added here and fixed in small batches.

No score threshold and no repeated review rounds.

## Phase 4 (Act 1 nights): open items

### From the FEEL reviews (rounds 8-10)
- 1.3: close-range surfaces (KEEP OUT hoarding, tarp, the shop's side, under the scaffold) are flat. They need texture work in the shared city atlas.
- 1.3: Jump 1, Leah's own reflection should stay in the door glass when the figure appears (fixed in round 10; check it in playtest).
- 1.3: the alley figure reads as a lamp from 20 m; it needs a rim light (fixed in round 10: `alley_wash`; check it in playtest).
- 1.3: the barrier line across Main at x 42.6 is unlit (fixed in round 10: hazard band and pool; check it in playtest).
- 1.7: the slam figure's hit frame; palms on glass, a print left behind (fixed in round 10: re-keyed take, glass smear; check it in playtest).
- 1.7: at the suit burst, the full-screen static surge dominates and the suit looks small.
- 1.7 / 1.5 / 1.6: pacing gaps (fixed in round 10; check it in playtest).
- 1.8: the dawn reads as night (lifted in round 10; check it in playtest).
- A sound pass on real speakers; every sound level so far is measured headless.

### CI
- The `Art exports rebuild` workflow fails on GitHub's runners: every character (`SK_*` GLB and FBX, plus Okoye's hires face textures) rebuilds differently there than in the dev container. Props and sets rebuild byte for byte. This is probably float or library nondeterminism in the character kit (decimation or weights). It is not part of the deploy gate. Investigate with the run's diff, then either make the character export deterministic across machines or compare characters with a tolerance.

### Art (ART reviews)
- 1.7: the blind and the glass.
- 1.5: the lampshade.
- 1.8: the photo on a bare wall.
- The grey suit screen in the reflection.
- The paper lantern at eye level.
- The bezel on the suit's edge.
- Main Street: a gap in the sky to the east.

### Not verified (needs a real machine)
- Mouse look and MOUSE INVERT Y. Headless runs have no pointer lock.
- REDUCE FLASHING through the Phase 4 beats.
- A `?bench` run on a real mid-range laptop for `docs/perf-log.md`.
- Manual Firefox and Edge passes.

### Budget
- 1.3's scene graph is at the 100k-triangle cap; anything added there must be paid for.
