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
- 60 fps on a mid-range laptop: under ~150 draw calls and ~50k triangles per scene; no allocations in per-frame code.
- `three` is pinned to an exact version: the PS1 material patch depends on its shader chunk names.

## Architecture map

```
src/main.ts                 boot (#boot LOADING stays up until Game.start has the first scene; a failed start,
                            e.g. no WebGL, is explained there, laid out like the NO SIGNAL card; copy in ui.json "boot")
src/core/                   Game (composition root, GameContext, loop order, ctx.activeCamera, ctx.game.toTitle/newGame), Loop (one rAF
                            chain: start/stop with a generation token, injectable scheduler), PauseController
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
src/assets/                 AssetManager (manifest + fallbacks; clones are userData.shared), placeholderModels
src/audio/                  AudioSystem (buses, 3D, phone filter, captions), placeholderAudio
src/player/                 PlayerController (first person)
src/ui/                     Hud (DOM layers at an integer pixel scale, hudScale; subtitles in the bottom band;
                            captionStack: caption priorities/caps/de-dup on game time; compact low band
                            (setCaptionLow); phone panel states; NO SIGNAL card) + hud.css (reduce-flashing /
                            reduced-motion rules); keyLabel.ts (key names, {placeholder} fill)
src/menus/                  MenuSystem: title (CONTINUE / NEW GAME with a save), pause (QUIT TO TITLE), settings,
                            CONTROLS (key + pad columns, rebinding with swap) cards; controls strip follows the last
                            device; held d-pad/stick repeats (holdRepeat.ts); settingRows.ts lists the settings rows;
                            every word comes from ui.json
src/dialogue, interaction, objectives, cutscenes, stealth, chase, menus, save   one system each
                            (dialogue: 'main' + 'phone' channels, lockInput; interaction: look cone + line of
                            sight, bound-key prompt, interact:focus/use; objectives: scene-scoped)
src/scenes/                 one file per scene (testRoom.ts for now); index.ts finds them with import.meta.glob,
                            scenes.json "module" names the file. No registry to edit.
src/data/                   assets, dialogue, subtitles, scenes, objectives, cutscenes, links, ui (.json), schema.ts, validate.ts
tests/                      Vitest unit tests (npm test)
public/assets/              real asset files go here; reference them from assets.json by path
```

Dialogue line ids: `<scene>_<nnn>_<speaker>`, numbered in tens (`1_3_010_peter`). Voice files are named after the line id: DialogueSystem plays `line.voice ?? "voice.<line id>"`, and a file `public/assets/audio/voice/<line id>.ogg|mp3|wav|m4a` is picked up at build time without a JSON edit (vite.config.ts injects the list as `__VOICE_FILES__`).

