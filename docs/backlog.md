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

## Pre-release review (whole demo, before it goes to an audience)

Fixed: the sounds and music (recordings, tools/sfx), P.1's crack brightness.

Must do:
- links.json: the store, Discord and updates urls are empty, so the end card has no link.
- A real run on a mid-range laptop (`?bench`, mouse look, Edge and Firefox) and two or three first-time players watched in silence.

Should do, in order:
1. 2.7: standing still at the reveal is a catch in ~5.5 s; "Go, go, go…" plays again on every restart.
2. The corner phone panel is a green LCD beside a 2017 smartphone and says the same thing.
3. 2.2 by day is empty: no people, clues hard to read, no small wrong thing in it.
4. 2.6: the manifests and the locker note read as text messages (want a paper look); the dampener is barely in frame; the spoken "twenty minutes of battery" against 9 s.
5. 2.1: Dana and the Rep sit low, under the choice plate; no tablet; his suit's screen reads as a white box.
6. 2.4: the suit's screen dies out of frame. 2.5b: the badge she is "holding" lies on the counter; the dampener shows before he brings it out.

Done: the picture is widescreen in play; film bars close top and bottom for calls, cutscenes and P.1's closet, and the eater breaks out over them in 2.6 and 2.7 (CLAUDE.md, "The picture and the bars").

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
- 1.7's watch: its new sounds (bolt, latch, taps, answers) are levelled by estimate, not measured at the output; the wet prints are quiet at a distance.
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
- 1.3's follower and street haunts: played only by scripts so far; the closing pace (tuning `followClose`, `followCallGap`) and the volume of his footsteps under the rain need a playtest on a real machine with headphones.

## Phase 5 (Act 2 investigation): open items

### 2.1 / 2.4 and the choice system
- 2.1: the Rep's seated thighs pass into the front of his chest unit (the citizens' suit box on a seated body; `actingtakes.sit_step` with `lean` 5). A seated variant of the suit, or a pose that pushes the box up, would fix it.
- 2.1: the script's tablet ("sliding a tablet across") has no prop; Dana looks down at her hands instead. A `SM_PH_Tablet` slid across the rug on 040 would carry the beat.
- 2.1: Dana's and the Rep's faces read dark on the far side in the flat window light. A soft face fill (a `characterLights` tweak) after a look on a real screen.
- 2.1: the kids are only heard (their set behind the closed door); no bedroom is built behind `door_inner`.
- 2.4: the opening reuses 1.5's two shots with a new card. A shot of its own (the phone on the table, before it lights) would set the night apart.
- Choices: the plate's mouse click works only with the pointer locked (play); a free cursor (menus) is not offered on the plate.
- Choices: no voice files yet, so every line's length is its `duration`; check the choice timeouts (2.1: 12 s, 2.4: 10 s) once lines are recorded.
- Smoke `walkableFloodFill`'s fall-net part fails on the base commit too (not from this work): its `until` gets `before = [x, y, z]` but reads `([x, z])`, so it compares against y. Read `([x, , z])`.

- CI: the non-blocking `firefox-smoke` job fails on GitHub runners with "Exhausted GL driver options" (headless Firefox gets no WebGL there, even with webgl.force-enabled). Try xvfb-run with headed Firefox, or leave it non-blocking.

## Phase 5 review (combined blind review, polish only; no blockers)

Fixed in the review's fix round: item 1 (Act 2's four scare-map beats: 2.1 her face on the Rep's screen for a frame, 2.2 the frozen frame on Peter's screen, 2.3 the hum spike on the gain, 2.5 Peter's lunch tin outside her door; all dread, no sting) and item 6 (2.2's "[Static hisses from the water]" loop and caption now wait until she is within `staticFrom` of the suit). The rest, in the review's ranking:

