# Unreal Engine 5 handoff

The browser demo is the playable prototype and the content source of truth. This page maps
each part of it to the Unreal feature that replaces it. Each system's module comment holds
its full behaviour; this is the index.

## Coordinates and units

| | three.js demo (`src/data`, runtime) | Blender source (`art/`) | Unreal |
| --- | --- | --- | --- |
| Units | metres | metres | centimetres |
| Up | +Y | +Z | +Z |
| Forward | -Z (Leah at yaw 0) | -Y (characters face -Y) | +X (actors), +Y (skeletal meshes, as the Mannequin) |
| Right | +X | +X (character's left is +X) | +Y |
| Handedness | right | right | left |
| Yaw | degrees, positive turns left | | degrees, positive turns right |

Data conversion (`tools/export-unreal/convert.mjs`, the one place it lives):

```
UE.X = -z * 100     UE.Y = x * 100     UE.Z = y * 100      (determinant -1: handedness flip)
UE yaw = -yaw
box size (sx, sy, sz) m  ->  BoxExtent (sz, sx, sy) * 50 cm   (half size)
vertical fov v (4:3)     ->  horizontal fov 2 * atan(tan(v / 2) * 4 / 3)
```

Characters: the FBX keeps Blender's frame and Blender's metres. Vertex positions and bone
translations are written in metres (Leah's head top is at 1.688 in the file, the suited figure's
at 1.913); the file's GlobalSettings declare `UnitScaleFactor` 100 (one file unit = 100 cm) and
the axes Z up / -Y forward (UpAxis +Z, FrontAxis +Y, CoordAxis -X); the armature node is at scale 1.
Unreal's FBX importer applies the unit factor, so at *Import Uniform Scale* 1.0 Leah arrives
168.8 cm tall. `charkit.assert_fbx_unreal` reads each written FBX back with Blender's FBX parser
and fails the build if any of this is not so. With *Convert Scene* on and *Force Front XAxis*
off, Unreal imports the character facing +Y, the way the UE5 Mannequin faces, so a
Mannequin-based Character Blueprint uses the mesh with its usual -90 degree yaw on the mesh component.

## Content data -> DataTables

`npm run export:unreal` writes `art/export/unreal/data/DT_*.json` (DataTable JSON import:
an array of rows, `Name` = row name) and the same tables as CSV (structs in Unreal text
format). Ids are the row names and stay stable; times are seconds; positions are converted.
The committed tables are checked against the data by `npm test` (`tests/exportUnreal.test.ts`
compares every file with `convertAll()`): run `npm run export:unreal` after any change in `src/data`.
Nothing is dropped silently: every scene key (`KNOWN_KEYS.scene` and its nested objects) and every
cutscene event key must map to a column in `SCENE_COLUMNS` / `CUTSCENE_EVENT_COLUMNS` (convert.mjs),
or the export test fails; a new key in the schema needs its column first.
Action and event names are shared between tables: a flag is set with `"do": "flag"` both in
trigger/interactable/phone actions and in cutscene events (one enum in Unreal).
Create one row struct per table with these fields (types: `FString`, `int32`, `float`,
`bool`, `FVector`, `FRotator`, `TArray<FString>`; JSON-in-a-string fields hold
conditions/actions/payloads verbatim, with any `pos`/`yaw` converted to `Location`/`Yaw`):

| Table | Row name | Fields |
| --- | --- | --- |
| `DT_Dialogue` | line id (`1_3_010_peter`) | Sequence, Order, Type, Speaker, SpeakerName, Text, Direction, Delivery, Voice (`S_<line id>`), Sound, Delay, Duration, WaitTrigger, WaitEvent, WaitFlag, WaitTimeout, Condition, Choices |
| `DT_DialogueSequences` | sequence id | Scene, PhoneCaller, PhoneRing, RingPattern (seconds on/off, defaults filled in), MaxRings (0 = rings until answered), Pickup, CallBack, OnAnswer, OnMissed, OnEnd (actions, JSON), LockInput, Progression (the scene's progress waits on it: no interactable is usable while it plays, other plays wait for it), Lines (line ids in order) |
| `DT_Captions` | caption id | Text, Seconds, Priority (`threat` > `info` > `ambience`), OncePerScene |
| `DT_Objectives` | objective id | Text, DisplaySeconds |
| `DT_Scenes` | scene id | Title, Module (the scene file; in Unreal the level, '' = not built), Order (-1 = not in the demo flow), Next, Objective, FadeIn, FadeOut, HasEnvironment, FogColor, FogStartCm, FogEndCm, Background, AmbientColor, AmbientIntensity (the scene's ambient light), SuitOn, SuitStrength, IsStartScene, IsTitleBackdrop, HasTitleView, TitleView (the title key-art camera: a camera key struct as `From`/`To` below, fov 50 when not authored; HasTitleView false = the default spawn's view) |
| `DT_Spawns` | `<scene>__<spawn>` | Scene, Spawn, Location (Leah's FEET: the floor point), Yaw, CapsuleLocation (Location + CapsuleHalfHeightCm: a Character's actor location is its capsule centre, so spawn there), CapsuleHalfHeightCm (87.5), CapsuleRadiusCm (30) |
| `DT_LightZones` | `<scene>__<index>` | Scene, Index, Location (centre, the authored height: usually the floor), RadiusCm: the lit areas StealthSystem reads (Leah in one can be seen) |
| `DT_Triggers` | `<scene>__<trigger>` | Scene, Id, Shape (`box`/`timer`), Location, BoxExtent, After, Once, Condition, Actions, OnExit |
| `DT_Interactables` | `<scene>__<id>` | Scene, Id, Location, RadiusCm, Prompt, Examine, Sound (the use sound, an asset id; empty = none), Condition, Actions |
| `DT_TextMessages` | text id (`1_2_text_peter`) | Scene, From (speaker id), FromName, Text: a text message on the phone widget (quoted word for word from the scene's stage direction in `script.md`) |
| `DT_Tuning` | puzzle id (`1_2_adeyemi`) | Scene, Tolerance, Window, Hold, Decay (seconds and frequency units as authored), Dial* (min/max frequency, mouse/wheel/keys/stick/triggers rates, detent), Layers (array of `{ Frequency, Phase, Amplitude, Noise, Start }`, in order): the tuning minigame's rules are in `src/minigames/tuning/tuningLogic.ts` |
| `DT_TuningShots` | `<puzzle>_<shot>` (`1_2_adeyemi_okoye`) | Puzzle, Shot, Camera (a camera key: Location, Rotation, LookAt, FovH, FovV, converted): the named bench shots of tuning.json `bench.shots` |
| `DT_TuningCues` | `<puzzle>_cue<nn>` | Puzzle, Index, On (`start` the player sits down, `line` / `lineEnd` a dialogue line, `burst` / `burstEnd` the scripted interruption, `lock`), Line, Delay (s), Shot (a `DT_TuningShots` row, '' = none), Move (s to ease there, 0 = a cut), Ease, Dial (`start` / `hold` / `free`), Emit (a custom event for the level): the bench direction, a Sequencer of camera cuts driven by the dialogue events |
| `DT_Cutscenes` | cutscene id | Duration, LockInput, Skippable, Actors |
| `DT_CutsceneEvents` | `<cutscene>_<name>` (the event's optional `name`), else `<cutscene>_<t in centiseconds, 4 digits>_<do>` with `_2`, `_3`... for a repeat at the same time: stable when events are inserted elsewhere. Rows are in time order | Cutscene, Time, Do, Mode, Id, Asset, Action, Param, Key, Event, Text, Color, Value (post `to`; fade `to`, 1 = black when absent; flag value; sound `volume`, a linear gain, 1 when absent), Duration, Ease, HasFrom, From, HasTo, To, Location, Pose, Spawn, FadeOut, FadeIn (a `scene` event's fades in seconds; -1 = the target scene's own), Payload |

`From`/`To` (camera keys) are a struct `{ Location: FVector, Rotation: FRotator, LookAt: FVector, FovH: float, FovV: float }`;
a partial `to` is filled from `from`; FovH/FovV -1 = keep the camera's current FOV (a `to` without fov after a cut with no `from`; a cut's `from` always has one).
Payloads (JSON): a `pos` 3-vector becomes `Location` and an `offset` 3-vector becomes `Offset` (both UE axes, cm: X = -z, Y = x, Z = y, times 100), `yaw` becomes the UE `Yaw`; every other value is passed through as authored (metres stay metres). Dialogue text is checked word for word against
`script.md` in the demo (`checkScript`); keep the DataTable as the imported copy, never edit it in Unreal.

## Systems -> Unreal features

| Demo system (module) | Unreal | Behaviour to keep |
| --- | --- | --- |
| Loop, PauseController (`src/core`) | GameInstance subsystem + `SetGamePaused`; *Pause when in background* | Gameplay runs on game time only: pause, a hidden window or a lost device freeze everything; no wall-clock timers in gameplay. |
| Input (`core/Input`, Settings key data) | Enhanced Input: one Input Mapping Context, actions `Move Look Run Crouch Interact Phone Suit Pause Objective` | Owner-keyed locks (`dialogue:main`, `cutscene:<id>`): input free only when no owner holds it. Rebinding swaps on conflict; pad buttons remappable; southpaw swaps sticks; right stick at the rim ramps to ~180 deg/s in 0.3 s. |
| PlayerController (`player/`) | Character + CharacterMovement, camera on the head | Walk 1.25 m/s, run 3.40, crouch 0.85; stamina, head bob (3.6 cm / 1 deg walk), breath following stamina (attack 2.2/s; release by effort depth, 0.8/s after an emptying run down to 0.3/s for a shallow one: `breathRelease`). |
| SceneManager, BaseScene (`core/`) | One level per scene id, Level Streaming; GameMode per scene | Queued/deferred scene change, fades (out 0.6 s, in 0.8 s unless the scene says otherwise), autosave on entry, scene-scoped state reset on exit. |
| Triggers (`core/Triggers`) | Trigger Box volumes (`DT_Triggers`: Location, BoxExtent) + a timer manager | Fires on the player's chest point; `once`; `if` conditions on flags; `onExit`; actions run in order, `scene` last. |
| Flags, SaveSystem (`core/Flags`, `save/`) | SaveGame object (SaveData v2: scene, spawn, objective, flags, fired trigger ids) | Saves only scenes in the demo order; checkpoint restores re-mark fired triggers. |
| DialogueSystem (`dialogue/`) | Dialogue subsystem reading `DT_Dialogue` / `DT_DialogueSequences`; voice `S_<line id>` | Two channels, `main` and `phone` (a call goes on while Leah examines); a new play preempts its channel; `waitFor` trigger/event/flag; `lockInput`. Phone lines through the phone filter (Submix effect). Calls ring in `RingPattern` scheduled on the audio clock (sample-accurate, frozen by pause), `OnAnswer` on connect, `OnMissed` after `MaxRings`, `OnEnd` on hang-up; a cutscene holds the ring and hides the phone widget. |
| Captions + subtitles (`ui/Hud`, `captionStack`) | UMG subtitle widget fed by the dialogue subsystem and by Sound Cue captions from `DT_Captions` | Subtitles always on; caption priority threat > info > ambience, at most 2 sfx captions, 1 beside a line, 1 ambience; never rise into the view (low band near a figure). |
| ObjectiveSystem (`objectives/`) | Objective subsystem + `DT_Objectives` | Scene-scoped: leaving clears it; the next scene's objective on entry. |
| InteractionSystem (`interaction/`) | Line trace from the camera + an interface on interactables (`DT_Interactables`) | View cone dot > 0.97, within 2 m, nothing solid between (trace stops `radius` short); prompt shows the bound key/button. |
| CutsceneSystem (`cutscenes/`) | Level Sequencer (map in the module comment) | Camera "third" = CineCamera keys (`From` at t, `To` at t + duration, ease as the curve); "first" = blend back to the player camera over `duration`, and at the hand-over every remaining state event (flag, objective, emit, post, music) fires before the HUD returns; skip = fade to black, jump to the end state on a fully black frame, fade in from the next; input lock owned by the cutscene. Scene `emit` events become Sequencer event tracks (e.g. `test_room.cine_mark` puts Leah on her mark, `test_room.cine_rim` turns on the shot's rim light; its payload `{ offset, reach, power, color, follow, tube }` is a per-shot light key, i.e. a point-light track in the Sequence: `Offset` (exported in UE axes and cm) is horizontal from Leah's position (X, Y relative to her) with an absolute height (Z is the light's height above the floor, not above her), attenuation radius = `reach` (metres as authored: x 100 for cm), intensity = `power`, light colour, `follow` 0..1 = how much of the corridor tube's flicker the light follows (0 = steady, 1 = flickers with the tube), `tube` 0..1 = how much of the real fluorescent batten's light stays on for the shot (a multiplier on its intensity, 1 when absent: the 6.3 s shot dims it to 0.35); `test_room.cine_rim_off` fades the rim out over 1.2 s and puts the batten back to 1 at once). |
| Tuning minigame (`minigames/tuning/`) | A bench actor with a render-target (or material-parameter) scope screen, a widgetless input context, `DT_Tuning` | The dial (0..1) sets the live wave's frequency (`min + v (max - min)`); match 1 within `Tolerance`, 0 at `Window`; held `Hold` s in tolerance locks a layer, the hold drains at `Decay` x time outside; layers in order, each from its `Start`. Mouse x / wheel / A-D / right stick x / triggers turn it (Dial rates), a click per `detent`. Static falls as (1 - match)^2, the hum rises with the match, "[The hum steadies]" on a lock. A scene may freeze the dial and knock it off (1.2: the bench suit's burst). |
| Stealth / chase (stubs) | AI Perception + Behavior Tree (Phase 4+) | |
| MenuSystem, Hud (`menus/`, `ui/`) | UMG; copy from `ui.json` (export it as a String Table) | Every card shares the grain and scanlines (render the UI before the post pass or add the grain in UMG). |
| Settings | GameUserSettings subclass | Ranges/enums sanitised on load; `reduceFlashing` honoured by anything that flickers. |

## PS1 look

- **Render target:** render the scene at 320x240 (a Scene Capture to a 320x240 render target,
  or *r.ScreenPercentage* with a fixed 320x240 output) and upscale with nearest filtering. No TAA/FXAA
  (*r.AntiAliasingMethod 0*), no bloom, no motion blur, no lens effects, no Lumen GI on dynamic lights
  (Gouraud vertex lighting is the look: lights on the PS1 materials use per-vertex shading, see below).
- **Vertex snap material function** (`MF_PS1VertexSnap`, World Position Offset, from
  `rendering/ps1Material.ts`): transform to clip space, `ndc = round(ndc * SnapRes) / SnapRes` with
  `SnapRes = (160, 120)` (whole 320x240 pixels), scaled by `Jitter` (0..1, the PS1 strength setting),
  back to world; offset = snapped - original.
- **Affine texture warp:** pass `UV * w` and `w` through custom UVs/vertex interpolators and divide per
  pixel, blended toward perspective-correct with `k = w ^ (Affine * 0.8)` (pure affine at 1).
- **Per-vertex lighting:** compute the few point/spot lights in the vertex shader (Custom node or
  vertex interpolator; the demo uses three's falloff with decay 1.6 and a hard `distance` cutoff), or
  bake to vertex colour for static props. Nearest texture filtering, no mips, 64-256 px textures.
- **Post-process material** (`PP_PS1`, from `rendering/postShader.ts`), two stages in one material or two:
  1. *PS1 GPU:* gamma/brightness, split-tone grade (shadow tint linear (0.006, 0.028, 0.068), `Grade`), `Desaturate`,
     Bayer 4x4 ordered dither into 15-bit colour (5 bits per channel).
  2. *VHS + CRT:* tape wobble, line jitter, head-switching noise in the bottom rows, a tracking band
     (`TapeDamage`), horizontal `ChromaBleed`, chroma noise, luma grain at 24 Hz, `Scanlines`,
     `Vignette`, then the suit `Static` (analogue snow, tearing, sync roll) and the fade.
  Scalar parameters with the same names as cutscenes.json `post` params (`desaturate staticAmount
  tapeDamage grade vignette chromaBleed scanlines`) so Sequencer drives them directly; `Static` is a
  sum of owners (each figure adds its share by distance).
- **Distance fog:** Exponential Height Fog off; use linear fog in the material (scene fog colour and
  near/far from `DT_Scenes` FogStartCm/FogEndCm) so the far end of a corridor is a void.

## Audio

| Demo | Unreal |
| --- | --- |
| Buses `music`, `voice`, `sfx` -> master (`AudioSystem`) | Sound Classes `Music`, `Voice`, `SFX` under `Master`; Submixes of the same names |
| Speech duck: effects bus -7 dB (`VOICE_DUCK_DB`), attack 0.08 s, release 0.4 s, two lines back to back never release in between | Sound Class Mix (or Submix sidechain) pushed by the dialogue subsystem while a line plays |
| Body sounds soft clip (`STEP_KNEE_DB` -10 / `STEP_CEIL_DB` -7.2) | A Submix `Body` with a soft-knee Dynamics Processor; footsteps, breath and wading route there |
| Threat static (`{ threat: true }`): its own copy of that soft clip, then the duck make-up (`THREAT_DUCK_DB` -3.5 net under speech) | A Submix `Threat` (same Dynamics Processor) into `SFX`, its Sound Class Mix duck 3.5 dB lighter than the rest of `SFX` |
| Gameplay make-up +5 dB (`GAMEPLAY_MAKEUP_DB`) after the body/threat clips, then the gameplay ceiling (-7.5 knee / -4.5 dBFS) on effects + reverb return: room ~-33 LUFS, walk ~-26, run ~-19 (integrated; the loudness table below) | Submix output gain on `SFX`, then a Dynamics Processor on it |
| Jump scares bypass the make-up and the ceiling (`{ scare: true }`): a hit held 0.45 s and a tail, momentary max ~-5.6 LUFS, peaks -5 dBFS, a small room send (`SCARE_SEND` 0.05); limiter -3 dBFS, safety clip from -4.5 to -1 dBFS | A `Scare` submix straight to master (its own small reverb send); a master limiter |
| Scare duck: every threat voice -8 dB (`SCARE_DUCK_DB`) ~30 ms after a scare starts, held 1.5 s, back over ~1 s | A Sound Class Mix on `Threat` pushed by the scare cue (fade in 0.03 s, duration 1.5 s, fade out 1 s) |
| Occlusion (`{ occlusion: true }`, `setOcclusion(k)`): -6 dB and a 1.5 kHz low-pass when a wall is between the listener and the source, glided 0.3 s | Sound Attenuation > Occlusion: Enable Occlusion, Low Pass Filter Frequency 1500, Volume Attenuation 0.5, Interpolation Time 0.3 |
| A threat's static under a cutscene: -9 dB (`CINE_STATIC_DB`), eased 0.8 s | The Level Sequence pushes a Sound Class Mix on `Threat` (-9 dB, fade 0.8 s) for its length |
| Cutscene `"sound"` event `volume` (linear, default 1; `DT_CutsceneEvents` Value) | The Sequencer audio section's Volume |
| UI sounds (`audio.ui`: move, tick, select, back) on their own context, heard over a paused game; `ui.interact` / an interactable's `sound` (`DT_Interactables` Sound); `ui.objective` on an objective change in play | Sound Class `UI` (Is UI Sound: on, so it plays while paused) under `Master`; the interactable's Use Sound; an objective-updated cue played by the objective subsystem |
| Title card: the backdrop's beds 6 dB down (`TITLE_BED_DB`) while the state is `menu` | A Sound Class Mix on `SFX` active on the title map/menu (-6 dB, fade 1.2 s in, 0.6 s out) |
| Placeholder voice: a murmur (`sfx.voice.murmur`) for the line's time while its recording is missing | Leave it out once `SW_<line id>` exists (the dialogue subsystem plays the wave) |
| Soft props (`BoxCollider.soft`: holdall, mattress): never a step, a brush plays `sfx.brush.fabric` (`player:brush`) | A collision channel the Character can't step up onto (Can Character Step Up On: No) and an overlap/hit cue |
| Room reverb presets `room`, `corridor`, outdoors (`setReverb`) | Audio Volumes with Reverb Effects / Submix reverb per space |
| 3D sounds: refDistance 1.5 m, rolloff 1 | Sound Attenuation (inner radius 150 cm, natural falloff) |
| Phone filter | Submix `Phone` with band-pass EQ and a little distortion |
| Voice files `public/assets/audio/voice/<line id>` | `SW_<line id>` waves, 48 kHz sources; `S_<line id>` cues |
| Placeholder sounds: procedural synths (`src/audio/foley.ts`, `dsp.ts`, `placeholderAudio.ts`), seeded so every render is the same; `npm run audio:placeholders` renders them to `art/audio/placeholders/<asset id>.wav` (48 kHz mono 16-bit; `--all` for every synth, `--check` against `list.json`). The WAVs (~33 MB) are gitignored; `list.json` (committed) lists id, synth, loop, length, LUFS M/S and peak of each | Temporary `SW_<asset id>` waves to block out a level until the real recordings come; each is already levelled to its asset's K-weighted level, so a real file levelled to the same LUFS drops in |
| An asset's `vary { rate, gain }` (one-shots only: a random playback rate within +-rate and gain within +-gain dB per play, `varyPlay`) | Sound Cue Modulator node (Pitch Min/Max = 1 -+ rate, Volume Min/Max = 10^(-+gain/20)); with several real takes, a Random node in front of it |
| Footstep surfaces `concrete wood water tile` (a collider's `surface`) | Physical Materials (Surface Types) on the floors; the footstep cue switches on the hit's Surface Type |

Loudness targets (BS.1770 LUFS at the output, default volumes; the before/after measurements are in CLAUDE.md, Audio). Level a real `SW_` file to its row before import, then check it in a PIE capture (Submix recording of `Master`) against the same numbers:

| Row | Target | Sound Class / Submix |
| --- | --- | --- |
| Room bed | S -29..-33 | `SFX` (ambient) |
| Walk / run, concrete | M -20..-23 / M -13..-16, S -15..-18 | `Body` -> `SFX` |
| Water walk / run | I <= concrete walk +3 LU / M <= -12, S <= -15 | `Body` -> `SFX` |
| Threat static at 4 / 2 / 1 m | M -15..-18 / -12..-14 / -11..-13 | `Threat` -> `SFX` |
| Cutscene, integrated | I -20..-22 | `Music` (bed), `SFX` (drone, tones), `Voice` |
| Cut accent (tone at a cut) | M ~-13 over the shot | `SFX` |
| Voice line | I -17 +-1 per line | `Voice` (never ducked) |
| Phone ring / ring-back / connected call | M -15..-17 / ~-24..-26 / -15..-18 | `SFX` / `Phone` / `Phone` |
| UI | M -29..-35 | `UI` |
| Jump scare | M >= +6 LU over any gameplay row (~-5.5), peaks <= -4.5 dBFS | `Scare` |

## Assets

- **Characters** (`art/build_*.py` -> `art/export/unreal/SK_<Name>.fbx`): FBX 7.4, geometry in
  metres with `UnitScaleFactor` 100 declared (Unreal converts to cm on import; asserted by
  `charkit.assert_fbx_unreal`), Z up / -Y forward, no leaf bones, deform bones only (UE Mannequin bone names). The
  idle is exported as one take named exactly `A_<Name>_Idle` (`A_SuitedFigure_Idle`, `A_Leah_Idle`).
  Import: Skeletal Mesh, Import Animations, Uniform Scale 1.0, Convert Scene on, Force Front XAxis
  off, Use T0 As Reference Pose off, Normals *Import Normals*, Vertex Color *Replace* (baked AO),
  Material *Do Not Create*. Retarget with an IK Rig (chains in `art/README.md`). Leah's
  `eyelid_upper_l/r` bones (children of `head`) blink in her idle by scaling along their length;
  they are outside the retarget chains.
- **Textures** (`art/textures/T_<Name>_D.png`, 256 px; `T_Leah_D` 512 px, its face painted at 2x): Filter Nearest, No Mipmaps, compression
  UserInterface2D, sRGB on. Material: BaseColor = texture x vertex colour.
- **Static props:** `SM_`, pivot at the base centre, `UCX_` collision matching the visible mesh
  (never an invisible wall).
- **Sets** (`art/sets/build_*.py` -> `art/export/unreal/sets/<set>/SM_*.fbx`): the shells are level
  kit in set space (place at the level origin); the props are placed from the scene's placement list
  (`src/scenes/flat/FlatScene.ts` for P.1/P.2: positions in the game frame, rotY in degrees).
  Doors are `SM_Flat_*Door` actors swung about their hinge (Timeline); the closet crack in P.1 is the
  left leaf at 15 deg. The P.1 set's battery (scenes.json `tvBattery`, `DT_Scenes` TvBattery) is a
  float on the scene's GameMode: drains `1 / WalkSeconds` per second while Leah moves (x `RunFactor`
  running), dims the held set's screen/light below `Low`, and at 0 restores the checkpoint.
- **Peter's home (1.4, again in 2.1):** the `SM_PH_*` kit from `art/props/build_peter_home.py`
  (`art/export/unreal/props/SM_PH_*.fbx`, atlases `T_PeterHome_D` / `T_PeterHomeProps_D`, 256 px).
  The level pieces (`SM_PH_Shell`, `_Kitchen`, `_Yard`, `_City`, `_KidsCorner`) are in room space:
  place each at the level origin (room frame in `src/scenes/peterHome.ts`). The furniture and doors
  have base-centre pivots; their placements (game frame, metres, yaw in degrees) are `load()` in
  `peterHome.ts`. `emit_` parts (windows, TV, lamp shades, back-door pane) are emissive slots;
  `SOCKET_Light` marks a shade's bulb. The scene's baked fill (`EMITTERS`, `prelight`) is a lightmap
  in Unreal; its four point lights are real (`LIGHTS`, and the back-step rig in `stepSetup`). The
  people's head turns toward Leah and the back-step sitting pose are additive bone offsets in the
  demo (Control Rig / Look At, a sit animation); lip flap is the `jaw` bone between a line's start
  and end.
- **Test room:** `src/scenes/testRoom.ts` and the `test_*` data rows are a systems test bed, not
  game content; its runtime-built props are not carried over.
- The demo's prelit vertex attribute `_ps1baked` (the suited figure's screen glow and rim) is
  web-only: in Unreal light the figure with the screen's emissive and a small local light.
- **Leah's apartment** (`art/props/build_apartment.py`, `SM_Apt_*` + `SM_StreetLamp`): one level
  `L_Apartment` for 1.1, 1.5-1.8 and 2.4/2.5. Transforms are `src/sets/apartment.ts`
  (`ApartmentSet.build`, room frame x east / y up / -z north in metres: convert like the data, m to
  cm, Y-up -Z-forward to Z-up X-forward). The room pieces (`SM_Apt_Floor/Walls/Ceiling/Hallway`)
  are authored in room space and go at the level origin. Moving pieces become Blueprints:
  `BP_AptFrontDoor` (leaf hinged at its pivot, opens inward to 60 degrees; `SM_Apt_LockThumb` x2
  turning on their spindle, `SM_Apt_DoorChain` swinging on its frame anchor, the photo frame
  straightened on the way out) and `BP_AptTV` (`MI_TVBroadcast`: the card is a UV offset into
  `T_HalcyonBroadcast_D`, 128 x 96 px cells; the MUTE / POWER LOCKED OSD and the ticker are
  additive quads over the glass). Baked fake light by time of day (`apartmentLight`) is the stand-in
  for a Lightmass bake; the four movable lights per time of day are in `buildLights`.

## City kit (1.1b, 1.3, 2.2, 2.7)

`art/props/build_city_kit.py` writes 36 `SM_` pieces to `art/export/unreal/props/city/` (list and
pivots: art/README.md "Static props"). Import as the fixtures below: Static Mesh, Combine Meshes on,
Import Collision on (`UCX_`), sockets from `SOCKET_` empties, Uniform Scale 1.0. Five materials, one
per atlas: `M_CityKit`, `M_CityStreet`, `M_CitySigns`, `M_CityWreck` (the burned bus `SM_Bus_Burned`;
opaque, BaseColor = texture x vertex colour AO) and `M_CityCutout` (**Masked**, opacity mask = the texture's alpha, clip 0.5, two-sided: the
chain-link, scaffold netting, chalk and puddle decals; the web build alpha-tests at 0.5 and batches
it apart). Okoye's `emit_sign` and the lamp's `emit_lamp` take `MI_CitySigns_Emit` /
`MI_CityStreet_Emit` (unlit; the sign glows by day at ~0.9, the dead last R is painted dark in the
texture). Each facade has a dark backing plane 0.95 m inside its face (web crack cover; harmless in
Unreal, or delete it). Puddles are decals; the demo puts a 12 mm `water` (footstep surface) box
under each one: in Unreal a Physical Material on a thin trigger/collision volume.

Layout: `src/scenes/blocks/mainStreet.ts` `mainStreetLayout()` is the 1.1b level as a placement table
(asset, position in metres in the world frame of schema.ts, yaw in degrees about +Y). Convert with
the same rule as the DataTables (m -> cm, three.js (x, y, z) -> UE (-z, x, y), yaw sign flipped).
Okoye's Repair stands at (31, 0.15, -53.5) facing +Z; the 1_2 interior is the same building in
its own frame (`MAIN_STREET_TO_SHOP`: offset (-31, -0.15, +57.2), no turn), so in Unreal the
shop interior sublevel sits behind that facade at that transform. walkToWork batches the block in
6 m cells (`GROUP_CELL`, one draw call per texture per cell) and draws a cell only if `ViewCuller`
(`blocks/viewCull.ts`) passes it: inside the fog's far distance (scenes.json 1_1b `fog.far`, 40 m;
people 2.5 m sooner, where they are ~93 % fog colour) and in the eye's own street or seen through
the junction's mouth (zones and a portal), tested on the camera pose the frame draws
(`beforeRender`). In Unreal: World Partition / HLOD cells plus precomputed visibility (or cull
distance volumes) over the two streets, and exponential height fog ending at the same 40 m.
Faces pressed into a neighbouring building's mass are stripped at load (`stripHidden`, never a
facade's own window or shop recess): Unreal leaves them to occlusion culling.

## Practical lights (fixtures, halos, pools)

Every practical light is a static mesh from `art/props/build_light_fixtures.py` (glb for the web,
`art/export/unreal/props/SM_*.fbx` for Unreal, atlas `art/textures/T_LightFixtures_D.png`, 128 px)
plus a real light and two runtime-only fakes (halo, pool) whose settings are listed below so they are
rebuilt as a light, a camera-facing material and a decal. Positions in the test room are
`src/scenes/testRoom.ts` (`buildLights`, `buildGlows`); the same fixtures are what Phase 3 scenes place.

| Mesh | Pivot | Emissive part (material slot) | Socket |
| --- | --- | --- | --- |
| `SM_PendantBulb` (bakelite holder, green/white enamel coolie shade, flex) | cord grip at the top; bulb centre 0.29 m below | `emit_bulb` (`M_LightFixtures_Emit`, tint #ffc184) | `SOCKET_Light` (bulb) |
| `SM_FluorescentBatten` (1.36 m steel batten, ballast, end caps, opal diffuser) | ceiling, top centre; long axis along the mesh's Y | `emit_diffuser` (tint #d8f0e4) | `SOCKET_Light` (diffuser centre) |
| `SM_FluorescentBatten_Dead` (no diffuser, tube hanging from one end) | as above | none | none |
| `SM_EmergencyLamp` (wall bulkhead, ribbed red lens, wire cage) | centre of the backplate on the wall, faces -Y | `emit_lens` (tint #ff2a18) | `SOCKET_Light` (lens) |
| `SM_CandleStub` (10 cm stub; the test room scales it to 7 cm in Z for the shrine) | base centre | none (the flame is a flipbook/particle) | `SOCKET_Flame` (wick tip) |

Import: Static Mesh, Combine Meshes on (the `emit_` part becomes its own material slot), Import
Collision on (`UCX_`), sockets from the `SOCKET_` empties, Uniform Scale 1.0 (metres declared with
`UnitScaleFactor` 100). `MI_LightFixtures_Emit_<Colour>`: unlit/emissive, texture x tint x
intensity, intensity driven by the same flicker as the light (Blueprint or a Material Parameter
Collection). The web build draws emissive parts without vertex snapping (`noSnap`): in Unreal keep
`MF_PS1VertexSnap` off on the emissive slot.

**Real lights** (point/spot, decay 1.6 in the demo: Unreal inverse-square with an attenuation radius,
then matched by eye; lighting is per vertex):

| Fixture | Light | Colour | Intensity (demo) | Attenuation radius | Flicker |
| --- | --- | --- | --- | --- | --- |
| Pendant bulb | Spot, down, outer 56°, penumbra 0.55, 5 cm under the bulb | #ffa04a | 55 | 5 m | swings with the flex; brownouts dip it |
| Fluorescent batten (live) | Point 0.3 m under the diffuser, hung just in front of the suited figure (top light: its back stays dark, a cold edge on hood and shoulders) | #bfe3d2 | 9 | 8.5 m | 100 Hz shimmer, a stutter every 5-14 s, a brownout every 12-26 s |
| Emergency lamp | Point 0.2 m in front of and under the lens | #ff2a1a | 4 | 2.3 m (a pool on the door and the floor, walls black within ~1.5 m) | slow pulse 0.72-1.0 at 2.4 rad/s |

**Halos** (`M_Halo`, an unlit additive camera-facing quad at `SOCKET_Light`; for the batten a quad that
turns only about the tube's axis): falloff `(1 - r)^2 * (0.35 + 0.65 * exp(-7 r^2))` with
`r = length / 0.8` (zero by 80 % of the half-width, so the quad's edge never shows), quantised to 16
levels in square-root space with the 4x4 Bayer dither on screen pixels; capsule halos measure `r` from
the tube's segment (`aspect = h / w`). Sizes and opacity: bulb 0.4 x 0.4 m, 0.34-0.42; batten
capsule 0.5 x 1.76 m, 0.26-0.32 (follows the flicker); candle 0.2 x 0.24 m, 0.5; red lamp 0.6 x 0.6 m,
0.36 (pulses, sinks as Leah closes on the figure).

**Pools** (deferred decals, additive emissive, 8 dithered levels in linear light, the radial falloff
of `createGlowMaterial`): bulb floor pool 2.4 x 2.4 m, #ffa452, 0.85; batten floor pool one ellipse
1.9 x 4.6 m along the corridor centred 0.5 m beyond the batten, #b8e0cc, 0.6 x flicker; red pool
1.8 x 1.6 m on the floor at the door, #ff2a14, 0.3 x pulse; candle pools 1.05 m (alcove) and
0.42 x 0.36 m on the crate top + a 2.8 m ring at 0.3 (shrine), #ffa040, 0.4. Wall and prop spill
round the candles, the TV and the window is prelit into vertex colour (`EMITTERS` in testRoom.ts):
bake it to vertex colour or a lightmap in Unreal.