Engine conventions later phases build on:
- Game time: systems get `update(dt)` only while playing or in a cutscene; never use `setTimeout`/`setInterval` for gameplay timing (pause and hidden tabs must freeze it). HUD timers run from `hud.update(dt)`.
- `ctx.dialogue.play(id, { channel? })` preempts whatever is playing on the same channel and resolves `true` when finished, `false` when stopped/preempted (generation token per channel); `dialogue:sequenceEnd` carries `completed`. Channels: `'phone'` (default for a `phoneCall` sequence) and `'main'` (everything else, incl. examine lines), so a call keeps going while Leah examines things or talks in the room; both subtitles show. `stop()` stops both, `stop(channel)` one; `currentOn(channel)`. A sequence with `"lockInput": true` disables move and look while it plays (`dialogue.inputLocked`; examines are refused meanwhile).
- Interaction: an interactable offers its prompt when looked at (view cone dot > 0.97) within 2 m and nothing solid is in between (`collision.raycast` from the eye, stopping `radius` short of `pos`, so the object's own collider or the crate under it never hides it). The prompt key is `settings.binding('interact')` (via `keyLabel`), or `ui.json controls.pad.interact` when `input.lastDevice === 'gamepad'`. Events `interact:focus { id|null }` and `interact:use { id }` (payload objects reused).
- Objectives belong to their scene: leaving a scene clears the objective (and its line); the next scene's `"objective"` (absent or `null` = none) is set on entry, a restore's saved objective after that, so the entry autosave stores the right one.
- Cutscene cameras: set `ctx.activeCamera` to your camera and back to `ctx.player.camera` when done. Pause works in the `cutscene` state and returns to it.
- Scares: trigger action `{ "do": "scare", "id": "<ScareId>" }` emits `scare:play`; timer triggers `{ "shape": "timer", "after": <s> }` fire once after that much game time in the scene.
- `waitFor: { trigger }` on a dialogue line is satisfied at once if Leah is already inside that box or the trigger has already fired (`ctx.triggers.isInside(id)` / `hasFired(id)`).
- Scene assets: declare `readonly assets = ['tex.x', 'model.y']` on a BaseScene subclass; SceneManager preloads them before `load()`. `getTexture`/`getModel` on an id with a real `src` that is not loaded yet return a placeholder for that call only (and start the load), so list everything a scene uses.
- Asset clones share geometry with the cache (`userData.shared`): never dispose a shared mesh's geometry; `BaseScene.dispose` skips them.
- Captions: `hud.showCaption(text, s)` is a sound-effect caption (max 2 on screen, 1 beside a line, drawn above the line); dialogue "sound" lines pass `dialogue = true`. All subtitles stay in the bottom band.
- Settings: `padInvertY` (Input reads it), `subtitleBackground` (Hud), `monoAudio` (AudioSystem.setMono) beside the original ones. Add a key to `SettingsData` + `DEFAULT_SETTINGS`, and its range to `SETTING_RANGES` (numbers) or `SETTING_ENUMS` (strings) so stored values are sanitised. Keys: Settings owns the defaults, alternates and reserved keys; Input builds its map with `resolveKeyMap` (Game calls `input.attachSettings` at start, so rebinding is live from the title screen); show keys to the player with `settings.binding(action)` (= `primaryKey`).
- Pause: `game.pause` (PauseController) owns pausing: the menu, a hidden tab (audio held, state kept) and a lost WebGL context (game stops behind the NO SIGNAL card; on restore play resumes directly in place, no pause card: nothing reloads; if the pause card was also open, it stays until the player resumes). Esc/Start/B on the pause card resume. QUIT TO TITLE calls `ctx.game.toTitle()` (stops dialogue and the phone, `pause.toMenu()`, fades to the title backdrop = `startScene`, shows the title card; the save is untouched). `ctx.game.newGame()` (from a click/key handler: it asks for pointer lock and the audio unlock) clears save + flags and plays the first scene with a file.
- Fades: `ctx.fade.to(level, seconds, color?)` returns a Promise (`false` if another fade superseded it), `ctx.fade.cut(level)`, `ctx.fade.hold(s)`; it runs on game time and drives the post shader. There is no other fade API (`hud.setFade` is gone).
- Scene changes: `ctx.scenes.goTo(id, opts)` with `GoToOptions { spawn, autosave, checkpoint, objective, restored, fadeOut, fadeIn }` fades out, swaps, fades in. From inside an update (triggers, scenes, systems) use `ctx.scenes.request(id, opts)`: the change is applied by `scenes.flush()` after the frame's systems ran, and `scenes.changePending` stops further trigger actions/systems that frame. A trigger `"scene"` action is deferred this way; validation rejects actions after it. `ctx.scenes.entry` says how the current scene was entered.
- Scene fades: fade out = option > the old scene's scenes.json `fadeOut` > 0.6 s; fade in = option > the new scene's `fadeIn` > 0.8 s; 0 = hard cut. Trigger `"scene"` actions and cutscene `"scene"` events take `fadeOut` / `fadeIn` too. Starting black: SceneManager fades in only if nothing touched `ctx.fade` during `enter()`, the systems' `onSceneEnter` and `scene:enter` (it compares `fade.changes`); a scene that calls `ctx.fade.cut(1)` there stays black until it fades in itself.
- Scene-scoped engine state is reset when a scene exits (`SceneManager.resetSceneState`): `ctx.activeCamera = player.camera`, `player.controlsCamera = true`, `player.tuning` back to `DEFAULT_TUNING` (assigned in place), `input.setEnabled(true, true)`, `input.moveScale = lookScale = 1`; AudioSystem brings every bus fade back to 1 on `scene:exit`; Game clears screen static, the compact caption band and the prompt. A scene sets what it needs again in `enter()`.
- Saves: `ctx.save.write({ scene, spawn?, checkpoint? })` (SaveData v2 also keeps the objective and flags) only for scenes in `scenes.json` `order` (so `test_room` never saves); opening the page never saves, walking into a scene autosaves, and trigger action `{ "do": "checkpoint", "id", "spawn" }` saves in place. `ctx.save.restore()` goes back to the saved scene/spawn/objective: from the title card with `goTo`; during play (a chase restart) through `scenes.request` (end of frame, never mid-update), the saved flags loaded right after the old scene's exit. Event `save:written`.
- Box triggers may have `onExit` actions (run when Leah leaves after the box fired that visit).
- Captions: `hud.showCaption(text, s, { dialogue?, priority? })`; priority `threat` > `info` > `ambience` (subtitles.json `captions[].priority`): at most 2 sfx captions, 1 beside a line, 1 ambience (dimmer, smaller); the same caption again extends its time. Captions never rise: `hud.setCaptionLow(true)` (a figure close and in view) pins the band's top edge at 86.25 % of the view and stacks downward (line first, one sound caption, no ambience, one font pixel smaller); scene exit turns it off. `setCaptionLift(v)` is a deprecated alias (v > 0 = low). Plate opacity: setting `subtitleBackground` (`--subbg`). Static: `renderer.setStatic('owner', x)` per source, summed; cleared on scene exit.
- Phone panel: `hud.showPhone(caller, 'incoming' | 'dialing' | 'connected', secondsIn?)`; the status words are ui.json `hud.phone*`; the call timer counts only while connected.
- Audio: the AudioContext is created lazily on the first `audio.unlock()` (a user gesture: PRESS START / CONTINUE / NEW GAME; with `?autostart` when the state becomes playing); until then `audio.ctx` is null (`audio.started` false) and assets decode on an OfflineAudioContext. MONO AUDIO (setting `monoAudio`) calls `audio.setMono(on)` at start and on change (callable before the context exists). Footstep loudness follows `stepLevel(intensity)` (AudioSystem `STEP_LEVELS`, dB vs a walking step: crouch about -10 dB with a 2 kHz low-pass, run about +6 dB with more low thump). Breath follows stamina with `BREATH_ATTACK` 2.2/s and `BREATH_RELEASE` 0.25/s (PlayerController: ~4 s release, the body lags the meter).
- Dialogue is word for word: `checkScript` (validate.ts) checks every non-`test_` line (type `sound` excluded) against `script.md` at the repository root (or `src/data/script.md`), after normalising whitespace, `*emphasis*`, escapes, quote styles and the ellipsis. `npm test` and `npm run build` enforce it; with no script.md the check is skipped with one warning.
- Data validation is strict: an unknown key in any `src/data/*.json` is an error with a "did you mean" hint. A new JSON key goes into `schema.ts` and `KNOWN_KEYS` in `validate.ts`. Menu/HUD copy lives in `ui.json` (checked for missing strings and bad `{placeholders}`).
- `settings.padLayout` is `standard` or `southpaw` (southpaw swaps the sticks; `padSticks(layout)`); rebinding a key that another action uses swaps them (`settings.bindSwap`). `settings.reduceFlashing` must be honoured by anything that flickers or flashes.

## Commands

- `npm run dev`: dev server. Add `?debug=1` for the overlay (`[` `]` change PS1 strength, backtick toggles; the overlay exists only with `?debug` or in dev), `?scene=<id>` to jump to a scene (an id without a scene file falls back to `startScene` with a warning), `?autostart=1` for automated tests (skips the title card, never asks for pointer lock, does not pause when the tab is hidden).
- `npm run build`: typecheck, validate `src/data` (the `validate-data` plugin in `vite.config.ts` runs `checkData`; any error fails the build), production build to `dist/` (no source maps).
- `npm test`: Vitest unit tests in `tests/` (Loop, PauseController incl. toMenu, Fade, CaptionStack, Flags, Collision, checkData incl. ui.json, unknown keys and fades, script.md word for word, DialogueSystem timing/preemption/channels/input lock/trigger waits, InteractionSystem cone/line of sight/prompt key/events, ObjectiveSystem scope, SceneManager queue/fallback/fades/start black/state reset/deferred changes, TriggerSystem incl. onExit/checkpoints, AssetManager fallbacks, BaseScene dispose, SaveSystem v2 + restore during play, Settings sanitising/bindings/swap, HoldRepeat). Add tests there for pure logic.
- `npm run smoke`: after a build, runs headless Chrome over the test room: errors, data, movement, crouch, walls, LOADING until the scene is up, title/pause/settings/controls cards (Esc resumes; rebinding, cancel, conflicts, the new key walks), settings persistence incl. REDUCE FLASHING and key swap, pad glyphs, subtitles, caption cap/priority/lift and bottom band, `?scene` fallback (no file / unknown id), dialogue preemption, debug gating, the styled no-WebGL boot message, WebGL context loss and restore (NO SIGNAL, no reload, one loop), menus driven by a fake gamepad (pad glyphs in the controls strip, held d-pad auto-repeat, CONTROLS pad note), saves/CONTINUE, state reset after a scene change, a scene that starts black, the prompt's rebound key / pad button, an examine during a phone call, QUIT TO TITLE, captions in the low band near the figure, whole-pixel font sizes at 1280x960 and 1920x1080; screenshots in `test-results/`. `PORT=<n>` if 4173 is busy or another `vite preview` of the project runs (it never stops servers it did not start).
- `npm run check`: build, test, smoke.

## Deploy

`.github/workflows/deploy.yml`: on every push to `main` the `test` job runs `npm test`, installs Playwright's Chromium, builds (data validation gates it) and runs the smoke test (screenshots uploaded as the `test-results` artifact); `deploy` publishes to GitHub Pages only if that passes. Pull requests run the same checks without deploying. Concurrency: `main` runs share the `pages` group and are never cancelled mid-deploy; each PR has its own group where a new push cancels the stale run. Repo Settings → Pages → Source must be **GitHub Actions**. Playwright is pinned (`1.63.0`) to match the browsers in the dev container.

## Phase status

- [x] Phase 1: project, PS1 pipeline, first-person controller, test room, asset manifest, JSON data, Pages workflow
- [ ] Phase 2: core systems. Done so far: pause/settings/controls menus (rebinding with swap, pad layout, reduce flashing, pad auto-repeat, QUIT TO TITLE), title CONTINUE/NEW GAME, saves + autosave + checkpoints, phone HUD, captions with priorities, dialogue with `waitFor`, channels and input lock, interaction (look cone, line of sight, bound-key prompt), scene-scoped state reset, scene fades in data, ctx.fade, deferred scene changes, NO SIGNAL on context loss, strict data validation incl. the script.md check, Input honouring `padLayout`. Still to do: dialogue choices, and the stealth, chase and cutscene systems (stubs today)
- [ ] Phase 3: prologue and Act 1 daytime
- [ ] Phase 4: Act 1 nights
- [ ] Phase 5: Act 2 investigation
- [ ] Phase 6: Depot Nine
- [ ] Phase 7: the chase and the ending
- [ ] Phase 8: polish
