# DISTORTED LIGHT — demo build brief

Every Claude session working in this repository follows this file. Read it fully before changing anything.

## Master prompt (from the build spec, verbatim)

We're building a playable browser demo of DISTORTED LIGHT, a first-person PS1-style survival horror game. Don't build everything at once: set up the project and the core architecture described below, then wait for my phase prompts.

THE GAME: Soul eaters secretly rule Earth and hunt at night. Everyone wears a "distortion suit": a boxy screen strapped to the chest and back that plays TV static, sold as protection. Leah, a grieving skeptic, loses her best friend Peter to the eaters and starts uncovering the truth. The demo covers the prologue through the moment an eater catches Leah outside her mentor Okoye's shop, then ends on a "Thanks for playing the demo" screen.

SCRIPT: script.md is attached. Use scenes P.1 through 2.7 for all dialogue, word for word. Stage directions in italics describe what happens on screen.

TECH:
- Vite + TypeScript + Three.js. No game engine, no backend. Must run in desktop Chrome, Firefox and Edge.
- Code structure: one module per system (player, rendering/PS1 effects, audio, dialogue, interaction, objectives, stealth, chase, cutscenes, menus, save) and one file per scene in /src/scenes.
- All content (dialogue lines, subtitles, scene triggers, objective text) lives in JSON files in /src/data so I can edit it without touching code.
- Every model, sound and music track is a placeholder at first (simple low-poly geometry, generated tones or silence) loaded through one asset manifest, /src/data/assets.json, so I can swap in real files later by changing paths only.

LOOK (PS1-era horror, inspired by The Skin Stapler):
- Render the 3D scene at a low internal resolution (320x240, scaled up with nearest-neighbor filtering, no smoothing).
- Vertex snapping (slight polygon jitter), affine texture warping, nearest-neighbor texture filtering, 15-bit color with ordered dithering, distance fog, VHS grain and scanlines as a post effect.
- Dark, wet, grungy city at night; flat grey tension by day.

RULES:
- First-person gameplay. Cutscenes may switch to third-person cameras.
- The world is linear: the player walks freely, but natural-looking barriers (fences, scaffolding, rubble, barricades, locked doors) guide them. Never invisible walls.
- Subtitles always on by default for every voice line and important sound.
- No combat. Leah hides, runs and investigates.
- Keep the frame rate above 60 fps on a mid-range laptop.

## Look and feel: the bar every change is judged against

The goal is a demo that feels like a lost 1998 PlayStation horror disc played on a CRT through a worn VHS deck: intimate, oppressive, grimy, sad. It should be unsettling before anything happens.

- **Image:** chunky 320x240 pixels, visible but not noisy ordered dither in gradients, faint scanlines, grain that crawls at ~24 Hz, wobbling polygons when the camera moves, textures that swim slightly on large surfaces. Never smooth, never modern-clean, never bloom, never HD.
- **Light:** few sources, warm sodium/tungsten against cold blue-green shadow. Pools of light separated by darkness. Fog eats distance; the far end of a corridor is a void you have to walk into. Dark but readable: the player must always be able to find the way.
- **Palette:** desaturated, dirty. Rust, nicotine yellow, wet concrete grey, bruise blue. Bright colour is rare and therefore alarming (a TV glow, a red light).
- **Textures:** small (64-128 px), hand-made feel, grime, stains, cracks. Repeating patterns are fine; perfect patterns are not.
- **Suits:** a boxy screen of TV static on chest and back. Faceless figures that stand too still are the signature image.
- **Motion and feel:** Leah is heavy and human: slow walk, short tiring run, head bob, breath. Controls are responsive but never twitchy.
- **Sound:** silence is a tool. Hums, rain, distant sirens, footsteps that change by surface. Static rises when something is near.
- **UI:** minimal, diegetic where possible, monospace/pixel type, subtitles legible on every background. Menus share the grain and scanlines so they feel part of the game.
- **Horror:** dread over gore. Scares are earned by quiet; jump scares are rare (three in the demo).