2. 2.1: the tablet is missing ("sliding a tablet across", the offer itself); Dana looks at her hands instead. Borderline blocker, owner's call (also listed above).
3. 2.3: Okoye does not write. There is a pencil sound only: no paper, no take, and he stares at the camera. The static replay plays by itself where the script has her play it.
4. 2.1 first-person framing: Dana and the Rep sit in the bottom third of the view, under her suit band and behind the subtitle and the choice plate, so the Rep's smile and his eyes dropping to her screen are covered. Start her pitch about 12 degrees down or narrow the FOV, and dock the plate clear of his face.
5. 2.1: the Rep's suit reads as unlit geometry (flat white boxes, a second white box at his shoulder). Give the "soft, even white" a falloff or vignette and a scanline texture under gain 1. The seated clip is listed above.
7. 2.2: the suit's prompt needs her almost on top of it. It appears only within ~1.3 m with her looking ~50 degrees down, because reach is measured from the eye to a point at floor level. Raise the interact point or measure the reach flat. The same applies to the scuffs and the 2 cm clip (radius 0.25).
8. 2.2: the clues say nothing. "Look" is only an FOV push, the scuffs cannot be told from the road's cracks, and the clip is five pixels. A distinct decal and a caption or a held insert would make them clues.
9. 2.4: the screen dies off-frame. The switch sits at the skirting, so she is looking at the floor when the suit's screen goes dark. Ease her look up to the screen on the clunk, or put the switch at charger height.
10. 2.4: the look to the photo sweeps 157 degrees through the floor lamp's shade, and the photo is small and dark at the hold. Spawn her turned so the move is short, or cut.
11. 2.5b: the dampener lies in front of Okoye from the first frame, before "handing her a small device". Keep it out of sight until line 060.
12. 2.5b "why are you holding Peter's badge?": there is no hand; the badge is a tiny lanyard on the counter (grip take).
13. 2.2 suit cutscene: her hands hover either side of the suit and never touch it, and the module vanishes instead of ending in her hand.
14. 2.5 is one ring and one line in an undressed room. Nothing but black marks "three nights later", and the scene ends on black (now after the tin) rather than her heading out.
15. 2.4 / 2.5: she holds the phone in front of her face for the whole call; there is no ear pose.
16. Choice plate: W/S move the cursor while her feet are locked, so a player leaning on S "to step back" changes the pick. Consider arrows and digits only while a movement lock holds her, or ignore held keys.
17. 2.1: after a hold-E skip, the offer (040) starts while the picture is still fading in (fade 0.63).
18. 2.1: Dana is close to a silhouette from Leah's eye (face fill).
19. 2.2: the day street is empty and nothing is "off", against the always-on-tension rule of one wrong thing per daytime scene (walkers).
20. 2.2: Peter's screen is a few pixels from the underpass mouth.
21. 2.3: Okoye's own chest screen is lit static at his bench at night. That is fine in canon, but it competes with the scope as the brightest thing in the room.
22. Debug only: the HUD's skip hint and the last title card's text stay in the DOM (hidden) after their cutscene; no visual effect was seen.

New with the fix round (not yet looked at on a real screen):
- 2.3's hum spike is levelled by estimate (`humSpike` 3.2 x the recording's hum, ~-6.4 dBFS peak after the make-up, under the gameplay ceiling); measure it at the output and add a loudness row.
- 2.1 / 2.2: the screen pictures (`T_ScreenFace_D`, `T_ScreenFrozen_D` from art/ui/build_screen_frames.py) are placeholders drawn in code; a painted 64x48 frame of each would read better.
- 2.5: from the doorway the lunch tin reads small and dark on the landing boards (`the-lure-door.png` / `the-lure-tin.png` in the smoke results). A pool from the landing bulb on it, or a closer stop at `tin_stand`, would make the green enamel and the PETA tape read.

- CI: six smoke checks fail on GitHub's runners on both tries but pass in every local full run, so CI lists them in `SMOKE_SOFT` (deploy.yml) and only warns: title key art layout (the lightbox overlaps the slogan: likely font fallback), 1_1b Okoye's window lit (riser 34.5 vs window 48.4, dead shutter 48.9), the scene chunk failing twice (fetched once on CI), 2.3's evening shop (layer drift flags), 1_4 back step framing (eyeY), 1.1 the TV's POWER LOCKED prompt (promptGone false). Reproduce on a runner (or in the runner image) and fix the check or the cause, then drop each from SMOKE_SOFT.

## Phase 6 review (2.6 Depot Nine: combined blind review; polish only, the blockers fixed)

