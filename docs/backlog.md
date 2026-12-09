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

## Phase 5 (Act 2): open items (2.2, 2.3, 2.5)

- 2.3 is staged at the shop's bench; the script's back workshop room is not built.
- 2.3: Okoye writing has no take and no paper prop (only the pencil sound); his look follows the beat only by his idle.
- 2.2: the kneel and the hands in the suit cutscene use the existing TakeScreen take; a kneel take and a two-handed turn/pull take are needed.
- 2.2: the suit's screen in the water reads small from the shore; the underpass darkness is a batch tint (`underpassShade`), not its own bake.
- 2.2: no people on the day street (the route is empty by day); walkers from 1.1b's `paths` could be added within the triangle budget.
- 2.5b: the badge lies on the counter under her hand; a badge-in-hand grip take for the arms is needed.
- 2.5b: Okoye's hand-over is a slide across the counter (no reach take for him).
- 2.5: the night apartment has no 2.5-specific dressing (three nights on: dishes, the suit on its hook).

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