**Retro look, AAA craft (owner's direction).** The grunge PSX look of The Skin Stapler is the *style*; the *quality* must feel like a AAA production. The low resolution, dither and wobble are deliberate choices made by a top studio, never an excuse for placeholder-feeling work. Judge every change on both axes:
- **Cohesion:** one art direction everywhere: every prop, light, sound and UI card looks made by the same hand for this game. Nothing generic, nothing "programmer art", nothing that reads as a default.
- **Detail density:** hand-authored set dressing, storytelling props, wear that explains a history (water stains under a leak, a chair someone left facing the wall). Low-poly yes, empty or boxy no.
- **Cinematic direction:** cutscenes are composed and edited like film: framed shots, motivated cuts, held beats, sound design that carries the cut. Transitions are always deliberate: no pops, hitches, z-fighting, light leaks or snapping.
- **Animation and feel:** characters move with weight and intent (idle breathing, anticipation, follow-through); the player's body, camera and audio respond with layered, polished feedback.
- **Sound:** layered, spatial, mixed like a film: rooms tone, materials, distance, ducking under speech, no clipping, nothing repeating obviously.
- **UI and presentation:** precise, consistent, legible, animated with restraint; title, loading, pause, captions and end card feel like one product.
- **Robustness:** no visible bugs, no stray debug, smooth 60 fps, no hitches on load; every edge (pause mid-cutscene, alt-tab, rebinding) handled.
Reviewers ask: "Would this pass for a frame from a AAA retro-styled horror game?" If it reads as an indie prototype or a tech demo, it is not done.

## Unreal Engine handoff (owner's direction)

The final game is built in **Unreal Engine 5**. This browser demo is the playable prototype and the source of truth for content: everything made here must carry over without being remade.
- **Source art in the repo:** every model is built in Blender from a script or a `.blend` under `art/` (never only a runtime-generated mesh for anything the final game keeps). Each export produces `.glb` for the web build (`public/assets/models/`) and `.fbx` for Unreal (`art/export/unreal/`).
- **Units and axes:** author in metres, Z-up, characters facing -Y in Blender. The FBX preset (`charkit.export_fbx_unreal`) keeps the geometry in metres and declares it with `UnitScaleFactor` 100 in the file's GlobalSettings (1 file unit = 100 cm; Leah is 1.688 units tall in the file, 168.8 cm once Unreal applies the factor at Import Uniform Scale 1.0), armature at scale 1, axes declared Z-up / -Y forward (UpAxis +Z, FrontAxis +Y, CoordAxis -X), i.e. Blender's frame; `charkit.assert_fbx_unreal` reads every written FBX back and fails the build otherwise; Unreal's import (Convert Scene on, Force Front XAxis off) brings the character in facing +Y, like the UE5 Mannequin. The idle take is named exactly `A_<Name>_Idle`. Three.js runtime is Y-up metres, -Z forward; data conversion (m to cm, Y-up/-Z-forward to UE Z-up/X-forward, left-handed) lives only in `tools/export-unreal` (`npm run export:unreal`).
- **Unreal naming:** `SM_` static mesh, `SK_` skeletal mesh, `T_` texture (`_D` colour, `_N` normal, `_M` mask), `M_`/`MI_` material, `A_` animation, `S_` sound (`SW_` wave), `UCX_<mesh>` convex collision. Pivots at the base centre (props) or between the feet (characters). Characters are rigged to a humanoid skeleton that retargets to the UE5 Mannequin (same bone naming and rest pose as far as practical).
- **Textures:** power-of-two PNG sources (64-256 px for the PSX look; keep any higher-res source next to them). Audio sources: 48 kHz WAV next to the web .ogg; voice files named after the line id (already the convention).
- **Data is engine-agnostic:** `src/data/*.json` (dialogue, subtitles, objectives, scenes, triggers, cutscenes) is the content database. Keep ids stable, positions in metres with the coordinate frame documented, times in seconds. `tools/export-unreal` (`npm run export:unreal`, tested in `tests/exportUnreal.test.ts`) converts it to Unreal DataTable JSON/CSV in `art/export/unreal/data/` with the axis/unit conversion; the committed tables must match it (`npm test` fails on a stale export: run `npm run export:unreal` after any data change). One name per job across tables (a flag is `"do": "flag"` in trigger actions and cutscene events alike; the old trigger name `setFlag` is rejected with a did-you-mean). `DT_Spawns` Location is Leah's feet; `CapsuleLocation` (feet + `CapsuleHalfHeightCm` 87.5) is where a Character actor goes.
- **Systems map to Unreal features:** cutscenes → Level Sequencer, triggers → trigger volumes, dialogue/objectives → DataTables + subsystems, PS1 look → post-process material + vertex-snap material function, audio buses → Sound Classes / Submixes. Keep each system's behaviour documented in its module comment so it can be re-implemented there; `docs/UNREAL_HANDOFF.md` is the map.

## Controls

| Action | Keyboard and mouse | Gamepad |
| --- | --- | --- |
| Move | W A S D | Left stick |
| Look | Mouse | Right stick |
| Run | Shift | Left stick click |
| Crouch / hide | C | B / Circle |
| Interact | E | A / Cross |
| Phone (answer, redial) | F | Y / Triangle |
| Suit on/off (Act 2 only) | Q | X / Square |
| Pause | Esc | Start |
| Show objective | Tab | Select |

## Scene ids (demo flow)

`p1, p2, 1_1, 1_1b, 1_2, 1_3, 1_4, 1_5, 1_6, 1_7, 1_8, 2_1, 2_2, 2_3, 2_4, 2_5, 2_6, 2_7, end`, plus `test_room` for testing systems. Order and per-scene data live in `src/data/scenes.json`.

## Hard rules for code

- Dialogue is copied from `script.md` word for word. Never paraphrase.
- All content in `/src/data/*.json`. Code reads it; it never hard-codes lines, objectives or trigger positions.
- All assets go through `src/data/assets.json` with a `placeholder`. A missing file must never crash the game.
- No invisible walls: every collider comes from a visible mesh (`BaseScene.addBox`, or a collider matching a visible model).
- Materials only via `createPS1Material` (or `convertObjectToPS1` for loaded models). No shadow maps, at most ~4 lights per scene, no antialiasing.
- 60 fps on a mid-range laptop: under ~150 draw calls and ~50k triangles per scene; no object, array or closure allocated per frame in game code (indexed loops, not `for...of`, over arrays in per-frame paths; module-level scratch vectors). three.js's own internals (uniform uploads) are outside this rule.
- `three` is pinned to an exact version: the PS1 material patch depends on its shader chunk names.

## Architecture map

```
src/main.ts                 boot (#boot LOADING stays up until Game.start has the first scene; a failed start,
                            e.g. no WebGL, is explained there, laid out like the NO SIGNAL card; copy in ui.json "boot")
src/core/                   Game (composition root, GameContext, loop order, ctx.activeCamera, ctx.game.toTitle/newGame), Loop (one rAF
                            chain: start/stop with a generation token, injectable scheduler, a throwing tick is
                            caught and logged once, fault card after 120 bad frames in a row), PauseController
                            (menu / hidden tab / lost WebGL context -> state + audio holds + NO SIGNAL), Fade
                            (ctx.fade: one fade on game time), EventBus (allocation-free emit) + events,
                            Input (actions over keyboard/mouse/gamepad), SceneManager (queued goTo + deferred
                            request/flush, fades, autosave, fallback to startScene), BaseScene (greybox helpers), Triggers (box + timer triggers -> actions,
                            incl. "scare" -> scare:play; isInside/hasFired), Collision (boxes; groundAt/raycast
                            reuse their result), Settings (sanitised on load; SETTING_RANGES/SETTING_ENUMS;
                            the one source of key data: DEFAULT_KEYS, FIXED_KEYS, RESERVED_KEYS, resolveKeyMap,
                            primaryKey, binding()/bind()/conflicts(); Input maps keys with resolveKeyMap), Flags, Debug
src/rendering/              Renderer (320x240 target -> post pass; setStatic(owner, x) shares, setFadeColor), ps1Material (vertex snap + affine),
                            postShader (dither, 15-bit, grain, scanlines, static, fade), proceduralTextures
src/assets/                 AssetManager (manifest + fallbacks; clones are userData.shared; a loaded GLB goes through
                            convertObjectToPS1 -> prepareLoadedModel (screen_front/back get the static, `_ps1baked`
                            gets the baked figure-glow material) -> poseAtIdle), placeholderModels, modelAnimation
                            (IdleAnimator: a model's A_<Name>_Idle on game time; BaseScene.playIdle(obj) starts it,
                            SceneManager runs scene.updateAnimations(dt) after update(); unkeyed bones stay free)
src/audio/                  AudioSystem (buses, 3D, phone filter, captions, speech duck, output safety clipper), placeholderAudio,
                            threatCurve (an eater's static by distance: threatGain/threatDb, THREAT_CURVE)
src/player/                 PlayerController (first person)
src/ui/                     Hud (DOM layers at an integer pixel scale, hudScale; subtitles in the bottom band;
                            captionStack: caption priorities/caps/de-dup on game time; low band
                            (setCaptionLow); phone panel states; NO SIGNAL and fault cards) + hud.css (reduce-flashing /
                            reduced-motion rules); keyLabel.ts (key names, {placeholder} fill)
src/menus/                  MenuSystem: title (CONTINUE / NEW GAME with a save, SETTINGS; a photosensitive seizure warning
                            cuts in from LOADING once per tab session (sessionStorage), opaque, swallows input ~4 s, then
                            PRESS ANY KEY, or the pad prompt as soon as a pad is connected, before it presses anything (padPresence.ts); copy ui.json title.notice*), pause (QUIT TO TITLE), settings (hint follows the device),
                            CONTROLS (key + pad columns, rebinding with swap) cards; controls strip follows the last
                            device; held d-pad/stick repeats (holdRepeat.ts); settingRows.ts lists the settings rows;
                            every word comes from ui.json
src/dialogue, interaction, objectives, cutscenes, stealth, chase, menus, save   one system each
                            (dialogue: 'main' + 'phone' channels, lockInput; interaction: look cone + line of
                            sight, bound-key prompt, interact:focus/use; objectives: scene-scoped;
                            cutscenes: CutsceneSystem timeline (shots, actors, post, skip; Sequencer map in its comment))
src/scenes/                 one file per scene (testRoom.ts for now); index.ts finds them with import.meta.glob,
                            scenes.json "module" names the file. No registry to edit.
src/data/                   assets, dialogue, subtitles, scenes, objectives, cutscenes, links, ui (.json), schema.ts, validate.ts
tests/                      Vitest unit tests (npm test)
public/assets/              real asset files go here; reference them from assets.json by path
art/                        source art (Blender scripts are the source of truth): build_suited_figure.py, build_leah.py,
                            lib/charkit.py, source/*.blend, textures/T_*_D.png, export/unreal/SK_*.fbx, previews/;
                            README.md has the rebuild commands, conventions and the UE5 import/retarget steps
```

Dialogue line ids: `<scene>_<nnn>_<speaker>`, numbered in tens (`1_3_010_peter`). Voice files are named after the line id: DialogueSystem plays `line.voice ?? "voice.<line id>"`, and a file `public/assets/audio/voice/<line id>.ogg|mp3|wav|m4a` is picked up at build time without a JSON edit (vite.config.ts injects the list as `__VOICE_FILES__`).

## Engine conventions

Later phases build on these. One rule per bullet; the code comments have the detail.

**Time and loop**
- Systems get `update(dt)` only while playing or in a cutscene. Never use `setTimeout`/`setInterval` for gameplay timing: pause and hidden tabs must freeze it. HUD timers run from `hud.update(dt)`.
- One rAF chain: Game.tick runs input → pause → systems → `scenes.flush()` → HUD/fade → audio → `menus.frame()` (the open card's gamepad poll) → render. No system starts its own loop.
- A throw never freezes the game: a throw in the update phase skips the rest of that phase only (flush, fade, audio, render, `input.endFrame` still run, in `finally`); the Loop catches it, logs each distinct error once with its stack and keeps scheduling. 120 throwing frames in a row show the fault card (`hud.setFault`, copy in ui.json `hud.fault*`); a good frame hides it.

**Input**
- Locks are keyed by owner: `input.lock(owner, { move?, look? })` / `input.unlock(owner)`; input is free only when no owner holds it (`isLocked()`, `canMove`, `canLook`, `lockOwners`). One system's unlock never frees another's lock. Owners in use: `dialogue:main`, `dialogue:phone`, `cutscene:<id>` (CutsceneSystem, `lockInput`).
- Keys: Settings owns defaults, alternates and reserved keys; Input builds its map with `resolveKeyMap` (Game calls `input.attachSettings` at start, so rebinding is live from the title). Show a key with `settings.binding(action)` (= `primaryKey`). Rebinding a key another action uses swaps them (`settings.bindSwap`).
- Pad buttons: `run crouch interact phone suit objective` are remappable (`settings.padBindings`, `bindPadSwap`, `resetPadBindings`, `padButton(action)`; `resolvePadButtons` resolves them, sanitised on load). Start (9) is always pause; movement and look stay on the sticks/d-pad. Show a button with `padLabel(ui.controls, settings.padButton(a))`.
- `settings.padLayout` is `standard` or `southpaw` (swaps the sticks; `padSticks(layout)`). A right stick pinned at the rim ramps the turn to ~180°/s in 0.3 s (`STICK.boost`).

**Settings**
- New key: add it to `SettingsData` + `DEFAULT_SETTINGS`, and its range to `SETTING_RANGES` (numbers) or `SETTING_ENUMS` (strings) so stored values are sanitised. `padInvertY` (Input), `subtitleBackground` (Hud), `monoAudio` (AudioSystem.setMono) work like the others. `subtitles` off takes every plate down at once (Game: `hud.clearSubtitles`); on again, DialogueSystem re-shows the line being spoken and a ringing call's caption.
- `settings.reduceFlashing` must be honoured by anything that flickers or flashes.

**Dialogue and interaction**
- `ctx.dialogue.play(id, { channel? })` preempts what plays on that channel; resolves `true` when finished, `false` when stopped/preempted (generation token per channel). `dialogue:sequenceEnd` carries `completed`.
- Channels: `'phone'` (default for a `phoneCall` sequence) and `'main'` (everything else, examines included), so a call goes on while Leah examines or talks; both subtitles show. `stop()` stops both, `stop(channel)` one; `currentOn(channel)`.
- `ctx.dialogue.playLine(lineId, { channel?, lockInput? })` plays one line of any sequence on its own (default channel `main`; a phone line keeps its phone filter). Same promise and preemption rules.
- `"lockInput": true` on a sequence locks move and look as owner `dialogue:<channel>` while it plays (`dialogue.inputLocked`; examines are refused meanwhile).
- `waitFor: { trigger }` on a line is satisfied at once if Leah is already inside that box or it has fired (`triggers.isInside(id)` / `hasFired(id)`).
- Interaction: a prompt shows when an interactable is looked at (view cone dot > 0.97) within 2 m with nothing solid between (`collision.raycast` from the eye, stopping `radius` short of `pos`, so its own collider never hides it). Prompt key: the bound key (`keyLabel`), or the interact pad button when `input.lastDevice === 'gamepad'`. Events `interact:focus { id|null }`, `interact:use { id }` (payloads reused).

**Scenes**
- From outside an update: `ctx.scenes.goTo(id, opts)` (`GoToOptions { spawn, autosave, checkpoint, objective, restored, fired, backdrop, fadeOut, fadeIn }`). From inside an update (triggers, scenes, systems): `ctx.scenes.request(id, opts)`; `scenes.flush()` applies it after the frame's systems, and `scenes.changePending` stops further trigger actions/systems that frame. A trigger `"scene"` action is deferred this way; validation rejects actions after it.
- `request()` (and `flush()`) only accept a change in state `playing`, `cutscene` or `paused`; on the title, while booting or during QUIT TO TITLE they drop it with a warning, so a stale continuation never loads or auto-saves a scene behind the title card.
- Scene lifetime: a scene's async code must not outlive it. `SceneManager.exitCurrent` retires the scene (`BaseScene.alive` false, `BaseScene.signal` aborts) and drops every pending `ctx.fade.hold` (resolves `false`). In scene code wait with `await this.wait(s)` (game time; `false` once the scene has exited: `if (!(await this.wait(2))) return;`), change scene with `this.requestScene(id, opts)` (dropped once the scene has exited), and after any other await (e.g. `ctx.dialogue.play`, which resolves `false` when QUIT TO TITLE stops it) check the result and `this.alive` before acting.
- `ctx.scenes.cancel()` drops every change not yet entered (the request, the queued goTo, a load in flight: no enter, no autosave). QUIT TO TITLE uses it.
- `ctx.scenes.entry` says how the scene was entered (`spawn`, `checkpoint`, `restored`, `fired`, `backdrop`).
- Fades: out = option > old scene's scenes.json `fadeOut` > 0.6 s; in = option > new scene's `fadeIn` > 0.8 s; 0 = hard cut. Trigger and cutscene `"scene"` take `fadeOut`/`fadeIn` too.
- Starting black: SceneManager fades in only if nothing touched `ctx.fade` during `enter()`, the systems' `onSceneEnter` and `scene:enter` (it compares `fade.changes`); a scene that calls `ctx.fade.cut(1)` there stays black until it fades in itself.
- Reset on scene exit (`SceneManager.resetSceneState`): `activeCamera = player.camera`, `player.controlsCamera = true`, `player.tuning = DEFAULT_TUNING` (in place), `input.clearLocks()`, `moveScale = lookScale = 1`, `renderer.resetPost()` (static, desaturate, scanlines, tape damage, vignette, chroma bleed, grade, shadow tint, affine, exertion). Game re-applies the player's PS1 strength and brightness and clears the compact caption band and prompt; AudioSystem brings every bus fade back to 1. A scene sets what it needs again in `enter()`.
- Scene assets: declare `readonly assets = ['tex.x', 'model.y']` on a BaseScene subclass; SceneManager preloads them before `load()`. `getTexture`/`getModel` on an id with a real `src` not loaded yet return a placeholder for that call only (and start the load), so list everything a scene uses.
- Asset clones share geometry with the cache (`userData.shared`): never dispose it; `BaseScene.dispose` skips them. A mesh given geometry of its own (a baked copy) goes through `this.ownGeometry(mesh, geo)` so dispose frees it; skinned clones' skeletons (bone textures) are always freed. The smoke test checks `renderer.info.memory` stays flat across scene reloads.

**Cutscenes, triggers, scares**
- Cutscene cameras: set `ctx.activeCamera` to your camera and back to `ctx.player.camera` when done. Pause works in `cutscene` and returns to it.
- Play a cutscene with trigger action `{ "do": "cutscene", "id" }` or `await ctx.cutscenes.play(id)`: `true` at its end (played through or skipped), `false` when stopped (another play, scene exit, QUIT TO TITLE). Events `cutscene:start`, `cutscene:end { completed, skipped }`.
- CutsceneSystem owns state `cutscene` (a resume to `playing` while one runs becomes `cutscene`, and back; `ctx.setState` (core/stateSetter.ts) queues a change made inside a `game:state` handler until every listener has heard the one in progress, so no listener hears the correction before its cause) and runs on game time from `update(dt)`; events fire in `t` order (t = 0 inside `play()`); a long frame fires all it passed.
- Shots: `"third"` is a hard cut to `from` through `ctx.cutscenes.camera` (4:3), eased to `to` over `duration` (`linear in out inOut`); `"first"` cuts back, or with `duration` glides into the player's live eye pose and hands over on the matching frame. Without a `"first"` event the end cuts back; after a `"scene"` event the shot, the lock and the cinematic HUD hold through the fade-out until the scene exits.
- The first-person hand-over (a `"first"` cut, or the frame its glide lands) releases the cutscene: the `cutscene:` lock, the HUD and state `playing` come back there, not at `duration`; skipping ends. Only state events (`flag objective emit post music`: validate.ts `AFTER_HANDOVER_EVENTS`) may follow it, and no camera after `"first"` (validated); they all fire AT the hand-over, before the HUD comes back (the objective line returns already changed; a post tween or music fade runs its duration from there); the run still ends at `duration`.
- Edit like film: hard cuts on a sound (`"sound"` at the cut's `t`), held shots, slow pushes; always end with a `"first"` glide (about 1.4 s, `inOut`), never a pop back to the eyes.
- Actors: a scene calls `ctx.cutscenes.registerActor(id, object, { poses?, atPlayer?, idle? })` in `enter()`; the cutscene lists them in `"actors"`. `atPlayer` (Leah's body, `model.leah`) is placed where she stands on `"show"` and hidden whenever the shot is back in her eyes; `idle(obj, t)` animates it each frame (no allocations). Unknown actor or pose: one warning, no crash.
- Skippable cutscenes: hold Interact ~1 s (a key held from before must be let go first); hint top-right (`ui.json hud.skipHold`, the bound key / pad button) for the first 3 s and while held. A skip never cuts: the run's lines/sounds and their captions stop at once, the picture fades to black (`SKIP_FADE_OUT` 0.3 s, game time), the end state is applied once the picture is fully black (`fade.level` 1; flags, objectives, emits, music, actors, post `to` values, skipped fades, the `"scene"` change), that frame is drawn at 100 % black, then from the next frame it fades in (`SKIP_FADE_IN` 0.4 s) unless the end state is black or the scene changes. A `"sound"` event's caption belongs to the run (taken down with the sound). `stop()` also fades cutscene music out.
- A cutscene hides the objective line and prompt (`hud.setCinematic`); a `"card"` event is a centred title card (`hud.showCard`, game time). `"emit"` fires `custom` like a trigger. `"scene"` must be the last event (validated). Validated too: `"sound"`/`"music"` assets are audio (music on the music bus), a `"card"` has a positive `duration`, a `"sequence"` is never a `lockInput` one (the cutscene's lock covers it).
- cutscenes.json is engine-agnostic (Unreal Level Sequencer rebuild): seconds, metres in the world frame documented in schema.ts (+Y up, -Z forward), camera keys as pos/lookAt/fov (a `"third"` cut's `from` always carries `fov`, validated), actors and lines by id. Any event may carry an optional `"name"` (starts with a letter, unique in its cutscene): its stable `DT_CutsceneEvents` row `<cutscene>_<name>`; without one the row is `<cutscene>_<t in centiseconds>_<do>[_n]`, so inserting an event renames nothing else. An emit payload's `pos` / `offset` 3-vectors are world-frame metres (exported converted); other numbers pass through as written.
- A cutscene `"post"` event animates one scene-owned renderer parameter (`PostParam`: `desaturate staticAmount tapeDamage grade vignette chromaBleed scanlines`). Fades go through `"fade"`; PS1 strength is the player's setting and is never animated.
- Scares: trigger action `{ "do": "scare", "id": "<ScareId>" }` emits `scare:play`. Timer triggers `{ "shape": "timer", "after": <s> }` fire once after that much game time in the scene.
- Box triggers may have `onExit` actions (run when Leah leaves after the box fired that visit).
- Objectives belong to their scene: leaving clears the objective and its line; the next scene's `"objective"` (absent or `null` = none) is set on entry, a restore's saved objective after that, so the entry autosave stores the right one.

**Saves and game flow**
- `ctx.save.write({ scene, spawn?, checkpoint? })` saves (SaveData v2: objective and flags; a checkpoint also the fired trigger ids, `triggers.firedIds()`) only for scenes in `scenes.json` `order` (`test_room` never saves, except with `?testsave`). Opening the page never saves; walking into a scene autosaves; trigger action `{ "do": "checkpoint", "id", "spawn" }` saves in place. Event `save:written`.
- `ctx.save.restore()` returns to the saved scene/spawn/objective (a checkpoint restore also re-marks its fired triggers, so one-shot dialogue and scares don't repeat): from the title with `goTo`, during play (a chase restart) through `scenes.request`, the saved flags loaded right after the old scene's exit.
- Title backdrop: scenes.json `titleBackdrop` (optional; absent or without a file = `startScene`) is loaded behind the title card with `backdrop: true`; its scene's `titleView { pos, look, fov? }` frames the still key-art shot (Game sets `ctx.activeCamera` on `scene:enter`; scene exit puts the player camera back). PRESS START with no save starts a new game unless the scene behind is already a playable one (`?scene=`, `entry.backdrop === false`).
- `ctx.game.newGame()` (from a click/key handler: it asks for pointer lock and the audio unlock) clears save and flags and plays the first scene in `order` with a file (else `startScene`).
- `ctx.game.toTitle()` (QUIT TO TITLE): stops dialogue and the phone, `pause.toMenu()`, cancels any pending scene change, fades to the title backdrop, shows the title card; the save is untouched.
- Pause: `game.pause` (PauseController) owns it: the menu, a hidden tab (audio held, state kept), a lost WebGL context (game stops behind NO SIGNAL; on restore play resumes in place, nothing reloads; a pause card that was also open stays until the player resumes). Esc/Start/B on the pause card resume.

**Screen and HUD**
- Fades: `ctx.fade.to(level, seconds, color?)` returns a Promise (`false` if superseded), `ctx.fade.cut(level)`, `ctx.fade.hold(s)`; game time, drives the post shader. No other fade API.
- Static: `renderer.setStatic('owner', x)` per source, summed; cleared on scene exit.
- Captions: `hud.showCaption(text, s, { dialogue?, priority? })`; priority `threat` > `info` > `ambience` (subtitles.json `captions[].priority`): at most 2 sfx captions, 1 beside a line, 1 ambience (dimmer, smaller); the same caption again extends its time. All subtitles stay in the bottom band, captions drawn above the line.
- Captions never rise: `hud.setCaptionLow(true)` (a figure close and in view) drops the band to the bottom of the view (title-safe margin: `--safeb`, 5 % of the view height in whole HUD pixels, `TITLE_SAFE`; thinner and wider plates, no ambience), keeping the player's size and the usual order (sound caption above the line); scene exit turns it off. `setCaptionLift(v)` is a deprecated alias (v > 0 = low). Plate opacity: setting `subtitleBackground` (`--subbg`).
- Phone panel: `hud.showPhone(caller, 'incoming' | 'dialing' | 'connected' | 'missed', secondsIn?)`; status words are ui.json `hud.phone*`; the timer counts only while connected; `hud.setPhoneHint(key, 'answer' | 'callBack')`. While it is up the subtitle band moves left of it (>= 8 HUD px of air) and every plate is balanced (`balancePlate`: the narrowest width with the same line count, so no one-word widows).
- Phone calls (dialogue.json `phoneCall`): `ring` (`true` or `{ pattern, maxRings, pickup, callBack, volume }`) rings `sfx.phone.ring` in an on/off pattern (default double ring `[0.4, 0.2, 0.4, 2.0]`) with "[Phone ringing]" up the whole time; Phone answers: the ring and caption stop, pickup click (`sfx.phone.pickup`), the open line's hiss (`amb.phone.line`, voice bus) under the call, `onAnswer` trigger actions (e.g. the next objective), `pickup` s (0.5) before the first word. After `maxRings` cycles it is missed (panel MISSED, no clock: the call clock shows only while connected; `onMissed` actions); Phone redials (CALLING, ring-back in the earpiece for `callBack` s), then the same connect. When the last line has played Leah hangs up (the handset clack, softer) and `onEnd` actions run (the test call completes its objective); a call stopped or preempted runs none. The ring bursts are scheduled on the audio clock (`PlayOptions.at` / `until`, up to 0.12 s ahead; the AudioContext is suspended on pause, so the pattern freezes with it), so the pattern never jitters with the frame rate; without a running context, game time steps it. After a resume whose context is not running yet (a pad press is not a gesture) the ring is held like a cutscene holds it for up to `RING_AUDIO_GRACE` (1.5 s), then rings on game time with caption and hint but no bursts while the context is stopped (none queue up to sound at once). Only a call touches the ANSWER / REDIAL hint (an examine ending on `main` leaves it up); it relabels when the player switches between keyboard and pad. A cutscene (or its held shot after a `"scene"` event: `cutscenes.holdsPlayer`) holds the ring: silent, uncaptioned, count frozen, Phone ignored, the scheduled bursts stopped; and holds the panel off screen (`hud.setPhoneHeld`: state and clock kept), so no INCOMING sits over a shot.

**Audio**
- The AudioContext is created on the first `audio.unlock()` (a gesture: PRESS START / CONTINUE / NEW GAME; with `?autostart` when play starts); until then `audio.ctx` is null (`audio.started` false) and assets decode on an OfflineAudioContext. `audio.setMono(on)` works before the context exists.
- Footsteps play at `stepLevel(intensity)` (`STEP_LEVELS`, dB vs a walk; measured at the output over 5 ms vs a concrete walk: crouch -10.3 (with its 2 kHz low-pass; ~5.4 dB over the test room's bed over 50 ms), run +5.8 with a little low thump, settle -13.5, landing +1, water walk +2.7 (soft-clipped synth: splashing is louder than concrete), per-step jitter `stepJitterDb(I)` +-1.6 dB on a walk, +-1.0 crouched or running (2-3 dB across eight steps)). Leah's dry body sounds (steps, thump, breath, wading) share one soft clipper (`STEP_KNEE_DB` -10 / `STEP_CEIL_DB` -7.2) so gameplay peaks stay at or under -8 dBFS before the make-up; keep new body sounds on it (`bodyDry`; steps and wading enter through `stepDip`). `play(id, { threat: true })` (a suit's static near Leah) enters `threatIn` at unity, passes its own copy of that clipper, then its duck make-up gain (`threatPost`, after the clipper, so speech never drives the static into it), then the effects bus, where the gameplay ceiling sums it with Leah's steps; the footstep reverb sends have their own copy. Headroom for the run came out of the walk and the room bed (test room hum 0.062), never from clipping harder.
- Gameplay make-up and ceiling: the effects bus and the reverb return enter `gameplayIn`, a make-up gain of `GAMEPLAY_MAKEUP_DB` +5 (after every body/threat clipper), then one more soft clipper (`GAMEPLAY_KNEE_DB` -7.5 / `GAMEPLAY_CEIL_DB` -4.5) before the master; voice and music skip both. Measured at the output (BS.1770): room bed -32.7 LUFS, a walk -26.1 (steps -13.5..-19.6 dBFS over 5 ms), a run -18.9 (momentary max -15.2, peaks -5.5 dBFS). The three jump scares play with `{ scare: true }` (scareVol -> master, no make-up): momentary max -8.3 LUFS, about +7 LU over a run and ~24 LU over the bed (the -3 dBFS compressor still guards the output).
- Output safety clipper: the last node (`outputNode`) after the compressor, a soft clip transparent below `SAFETY_KNEE_DB` -4.5 (above the gameplay ceiling) and never above `SAFETY_CEIL_DB` -1 dBFS (no oversampling); three stacked scares at volume 4 measured -1.07 dBFS peak. Inaudible in play.
- Speech ducking: `audio.duck(owner, on)`; DialogueSystem holds `dialogue:<channel>` while a spoken line is up (voiced or placeholder; `type: "sound"` lines don't; a line with no voice file plays `sfx.voice.murmur`, a looping formant murmur on the voice bus, pitch by speaker, `MURMUR_PHONE_VOLUME` 0.3 through the phone filter, faded out at the line's end, so the duck always has a voice under it), and through a pause shorter than `DUCK_GAP_HOLD` (1.5 s) before the next spoken line of the sequence (no swell-and-drop between lines); a longer delay, a `waitFor` or a sound line releases it at once. The effects bus and its reverb sends drop `VOICE_DUCK_DB` -7 (smooth attack ~80 ms, release ~400 ms, audio clock: holds while paused); threat voices (`{ threat: true }`) drop only `THREAT_DUCK_DB` -3.5 (a make-up gain on `threatPost`, after the threats' clipper, and `threatWet`, gliding with the duck), so a figure stays present under speech; music, voice and scares never duck; scene exit releases it.
- Eater static by distance: `threatGain(d)` (src/audio/threatCurve.ts): 3.15 dB/m from 6.2 to 2 m, +5.2 dB from 8 to 7 m where it surfaces (quadratic onset, -58 dB at 12 m, silent past ~13 m), already over Leah's walking floor at 8 m; inside 2 m it keeps rising (`lift` 0.5: +3.6 dB from 2 to 1 m measured, it used to plateau) and the closest level stays under the gameplay knee. Its sound is `sfx.static.suit` (synth `suitStatic`: crackle, a 60 Hz rasp and a buzz under band-limited hiss), distinct from a TV's plain hiss (`sfx.static.tv`). Every suited figure uses it (rolloff 0 on its panner). A scene with a threat also calls `audio.setThreatDistance(owner, d)` every frame (null = gone; cleared on scene exit): Leah's steps and wading dip `STEP_DIP_DB` -6 around 3.6 kHz (`stepDipDb(d)`: from 11 m, full at 8 m), their reverb send `STEP_DIP_WET_SCALE` x2 deeper and broader (the corridor tail between steps was the floor), so her footfalls don't mask the static (measured between walking steps, 1.5-7 kHz, corridor walks: +2.9..+4.0 dB every metre from 8 to 2 m, -44 dBFS at 8 m; 2-7 kHz from the room side: +2.7..+5.0). Keep a scene's bed out of 1.5-7 kHz (the test room's distant rain is low-passed at 1.1 kHz).
- AudioParam automation: `ramp()` (linear) never uses `cancelAndHoldAtTime`: in Chromium, called every frame, it restarted ramps from near zero (the figure's static sawtoothed 10-100 %). Use `ramp`/`glide` for anything driven per frame.
- Handles: `play()` returns an `AudioHandle`; `stop(fade?)` or `stop({ fade, keepCaption })` also takes the sound's caption down at once (unless `keepCaption`, or another sound with the same caption still plays; a sound that ends by itself leaves its caption to run out). Use it when a sound is cut short (cutscene skip, an answered ring).
- Placeholder kind `"synth"` (`"synth": "scare" | "phoneRing" | "phoneClick" | "lineHiss" | "cineBed" | "cineTone" | "cineDrone" | "suitStatic" | "murmur" | "ringBack" | "fabric"`, placeholderAudio `synthNamed`, levels in `SYNTH_LEVELS`, unit-tested on the rendered buffer). Ids: `sfx.scare.sting` (the jump-scare placeholder: play with `{ scare: true }`, a hit held `SCARE_HOLD` 0.12 s, a decaying tail (gone by ~1.4 s) and a 120 -> 40 Hz impact layer about level with its 1-3 kHz body; -7 dBFS over 5 ms in the buffer, momentary max ~-8.3 LUFS at the output); `sfx.phone.ring` (one ring burst of an old bell phone, `RING_BURST` 0.4 s: a 20 Hz clapper trill that rings down by 0.4 s; DialogueSystem's `phoneCall.ring.pattern` makes the double ring; momentary max ~-18 LUFS in play at `ring.volume` 1; a redial's ring-back is `sfx.phone.ringback`, 400 + 450 Hz, ~-32 dBFS in the earpiece); `sfx.phone.pickup` (handset lifted: clack + hook switch, 0.3 s, peaks ~-18 dBFS); `amb.phone.line` (open-line hiss loop, earpiece band, 9 s so it never audibly repeats: -31 dBFS in the buffer, ~-44 dBFS as DialogueSystem plays it, volume 0.07 through the phone chain); for cutscene sound design, `amb.cine.bed` (music bus, loop: a low sour drone and dark room air, a seamless 10 s loop, `CINE_BED_SEC`; ~-29 dBFS RMS at the output: start it with a cutscene `"music"` play, end it with `"fade"`) and `sfx.cine.tone` (effects bus, 3 s: a soft low swell with a sub thump at its crest `CINE_TONE_CREST` 0.6 s in, so a `"sound"` event 0.6 s before a cut or the glide back lands on it; ~-19 dBFS over 300 ms at the output); `sfx.cutscene.drone` (synth `cineDrone`: a cut's drone with 110/165/220 Hz partials and a 300 Hz-1.5 kHz air band over a sub 6 dB down, a 0.12 s swell, so it carries through a laptop's ~180 Hz high-pass: the corridor cutscene's first shot ~2.5 dB over the walk before it at hp180, not a +13 dB jump); `sfx.voice.murmur` (placeholder voice, above); `sfx.brush.fabric` (Leah brushing a soft prop). None has a caption. A scene that uses them lists them in its `assets` (the test room does).
- Breath follows stamina with `BREATH_ATTACK` 2.2/s; the release follows the effort's depth (`breathRelease(depth)`, depth = most stamina spent since she was last rested): `BREATH_RELEASE` 0.8/s after a run that emptied her (breath reaches 0.1 about 1 s after stamina refills), easing to `BREATH_RELEASE_SHALLOW` 0.3/s below half spent, so any run over 4 s leaves a 6-8 s tail (6.4-7.6 s measured in the unit test). A run that emptied her stamina blends into a slower second stage (`BREATH_TAIL_RELEASE` 0.25/s below `BREATH_TAIL_FROM` 0.45): panting audible ~10-12 s, slowing all the way.
- Soft props (`BoxCollider.soft`, `prop(..., soft)` / `addModel({ soft })`: the holdall, the mattress) block her but are never stood on (`groundAt` skips them): no step-up or landing on a bag; pushing into one emits `player:brush` (`sfx.brush.fabric`, at most every 0.7 s). Edge landings are debounced: a ground-height change must hold 2 frames (`EDGE_CONFIRM_FRAMES`) and landings are at least `LAND_MIN_GAP` 0.25 s apart.

**Data and tests**
- Dialogue is word for word: `checkScript` (validate.ts) parses `script.md` at the repository root (or `src/data/script.md`) into (scene, speaker, text) lines (`parseScript`: `### P.1 —` / `### 1.3 —` headings, `**SPEAKER (qualifier):** text` paragraphs; inline `*(directions)*` are not spoken). Every non-`test_` line (type `sound` excluded) must equal one whole script line of its scene (`1_1b` reads 1.1) by its speaker (id or display name, quotes and qualifiers dropped): the text without directions, one whole piece between directions, or the line as written; after normalising whitespace, `*emphasis*`, escapes, quote styles and the ellipsis. A fragment, another speaker's line or another scene's fails. Script lines no dialogue line uses are warnings, only for scenes that have dialogue. `type: "sound"` lines must be a bracketed description (`[Curfew sirens]`, checkData). `npm test` and `npm run build` enforce it; with no script.md the check is skipped with one warning.
- Validation is strict: an unknown key in any `src/data/*.json` is an error with a "did you mean" hint. A new JSON key goes into `schema.ts` and `KNOWN_KEYS` in `validate.ts`. Menu/HUD copy lives in `ui.json` (checked for missing strings and bad `{placeholders}`).
- `tsconfig.json` includes `tests/`: the build's typecheck fails on a type error in a test.

## Commands

- `npm run dev`: dev server. Add `?debug=1` for the overlay (`[` `]` change PS1 strength, backtick toggles; the overlay exists only with `?debug` or in dev), `?scene=<id>` to jump to a scene (an id without a scene file falls back to `startScene` with a warning), `?autostart=1` for automated tests (skips the title card, never asks for pointer lock, does not pause when the tab is hidden), `?testsave` to let the test room save (try autosave, the corridor checkpoint, QUIT TO TITLE and CONTINUE).
- `npm run build`: typecheck (src, tests, vite.config.ts), validate `src/data` (the `validate-data` plugin in `vite.config.ts` runs `checkData`; any error fails the build), production build to `dist/` (no source maps).
- `npm test`: Vitest unit tests in `tests/` (Loop, PauseController incl. toMenu, Fade, CaptionStack, Flags, Collision, checkData incl. ui.json, unknown keys and fades, script.md word for word, DialogueSystem timing/preemption/channels/input lock/trigger waits, InteractionSystem cone/line of sight/prompt key/events, ObjectiveSystem scope, SceneManager queue/fallback/fades/start black/state reset/deferred changes/cancel/requests outside play/scene lifetime and wait(), Loop error handling and fault card, Fade.dropHolds, the pad-only audio gesture fallback, InputLocks and pad remap, the PS1 shader patch targets (a three upgrade that renames a chunk fails here), footstep soft clip, TriggerSystem incl. onExit/checkpoints, AssetManager fallbacks, BaseScene dispose, SaveSystem v2 + restore during play, Settings sanitising/bindings/swap, HoldRepeat, CutsceneSystem easing/order/catch-up/lock owner/pause/skip fade and end state/hand-over release/preempt/scene exit/scene event HUD hold/glide back/music stop, phone calls (double ring, held caption, pickup beat, missed + redial, cutscene hold), speech duck through short gaps, balanced subtitle plates, BaseScene ownGeometry and skeleton disposal, cutscene and phone-call validation, the ring on the audio clock, phone onEnd and the panel held in a cutscene, the hand-over firing the state tail, the skip cutting only at full black, queued game:state corrections, PadPresence, the renamed flag action, camera pos = lookAt, the threat make-up after its clipper, the committed Unreal export matching convertAll() and DT_Spawns capsule). Add tests there for pure logic.
- `npm run smoke`: after a build, runs headless Chrome over the test room: errors, data, movement, crouch, walls, LOADING until the scene is up, title/pause/settings/controls cards (Esc resumes; rebinding, cancel, conflicts, the new key walks), settings persistence incl. REDUCE FLASHING and key swap, pad glyphs, subtitles, caption cap/priority and bottom band, `?scene` fallback (no file / unknown id), dialogue preemption, debug gating, the styled no-WebGL boot message, WebGL context loss and restore (NO SIGNAL, no reload, one loop), menus driven by a fake gamepad (pad glyphs in the controls strip, held d-pad auto-repeat, CONTROLS pad note, pad button remap with swap/cancel/persist/DEFAULTS), saves/CONTINUE, PRESS START with no save loading the first scene (not the backdrop), state and post reset after a scene change, owner-keyed input locks across a locked dialogue, a scene that starts black, the prompt's rebound key / pad button, an examine during a phone call, QUIT TO TITLE (also with a scene change pending or in flight: no enter, no save; a fade.hold / dialogue / wait() continuation resolving after it is dropped and PRESS START then starts a fresh new game), a system that throws every frame (the game keeps moving, the fault card shows and clears), captions in the low band near the figure (chosen size, caption above the line, at the bottom, title-safe), the photosensitivity notice on the first title card, whole-pixel font sizes at 1280x960 and 1920x1080, the corridor cutscene (state, third-person camera, `cutscene:` lock, Leah can't walk, Esc pauses and resumes it, the glide back to first person with input, HUD and state handed back on the frame it lands, the skip's fade to black and back with the drone caption gone, hold-to-skip end state), the phone ringing with its caption held and F answering (caption gone, objective moved on, a beat of open line, the plate clear of the panel), GPU memory flat across 4 scene reloads, `?testsave` autosave/checkpoint/CONTINUE; screenshots in `test-results/`. Every check that waits for the game waits on a game-state condition or a count of the game's own frames (`until`, `inPlay`, `onTitle`, `frames`) with a generous timeout (`SMOKE_WAIT` ms, default 45000), so it passes on a loaded machine; the fixed waits left (`waitForTimeout`) are only input hold durations (a key or pad button held down), windows in which nothing may happen (negative checks: a swallowed key, the pause freezing the cutscene clock, a scene staying black) and settle time for CSS animations before a screenshot; screenshots retry once. `PORT=<n>` if 4173 is busy or another `vite preview` of the project runs (it never stops servers it did not start).
- `npm run check`: build, test, smoke.

## Deploy

`.github/workflows/deploy.yml`: on every push to `main` the `test` job runs `npm test`, installs Playwright's Chromium, builds (data validation gates it) and runs the smoke test (screenshots uploaded as the `test-results` artifact); `deploy` publishes to GitHub Pages only if that passes. Pull requests run the same checks without deploying. Concurrency: `main` runs share the `pages` group and are never cancelled mid-deploy; each PR has its own group where a new push cancels the stale run. Repo Settings → Pages → Source must be **GitHub Actions**. Playwright is pinned (`1.63.0`) to match the browsers in the dev container.

## Phase status

- [x] Phase 1: project, PS1 pipeline, first-person controller, test room, asset manifest, JSON data, Pages workflow
- [x] Phase 2: core systems, each shown in the test room: first-person controller, interaction (look cone, line of sight, bound-key prompt), objectives (Tab; they change after the corridor cutscene and when the phone rings), dialogue (`waitFor`, channels, input lock) and phone calls that ring (double ring) until answered with F or missed after `ring.maxRings` (then F redials; `phoneCall.ring`, `onAnswer`, `onMissed`, `onEnd` on hang-up), the cutscene timeline (third-person shots, Leah's stand-in body, timed lines/sounds/post, hold-to-skip, glide back to first person: walk into the corridor mouth), pause/settings/controls menus (rebinding with swap, pad layout, reduce flashing, pad auto-repeat, QUIT TO TITLE), title CONTINUE/NEW GAME, saves + autosave + checkpoints (`?testsave` in the test room), captions with priorities, scene-scoped state reset, scene fades in data, ctx.fade, deferred scene changes, NO SIGNAL on context loss, strict data validation incl. the script.md check. Per the spec, dialogue choices belong to Phase 5, and stealth, chase, the suit static overlay and the scare library to Phases 4-7 (their systems are stubs until then; they are not Phase 2 to-dos)
- [ ] Phase 3: prologue and Act 1 daytime
- [ ] Phase 4: Act 1 nights
- [ ] Phase 5: Act 2 investigation
- [ ] Phase 6: Depot Nine
- [ ] Phase 7: the chase and the ending
- [ ] Phase 8: polish