Fixed in the fix round: the eater no longer spawns in the bay's east wall (unfold tests the room behind her and steps round 30 degrees at a time to the nearest heading with clear floor, `unfoldHeading`, and turns her to it); Peter's phone shows INCOMING / LEAH on the phone panel near it or on its prompt, its LCD lights the concrete round it (glow `phone_glow`); "They're all in sync." no longer replays after a restore or CONTINUE at `2_6_entry` (the checkpoint is written again with `2_6_sync_heard`); the dampener is taught once as the door shuts (hint `dampener` with the bound key / pad button) and the CONTROLS card's Q row reads SUIT / DAMPENER.

Fixed since (Phase 8, the hide-and-seek pass): 1 (the eater's face, lit, fills the picture and splits), 3 (the meter sits above the captions), 4 (soft torch beams), 5 (two lines of gates no one walks round, a battery for one gate, guards that come to look, hiding places), 6 (Peter's badge in her hand at the reader, nothing written on the black), 7 (she sees the rows die), 9 (Peter's name and stickers on his locker, its strip light), 10 (the barrels gone from cross aisle 2), 11 (a gate's hum starts and is captioned within 5.5 m), 15 (a guard that touches her has her), 16 (the spawn draws 52 calls, the bay under 45).

Open:
1. The pause card's controls strip still does not list the dampener (the hint shows at the first gate, the CONTROLS card has it).
2. The manifests read as a text message (envelope, "MANIFEST:"); Peter's note has the same envelope and "PETER:", reading as a text from him, not his handwriting.
3. Fiction against the meter: Okoye says "Twenty minutes of battery. Maybe." (2_5b 070, script) and the dampener now lasts 9 s at a time.
4. Test room: with the patrol on, an idle player at the spawn is spotted and restarted again.
5. The held dampener is barely in frame: a wrist at the bottom edge, the box and its LED mostly cut off.
6. Not measured: sound levels of the caught beat (the rows' roar, the heart in the hiding places) and frame rate on a real GPU with the moving shadowed torch light.
7. The simulated players of tests/depotSim.ts follow fixed routes; how often real first-timers are caught is unknown until someone plays it. A player who only runs may be caught up to ten times.

From the scene worker: `art/sets/depot_nine.py` `clearance()` built lowercase GLB names that do not exist on a case-sensitive file system, so most hull checks were skipped. Fixed in the fix round without changing a row: it resolves each asset's file through assets.json `src`, skips the three hinged leaves the scene swings (`door_side`, `office_door`, `locker_peter`: their rows stand shut), and its office goal stands short of the chair (35.0, -23.3) instead of under its hull; every goal is reachable.

## Phase 7 review (2.7 The Chase and the ending: combined blind review; polish only, the blockers fixed)

Evidence was kept with the review (headless Chromium at 1280x960; SwiftShader at 11-17 fps, so frame rate and audio were not judged). Blockers fixed in the fix round: the winded vault, the chase's balance, the shout shot, the open maw, the side shot. Open:

1. End card shows two of the spec's five buttons: Wishlist on Steam, Join the Discord and Get updates stay hidden while `links.json` urls are empty. Owner content: fill the urls (or decide to show them without).
2. Grab from the wrong side: if she turns to face the eater after the shout, at the yank she is thrown 5 m backwards to the catch mark while it stands 4 m in front of her, then it pops on top of her.
3. The eater has no run or lunge take: it slides upright in its idle pose and stands on top of the collapsed scaffold as it crosses.
4. The torn fence does not read as a gap (the mesh appears to cover everything; no hint), and the lot wall's notch is indistinguishable from the rest of the dark wall.
5. Window suits barely register: ~8 px pale squares that read as porch lamps (the Harlow one on bare wall beside its window); no visible change with the eater's distance.
6. HOLD E TO SKIP sits over the loom shot for its first 3 s, and a 1 s hold skips the whole ending: consider making the ending unskippable or hiding the hint.
7. Two stacked captions cover the bottom of the loom frame ("[Static roars]" over "[Something tears her off her feet]").
8. Cutler west is an unmarked 18 m dead end into a dark wall, fatal as a wrong turn.
9. The dark slab barriers at the last corner read as unlit black boxes in the foreground of the shout view.
10. "Go, go, go…" replays on every restart from the start spawn.
11. End music `music.endRock` is a drone placeholder (synth `endDrone`), not the rock breakdown: swap in the real track.
