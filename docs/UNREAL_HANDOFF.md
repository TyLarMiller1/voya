# Unreal Engine 5 handoff

The browser demo is the playable prototype and the content source of truth. This page maps
each part of it to the Unreal feature that replaces it. Each system's module comment holds
its full behaviour; this is the index.

To import everything into an Unreal project in one run, see [`UNREAL_START_HERE.md`](../UNREAL_START_HERE.md)
(`tools/unreal-import`).

## Coordinates and units

| | three.js demo (`src/data`, runtime) | Blender source (`art/`) | Unreal |
| --- | --- | --- | --- |
| Units | metres | metres | centimetres |
| Up | +Y | +Z | +Z |
| Forward | -Z (Leah at yaw 0); a model at rotY 0 faces +Z | -Y (characters and props face -Y) | +X (actors), +Y (imported meshes rest facing +Y, static and skeletal, as the Mannequin) |
| Right | +X | +X (character's left is +X) | +Y |
| Handedness | right | right | left |
| Yaw | degrees, positive turns left | | degrees, positive turns right |

Data conversion (`tools/export-unreal/convert.mjs`, the one place it lives):

```
UE.X = -z * 100     UE.Y = x * 100     UE.Z = y * 100      (determinant -1: handedness flip)
player / camera yaw:  UE yaw = -yaw                        (DT_Spawns Yaw, payload yaw)
model turn rotY:      mesh actor yaw = 90 - rotY           (DT_SetPlacements Rotation, DT_Marks MeshYaw)
                      facing yaw     = 180 - rotY          (DT_Marks Yaw: a Character actor, its mesh at -90)
model scale (x, y, z) ->  actor scale (X, Y, Z) = (x, z, y) (the mesh's own axes)
box size (sx, sy, sz) m  ->  BoxExtent (sz, sx, sy) * 50 cm   (half size)
vertical fov v (16:9)    ->  horizontal fov 2 * atan(tan(v / 2) * 16 / 9)
```

Why a model turn is not simply `-rotY`: the player's yaw is a camera heading (0 = looking down
-Z = UE +X), but a model's `rotY` turns a mesh that faces +Z at 0. An imported mesh does not rest
facing UE +X: the FBX keeps Blender's frame (-Y front), and Unreal's importer (Convert Scene on,
Force Front XAxis off) flips handedness by negating Y, so the mesh rests facing UE **+Y**. In
three.js-local terms the mesh's UE local axes are (x, z, y); composing the world map (-z, x, y)
with a three.js turn and the inverse of that local map gives the UE yaw `90 - rotY` (a proper
rotation: nothing mirrors). `convert.mjs` derives it in `MESH_REST_YAW`'s comment, and
`tests/exportUnreal.test.ts` ("yaw: (UE import mapping) composed with (exported yaw)") checks it
by mapping an asymmetric probe mesh both ways for several turns, for set placements, marks
(the mesh and a Character), 1.4's June and Leah's spawn.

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
Nothing is dropped silently: every scene key (`KNOWN_KEYS.scene` and its nested objects, marks,
paths and beats included), every cutscene event key and every sets.json key must map to a column in
`SCENE_COLUMNS` / `CUTSCENE_EVENT_COLUMNS` / `SET_COLUMNS` (convert.mjs), or the export test fails;
a new key in the schema needs its column first.
Action and event names are shared between tables: a flag is set with `"do": "flag"` both in
trigger/interactable/phone actions and in cutscene events (one enum in Unreal).
Create one row struct per table with these fields (types: `FString`, `int32`, `float`,
`bool`, `FVector`, `FRotator`, `TArray<FString>`; JSON-in-a-string fields hold
conditions/actions/payloads verbatim, with any `pos`/`yaw` converted to `Location`/`Yaw`; the same
conditions and actions are also typed rows in `DT_Conditions` / `DT_Actions`, which Unreal should read):

| Table | Row name | Fields |
| --- | --- | --- |
| `DT_Dialogue` | line id (`1_3_010_peter`) | Sequence, Order, Type, Speaker, SpeakerName, Text, Direction, Delivery, Voice (`S_<line id>`), Sound, Delay, Duration, WaitTrigger, WaitEvent, WaitFlag, WaitTimeout, Condition, Choices (the options as JSON, for reference), ChoiceTimeout (a choice point's seconds before its default is picked; 0 = it waits) |
| `DT_DialogueSequences` | sequence id | Scene, PhoneCaller, PhoneRing, RingPattern (seconds on/off, defaults filled in), MaxRings (0 = rings until answered), Pickup, CallBack, OnAnswer, OnMissed, OnEnd (a call's hang-up actions, JSON), SequenceOnEnd (a non-call sequence's own `onEnd` actions, JSON: run when it ends, played through or cut short in play or by a cutscene, never when stopped from the pause card; 1.4's objective chain), LockInput, Progression (the scene's progress waits on it: no interactable is usable while it plays, other plays wait for it), Speaker (a speakerphone call: heard from the phone lying in the room, a positioned source, not the earpiece filter; 1.5 / 1.6), HangUp (false: the far end drops the line, `dropLine`, no hang-up clack; 1.6), Lines (line ids in order) |
| `DT_DialogueChoices` | `<line id>__<choice id>` (`2_1_040_rep__hard`) | Line (the choice point), Sequence, Order (on the plate, top first), Choice (option id), Label (the short UI label: never spoken; what Leah then says is the next line), SetFlags (array of Flag / ValueIsNumber / BoolValue / NumberValue, set on the pick), Goto (a later line of the same sequence; empty = the next line), BranchSequence (carry the run on into another sequence of the scene), IsDefault (what the timeout picks; none = the first). An option's `if` is a DT_Conditions tree owned by its row (hidden when it fails; a point with no option left is passed by) (`CHOICE_COLUMNS` guards every key) |
| `DT_Captions` | caption id | Text, Seconds, Priority (`threat` > `info` > `ambience`), OncePerScene, CooldownSeconds (game time before the same caption shows again; 0 = none) |
| `DT_Objectives` | objective id | Text, DisplaySeconds |
| `DT_Scenes` | scene id | Title, Module (the scene file; in Unreal the level, '' = not built), Order (-1 = not in the demo flow), Next, Objective, FadeIn, FadeOut, HasEnvironment, FogColor, FogStartCm, FogEndCm, Background, AmbientColor, AmbientIntensity (the scene's ambient light), SuitOn, SuitStrength, SuitFlicker (random flickers a minute, seeded by the scene id; never in the first 8 s), SuitToggle (Q / pad X switches it: Act 2) (the scene's `suit` row: Leah's suit as the level starts, applied before the level's own BeginPlay logic so a checkpoint restore that switches it on stands), IsStartScene, IsTitleBackdrop, HasTitleView, TitleView (the title key-art camera: a camera key struct as `From`/`To` below, fov 50 when not authored; HasTitleView false = the default spawn's view), RoomTone (0..1, the engine's room-tone bed while the scene plays; 1 when not authored), Reverb (`room` / `corridor` / `small` / `street`; '' = the default room), HasTvBattery / TvBattery (P.1's held set: WalkSeconds, RunFactor, Start, Low, HoldAt = where it sits in her arms in first-person CAMERA space, converted like a location: X ahead, Y right, Z up, cm; HoldPitch degrees) |
| `DT_Spawns` | `<scene>__<spawn>` | Scene, Spawn, Location (Leah's FEET: the floor point), Yaw, CapsuleLocation (Location + CapsuleHalfHeightCm: a Character's actor location is its capsule centre, so spawn there), CapsuleHalfHeightCm (87.5), CapsuleRadiusCm (30) |
| `DT_Marks` | `<scene>__<mark>` (`1_4__june`) | Scene, Mark, Location (a character's feet / a prop's pivot), Yaw (the direction the model faces, `180 - rotY`: a Character actor's yaw, its mesh component at the usual -90), MeshYaw (`90 - rotY`: the yaw of a SkeletalMeshActor / StaticMeshActor showing the mesh directly), both from `yaw` or toward `face`; HasFace, FaceLocation (the point it faces, at its own height), Model (the asset id it is for, informative), HasGaze / GazeLocation (where someone at the mark looks when idle: a Look At target; 1.4's Milo at the TV): where the cast and the scene-driven props stand (scenes.json `marks`) |
| `DT_Paths` | `<scene>__<path>` (`1_1b__citizen_c`) | Scene, Path, Model, Points (array of FVector: a spline's points, walked end to end and back), SpeedCms (cm/s), StartCm (how far along it the walker starts): 1.1b's walkers (scenes.json `paths`) |
| `DT_Beats` | `<scene>__<timeline>__<beat>` (`p1__hold_still__flicker`) | Scene, Timeline, Order, Beat, Time (s from the timeline's start), Duration (s, 0 = an instant), Note (what the beat does, in words): a scripted timeline whose beats the level script acts out (scenes.json `beats`; P.1's hold-still) |
| `DT_DustVolumes` | `<scene>__<id>` (`p2__bedroom_beam`) | Scene, Id, Location (the box centre, cm, UE frame), BoxExtent (half extents, cm, UE axes), Share (its share of the scene's motes, 0..1), Note: dust turning in a beam of light (scenes.json `dust`; flat/dustMotes.ts). In Unreal: one Niagara GPU sprite emitter per row, spawning in the box (curl-noise drift, sprite size over a sine, M_DustMote additive), its spawn count = Share x the scene's tuning `motes` |
| `DT_Acting` | `<scene>__<line or cue>__<cast>` (`p1__p1_070_father__father`) | Scene, Kind (`line`: a dialogue line id; `cue`: a beat the scene's code names), Key, Cast (the speaker id: `father`, `mother`, `youngleah`), Expression (neutral, sad, smile, fear, rolled, terror, cry, shout), Note: the face a cast member wears from that line or cue on (scenes.json `acting`; src/scenes/flat/acting.ts). In Unreal: on the line's or cue's Sequencer event set the character's facial pose asset (brow_* / lip_corner_* / jaw) and MI_<Name> FaceTexture to T_<Name>_<Expr>_D, and the EyeLids LidsOverride to the expression's lid cue |
| `DT_CharacterLights` | `<scene>__<rig>` (`1_4__june`) | Scene, Rig, Fill (linear RGB, a fraction of albedo on the face), Direction (toward the light, in the skeletal mesh's local frame: X = the character's left, Y = forward, Z = up; `toUEModelLocal`), Wrap (0..1), Body (the share below the face), FaceFromCm / FaceFullCm (mesh-space heights where the face weighting starts / is full), HasScreen / ScreenLocation (cm, mesh frame) / ScreenColor / ScreenReachCm (a chest screen's under-glow), Note: a character's own fill rig (scenes.json `characterLights`; shared/characterLight.ts bakes it into the character's vertices so it turns with them). In Unreal: a small point light attached to the mesh at Direction x ~0.5 m on lighting channel 2 (characters only), or the face material's fill parameters; the screen glow a second, short-range light at ScreenLocation |
| `DT_Cast` | `<scene>__<character>` (`1_4__june`) | Scene, Character, Model (asset id; its `SK_` mesh from assets.json), Mark (the DT_Marks row they stand on), Light (the DT_CharacterLights rig), Takes (`slot=A_<Name>_<Take>` pairs: which take plays as `base`, `talk`...; an empty take = none), Flag (the flag their beat sets), BodyHalfWidthCm / BodyHeightCm (their body's blocking box), HeadHeightCm (the look-at height), Turn (0..1, how much of a turn toward Leah the body takes; the head does the rest), Seed (the idle's phase), Traits (acting switches the scene's code knows: `gaze`, `glance`), HasScreen / ScreenGain / ScreenTint (their suit screen's static), Note: a scene's cast table (scenes.json `cast`). In Unreal: one row per Character Blueprint spawned at its Mark, its AnimBP reading Takes by slot |
| `DT_SceneTuning` | `<scene>__<key>` (`1_4__countSeconds`) | Scene, Key (camelCase, stable), Value (in Unreal units: a `m` value x 100 = cm, `mps` x 100 = cm/s, everything else as authored), Unit (`cm`, `cm/s`, `s`, `dB`, `deg`, `Hz`, `ratio`, `count`; '' = a bare number), Note (the designer's note: what the number does): a scene's gameplay design numbers (scenes.json `tuning`), one row per key that is in the data. The table fills as the scenes move their constants into data (round 6 moved the built scenes' timings, distances, patience and levels; see the Scene tuning row below for how they are read and what stays in code). A key a scene reads that has no row yet is still the TypeScript fallback in that scene file and warns once in the browser console (`has no tuning "<key>"`): an empty or short table is visible, never silent |
| `DT_SetPlacements` | `<set>_<name>` for a named row (`okoye_shop_scope`), else `<set>_<index, 3 digits>` | Set, SetFrame (whose frame the positions are in), Index, Asset, Mesh (`SM_` name from the asset's file), Location (pivot, UE axes, cm), Rotation (yaw only: `90 - rotY`, the mesh rests facing UE +Y), Scale (the mesh's own axes: X = x, Y = z, Z = y), Collide, Soft (blocks but is never stood on), Surface (footstep material override), EmitSlot (which emissive material instance the `emit_` parts take; '' = none), HasWater / WaterExtent (a puddle's film-thin `water` volume, half size cm, in the actor's local frame: X = the authored first value, Y = the second), HasMirror / MirrorZCm, Variant (`day` / `night`: placed only in that version of the set; '' = always), RowName, Tag (a group: `street_east`, `far_alleys`...), CullCellCm / Cell (`<ix>_<iz>`: the culling cell of the pivot, three.js frame floor(x / cell), floor(z / cell); main_street only): every static prop of every set (src/data/sets.json) |
| `DT_LightZones` | `<scene>__<index>` | Scene, Index, Location (centre, the authored height: usually the floor), RadiusCm: the lit areas StealthSystem reads (Leah in one can be seen) |
| `DT_Lights` | `<owner>__<id>`, `<owner>__<id>__<variant>` for a light of one variant (`apartment__lamp__night`) | OwnerKind (`scene` / `set`), Owner, Id, Variant (a set's time of day; '' = always), Type (`point` / `spot` / `directional` / `hemisphere`), Color, Intensity (the three.js value at rest), IntensityUE / IntensityUnits / CalibrationDistanceCm (the Unreal intensity: candela for point and spot, matched to the demo's falloff at that distance; lux for directional and hemisphere: see Light calibration), Location, AttenuationRadiusCm (three.js `distance`; 0 = unlimited), Decay (1.6 when absent), HasTarget / TargetLocation / Rotation (a spot's or a directional light's aim as a rotator), OuterConeAngle / InnerConeAngle (degrees; inner = outer x (1 - penumbra)), GroundColor (a hemisphere's), Socket (`<set row or asset>:<Socket>`: the light stands at that socket of the placed prop plus Offset; Location is the authored fallback), Offset, Flicker (what animates it in code: `candle`, `tv`, `beats`...: a curve or Blueprint in Unreal), Note: every real light (scenes.json / sets.json `lights`) |
| `DT_BakeEmitters` | `<owner>__<variant>__<id or index>` | OwnerKind, Owner, Variant (`default` for one look), Id, Location, RadiusCm, Color (linear RGB, a fraction of the albedo), Wrap (0..1), HasDirection / Direction (lit only in front of it), Falloff (the exponent of `(1 - d / radius)`, 2 when absent), Note: the fake light baked into the props' vertices (`bake`); in Unreal static lights that only feed the lightmap / a vertex-colour bake |
| `DT_BakeModels` | `<set>__<variant>` | Set, Variant (time of day), RoomMin / RoomMax (the room's box, cm), CornerCm (how far from the walls the bounce starves), Bounce, BounceColor, HeightBase / HeightGain (more light up high), WindowBase / WindowGain (more toward the window wall), FaceUp / FaceSide / FaceDown (by the face's normal), HasGlint / GlintLocation / GlintColor / GlintNote (the source the brass highlights face), Note: the apartment's baked room light (sets.json `bakeModel`); `DT_BakeEmitters` add on top. In Unreal a lightmass / vertex-colour bake from the level's lights replaces the formula; these numbers are its look reference |
| `DT_BakeVolumes` | `<set>__<variant>__<id>` | Set, Variant, Index (first match wins), Id, Min / Max (open box, cm; +-100000 = unbounded), Mode (`flat`: Color times FaceUp/Side/Down; `bulb`: Base plus a bare bulb at BulbLocation, RadiusCm, Wrap, Falloff exponent), Note: regions whose baked light replaces the room's (the street outside the window, the landing behind the door) |
| `DT_CullZones` | `<set>__<zone>__<index>` | Set, Zone, Index, Min / Max (a floor rect, cm, UE X/Y), Stand (true: a rect where the eye can actually stand inside the zone, curfew_route's `stand` boxes; the web build strips faces no stand box can see at load, `stripUnseen`; in Unreal HLOD / merge-actor culling of never-seen faces does that), Note: the streets the eye can stand in (main_street: `street`, `main`); a cell is drawn if it is in the eye's zone or seen through a portal |
| `DT_Scares` | scare id (`1_3_door_reflection`) | Kind (`staticCutout` `flicker` `windowSlam` `reflection` `footstepsStop` `screenFlash` `unfold` `grab`), Scene, Jump (the sting on the scare bus; exactly four in the demo: 1.3, 1.7, 2.6, 2.7), Once (`save`: a flag `scare.<id>` in every later save, never replayed by a restore; `visit`: once per level visit), Target (a `DT_ScareTargets` row's target, or a name the level registers), Path (footstepsStop: a `DT_Paths` row). Per kind (0 / '' when not that kind): staticCutout Seconds, Back (s), BedDb; flicker Pattern (light-style letters, a dark .. m normal .. z surge), Rate (letters a second), Sound, Volume, EndOff (the light stays dead); windowSlam Hold (s), ShudderCm, Sound, Volume; reflection BehindCm, Delay, Hold, ConeDeg, RangeCm; footstepsStop DistanceCm, Lag, After, MinSteps, MaxSeconds, Sound, Volume; unfold BehindCm (where the figure stands behind her), Turn (s: her look turned round to it), ConeDeg (the hit: it within this of her view's centre), Hold, Sound, Volume; grab (2.7's yank) Hold (s the static jolt falls off over), Jolt (0..1: the post-process static at the hit, a third under REDUCE FLASHING), Sound, Volume. Defaults are filled in (`SCARE_DEFAULTS`, checked against convert.mjs). Note |
| `DT_ScareTargets` | `<scene>__<target>` (`1_3__1_3_door_glass`) | Scene, Target, Mark / HasLocation / Location (the point the target's sound plays from or Leah must look at: the mark plus Offset), Offset, Pane (the mesh / actor that shudders: `emit_glass`), FigureMark / FigureLocation (where the posed figure stands), HasGlass / GlassMark / GlassCenter (the glass's centre: its mark nudged GlassInsetCm along GlassNormal toward the viewer) / GlassNormal (outward, UE axes) / GlassWidthCm / GlassHeightCm / GlassInsetCm, Note: the shapes a scare acts on (scenes.json `scareTargets`); the level binds the live parts (the figure actor, the light) to them |
| `DT_StealthWatchers` | `<scene>__<watcher>` (`test_room__test_guard`) | Scene, Watcher, Kind (`guard`: walks a `DT_Paths` row, looks along its walk, a torch; `scanner`: a fixed eye on a mark, sweeping), Path / PathPoints / SpeedCms / Pause (s at each corner), Mark / Location / Yaw (a scanner's rest facing, UE facing yaw), EyeHeightCm (default guard 162, scanner 210), ConeDeg (full cone), RangeCm, SweepDeg / SweepPeriod (0 = none), HasTorch / TorchConeDeg / TorchRangeCm (inside it she counts as fully lit), Model, Looks (a guard's stops: path point, UE yaw, seconds: it stands and puts its torch into the racks), Note: scenes.json `stealth.watchers`. A suspicious guard walks off its beat to where it saw her and back (`stealthInvestigate*`), one that reaches her has her (`stealthTouch`), a live arch crossed without the dampener is the alarm (`stealthTrip`); caught, the camera is thrown to the watcher and closes on its head (`stealthCaughtFov`), then the pawn and the watchers are put back at the checkpoint without a level reload, each repeat a little gentler (`stealthMercy`). Unreal: an AI Perception sight sense per watcher (cone, range), the meter in a `UStealthSubsystem` |
| `DT_StealthHides` | `<scene>__<mark>` (`2_6__hide_c`) | Scene, the hiding place's mark and location, its half size (cm): scenes.json `stealth.hides`. Crouched and still inside (tuning `stealthHideSettle`) no watcher sees her, torch or not, unless it saw her go in or finds her by touch. Unreal: an overlap volume whose tag the sight sense tests; the two suits at its mouth (`SM_Depot_HungSuit`) slide across on overlap + crouch |
| `DT_Dampener` | scene id | Flag (the story flag that gives it: 2.6 `2_5_has_dampener`), ChargeSeconds (a full battery's run time), RechargeRate (charge a second while off), Low (the share where it warns), MinOn (the least charge to switch it on, default 0.1), Start (charge on entry, default 1), Note: scenes.json `stealth.dampener` |
| `DT_Chase` | scene id | Path (a `DT_Paths` row: the eater's spline, Catmull-Rom through its points), BaseSpeedCms / MaxSpeedCms / MinSpeedCms (the rubber band; Min must beat her walk, 125 cm/s, or a walker is never caught), CatchDistanceCm, StartGapCm (how far behind her along the path it starts), LosBuy (s it hesitates when it loses sight of her), HasBurst / BurstSeconds / BurstCost (the dampener burst: invisible for BurstSeconds, BurstCost of a full charge), HasScriptedAt / ScriptedAtCm (a scripted catch: reaching her past that path distance emits `chase:scripted` instead of a restart; 2.7), Restart (the spawn a caught player restarts at when the save is not this scene's), Model, Note: scenes.json `chase` |
| `DT_Traversal` | `<scene>__<name>` (`test_room__test_vault`) | Scene, Point, Kind (`vault`: a low obstacle she hops, run into it or Interact; `squeeze`: a gap she sidesteps through), Location (the obstacle's base centre), Yaw (UE facing yaw: its crossing direction), WidthCm (along the obstacle), DepthCm (through it), HeightCm (a vault's top), Interact (the interactable that triggers a vault), Note: scenes.json `traversal` |
| `DT_CullPortals` | `<set>__<a>__<b>` | Set, Index, A, B (zones), XCm, YMinCm / YMaxCm (a vertical opening across UE Y at that X), Note: the junction's mouth. Unreal: precomputed visibility / cull distance volumes |
| `DT_SetFrames` | `<set>__<frame>` | Set, Frame, Offset (cm), Yaw (degrees, UE), Note: another level's frame in this set's (main_street `shop`: p_shop = p_block + offset, the 1_2 interior sublevel's transform behind Okoye's facade) |
| `DT_SoundEmitters` | `<scene>__<id>` | Scene, Id, Sound (asset id), Location, Volume (1 when absent; some beds take their level from the scene's mix in code: the note says so), RefDistanceCm, Loop, Note: positioned sounds (scenes.json `sounds`): Ambient Sound actors / one-shot cues at a point |
| `DT_Sounds` | asset id (`sfx.phone.ring`: the id every other table names a sound by) | Src (the web file, '' = placeholder), Wave (`SW_` asset; a real file keeps its file name: voice lines are named after their line id), Cue (`S_` Sound Cue / MetaSound), Bus, SoundClass (`SC_Music` / `SC_Voice` / `SC_SFX` from the bus), Loop, HasVary / VaryPitch (per-play rate +-fraction) / VaryGainDb (+-dB): a Modulator in the cue (AudioSystem `varyPlay`; loops never vary), CaptionId (the `DT_Captions` row shown while it plays, '' = none), PlaceholderKind / PlaceholderSynth / PlaceholderParams (the procedural stand-in, JSON), LufsM / LufsS / PeakDb (the rendered placeholder's levels from `art/audio/placeholders/list.json`, 0 = not rendered): level the recording that replaces it to them. Every assets.json audio key has a column (`SOUND_COLUMNS`, guarded by `npm test`) |
| `DT_Glows` | `<owner>__<id>[__<variant>]__<quad>` | OwnerKind, Owner, Id, Variant, Quad, Color, Opacity, Falloff (`radial` / `flat` / `streak` / `halo` / `capsule` / `panel`, the glow texture; `panel` a soft-cornered oblong; `bleed` an uneven cornerless blob crawling with coarse static cells re-rolled at 15 Hz: a chest screen's light through a wall), Location (quad centre), SizeCm (width, height), Normal / Up (the quad's face and top, UE axes: a decal's forward is -Normal), Brightness, Note: additive light decals (`glows`: pools on floors, light in the glass) |
| `DT_Candles` | `<set>__<id>` | Set, Id, Location (the stub's base), HeightCm (SM_CandleStub is 10 cm, scaled in Z to it), HasPool / PoolSizeCm / PoolLocation (the warm pool a lit one lays), Note: a BP_Candle each (P.1 lights them all, P.2 finds them burnt out) |
| `DT_Triggers` | `<scene>__<trigger>` | Scene, Id, Shape (`box`/`timer`), Location, BoxExtent, After, Once, Condition, Actions, OnExit (JSON, for reading), ConditionRow (the root `DT_Conditions` row, '' = always), ActionCount, OnExitCount (rows `<Name>__Actions__<i>` / `<Name>__OnExit__<i>` in `DT_Actions`) |
| `DT_Interactables` | `<scene>__<id>` | Scene, Id, Location, RadiusCm, Prompt, Examine, Sound (the use sound, an asset id; empty = none), Condition, Actions (JSON, for reading), ConditionRow, ActionCount (rows `<Name>__Actions__<i>`) |
| `DT_Actions` | `<owner row>__<list>__<index>` (`1_1__1_1_suit__Actions__0`) | OwnerTable (`DT_Triggers` / `DT_Interactables` / `DT_DialogueSequences`), Owner (its row), List (`Actions`, `OnExit`, `OnAnswer`, `OnMissed`, `OnEnd`, `SequenceOnEnd`), Index (run order), Do (`flag` `objective` `dialogue` `cutscene` `sound` `emit` `scene` `checkpoint` `scare`), Id (objective / cutscene / scene / checkpoint / scare id), Flag, ValueIsNumber / BoolValue / NumberValue (a flag's value), Event (an emit's), Sequence, Asset, Spawn, FadeOut / FadeIn (-1 = the scenes' defaults), PayloadJson (a free-form emit or scare payload, the one JSON cell; positions converted): every action list typed, one row per action, so the runner is a switch on Do with no JSON parsing (`ACTION_COLUMNS` guards every key) |
| `DT_Conditions` | `<owner row>__<field>__<node>` (`1_1__1_1_suit__Condition__0` = the root) | OwnerTable (`DT_Triggers` / `DT_Interactables` / `DT_Dialogue` / `DT_DialogueChoices`), Owner, Field (`Condition`), Index (depth-first), Parent (-1 = root), Op (`flag` / `not` / `all` / `any`), Flag, HasEquals, EqualsIsNumber, EqualsBool, EqualsNumber (a `flag` node without `equals` tests the flag is set): a condition tree flattened; evaluate a node by its Op over its children (rows whose Parent is its Index) (`CONDITION_COLUMNS` guards every key) |
| `DT_TextMessages` | text id (`1_2_text_peter`) | Scene, From (speaker id), FromName, Text: a text message on the phone widget (quoted word for word from the scene's stage direction in `script.md`) |
| `DT_Tuning` | puzzle id (`1_2_adeyemi`) | Scene, Tolerance, Window, Hold, Decay (seconds and frequency units as authored), Dial* (min/max frequency, mouse/wheel/keys/stick/triggers rates, detent), Layers (array of `{ Frequency, Phase, Amplitude, Noise, Start }`, in order): the tuning minigame's rules are in `src/minigames/tuning/tuningLogic.ts` |
| `DT_TuningShots` | `<puzzle>_<shot>` (`1_2_adeyemi_okoye`) | Puzzle, Shot, Camera (a camera key: Location, Rotation, LookAt, FovH, FovV, converted): the named bench shots of tuning.json `bench.shots` |
| `DT_TuningCues` | `<puzzle>_cue<nn>` | Puzzle, Index, On (`start` the player sits down, `line` / `lineEnd` a dialogue line, `burst` / `burstEnd` the scripted interruption, `lock`), Line, Delay (s), Shot (a `DT_TuningShots` row, '' = none), Move (s to ease there, 0 = a cut), Ease, Dial (`start` / `hold` / `free`), Emit (a custom event for the level): the bench direction, a Sequencer of camera cuts driven by the dialogue events |
| `DT_Cutscenes` | cutscene id | Duration, LockInput, Skippable, Actors |
| `DT_CutsceneEvents` | `<cutscene>_<name>` (the event's optional `name`), else `<cutscene>_<t in centiseconds, 4 digits>_<do>` with `_2`, `_3`... for a repeat at the same time: stable when events are inserted elsewhere. Rows are in time order | Cutscene, Time, Do, Mode, Id, Asset, Action, Param, Key, Event, Text, Color, Value (post `to`; fade `to`, 1 = black when absent; flag value; sound `volume`, a linear gain, 1 when absent), Duration, Ease, HasFrom, From, HasTo, To, Location, Pose, Spawn, FadeOut, FadeIn (a `scene` event's fades in seconds; -1 = the target scene's own), Payload |

2.6 in Unreal: the rails `rack_b1`, `rack_b3`, `rack_e1`, `rack_e3` are bare in `DT_SetPlacements`; hang eight `SM_Depot_HungSuit` on each (0.6 m pitch from -2.1 m along the rail, facing the rail's yaw), with `_Hands` / `_Legs` as child meshes, driven by the haunts of pool `2_6_rows` (src/scenes/depot/rowHaunts.ts: an actor component a haunt; it moves only after `hauntAway` s outside the player camera's frustum plus 9 degrees). `torch_light` is one spot light re-attached to the nearest guard's torch, then to the guard that has her, then to the eater's face. The jump: `A_SoulEater_Unfold`, an additive stoop on `spine_02..neck_01` (tuning `eaterStoop*`), `A_SoulEater_Shriek` from `eaterSplitAt` with the sting on the split, the player's control rotation on the `head` bone throughout.

`From`/`To` (camera keys) are a struct `{ Location: FVector, Rotation: FRotator, LookAt: FVector, FovH: float, FovV: float }`;
a partial `to` is filled from `from`; FovH/FovV -1 = keep the camera's current FOV (a `to` without fov after a cut with no `from`; a cut's `from` always has one).
Payloads (JSON): a `pos` 3-vector becomes `Location` and an `offset` 3-vector becomes `Offset` (both UE axes, cm: X = -z, Y = x, Z = y, times 100), `yaw` becomes the UE `Yaw`; every other value is passed through as authored (metres stay metres). Dialogue text is checked word for word against
`script.md` in the demo (`checkScript`); keep the DataTable as the imported copy, never edit it in Unreal.

## Systems -> Unreal features

| Demo system (module) | Unreal | Behaviour to keep |
| --- | --- | --- |
| Loop, PauseController (`src/core`) | GameInstance subsystem + `SetGamePaused`; *Pause when in background* | Gameplay runs on game time only: pause, a hidden window or a lost device freeze everything; no wall-clock timers in gameplay. |
| Input (`core/Input`, Settings key data) | Enhanced Input: one Input Mapping Context, actions `Move Look Run Crouch Interact Phone Suit Pause Objective` | Owner-keyed locks (`dialogue:main`, `cutscene:<id>`): input free only when no owner holds it. Rebinding swaps on conflict; pad buttons remappable; southpaw swaps sticks; right stick at the rim ramps to ~180 deg/s in 0.3 s. |
| PlayerController (`player/`) | Character + CharacterMovement, camera on the head | Walk 1.7 m/s, run 4.7, crouch 1.05; stamina, head bob (3.6 cm / 1 deg walk), breath following stamina (attack 2.2/s; release by effort depth, 0.8/s after an emptying run down to 0.3/s for a shallow one: `breathRelease`). |
| ViewArms (`player/ViewArms`) | First-person arms Skeletal Mesh (`SK_LeahArms`, `SK_LeahYoungArms`; at home in 1.5-1.8 `SK_LeahArms_Home` on the same skeleton and montages, per level from `DT_Scenes.ArmsRig`) on the camera, UE5 First Person Rendering (or a depth-range material) so it never clips; one Anim Montage per take with Anim Notifies `Reach` / `Grab` / `Release` | Hidden by default; an interactable's `Arms` (`DT_Interactables.Arms`) is its use montage: the view eases to the target, she steps in if it is out of reach (input locked meanwhile), the use's sound and actions fire on `Reach`; a held prop attaches to the `hand_r` socket (`SOCKET_Hold`, `SOCKET_Suit`, `SOCKET_Screen`, transforms printed by `art/build_fp_arms.py`) at `Grab`. The rig turns and leans (motion-warp target) so the take's contact lands on the target; it lags the look slightly, counter-sways on the step and rises with the breath, scaled by the camera-motion setting. A cutscene `emit arms.play { take, pos, from, fade }` is an animation track on the arms in the Level Sequence (1_1_leave: the locks, the photo, the door). Lighting: the overlay mirrors the lights that reach the hands most (scored by falloff and cone), samples the scene's baked light at the hands into an L1 light probe (BaseScene.bakedLightAt: the volumetric lightmap sample) and adds a soft fill from over her shoulder scaled to that light (a directional light on the first-person lighting channel). |
| SceneManager, BaseScene (`core/`) | One level per scene id, Level Streaming; GameMode per scene | Queued/deferred scene change, fades (out 0.6 s, in 0.8 s unless the scene says otherwise), autosave on entry, a scene chunk that fails to fetch retried once, then (production) the load-failure card with RELOAD instead of any fallback scene (the save points at the scene it was going to; in Unreal a failed level stream or a missing pak chunk shows the same card), scene-scoped state reset on exit (incl. room tone 1 and the default reverb; the next scene's `roomTone` / `reverb` applied before its `enter()`). A scene's subscriptions, loops and own materials end with it (`BaseScene.on`, `loop` / `track` / `playSound`, `own`: unsubscribed, stopped and freed as it exits); in Unreal they are the level actors' EndPlay. Lights, baked fill, glows and positioned sounds come from data (`addLights`, `setBake`, `glowDef`, `soundAt`). Under the black of a load it links every program the scene will draw (`Renderer.warm`), the arms in their overlay pass (`warmOverlay`) and the whole scene graph again for the overlay's light set (`warmHeld`), so no prop handed to Leah's arms compiles at the grab; objects hidden at load (an actor revealed on a cut) are shown for that pass, the first-person rig the scene uses is loaded then (`ViewArms.prepare`) with any material the scene puts on its parts later (`armsMaterials`), and a light never leaves the graph mid-scene (its intensity goes to zero: a light count change recompiles every lit program); in Unreal: PSO precaching for the level and the first-person primitives behind the loading screen. After 4 s of quiet past a scene's fade-in (and on the title) the next scene's chunk and its files' bytes are fetched ahead into the HTTP cache, one scene at most, nothing decoded (`assets/prefetch.ts`); in Unreal: stream the next sublevel in, not visible. |
| CollisionWorld (`core/Collision`) | The physics scene (UCX hulls, Box components) and its broadphase | Boxes, optionally turned about Y; a uniform 2 m grid over XZ for worlds of 48+ boxes (results equal the full scan); boxes moved in place (doors, walkers) are found by `sync()` once a frame. |
| Triggers (`core/Triggers`) | Trigger Box volumes (`DT_Triggers`: Location, BoxExtent) + a timer manager | Fires on the player's chest point; `once`; `if` conditions on flags; `onExit`; actions run in order, `scene` last. |
| Flags, SaveSystem (`core/Flags`, `save/`) | SaveGame object (SaveData v2: scene, spawn, objective, flags, fired trigger ids) | Saves only scenes in the demo order; checkpoint restores re-mark fired triggers. A save whose level is not in this build (a save outliving a deploy) continues at the nearest earlier built level in the order, at its start (default spawn, its own objective, flags kept); with none, no CONTINUE (`resolveSaveScene`). A missing level is never "stayed in" from the title backdrop: back to the title. |
| DialogueSystem (`dialogue/`) | Dialogue subsystem reading `DT_Dialogue` / `DT_DialogueSequences`; voice `S_<line id>` | Two channels, `main` and `phone` (a call goes on while Leah examines); a new play preempts its channel; `waitFor` trigger/event/flag; `lockInput`. Phone lines through the phone filter (Submix effect). Calls ring in `RingPattern` scheduled on the audio clock (sample-accurate, frozen by pause), `OnAnswer` on connect, `OnMissed` after `MaxRings`, `OnEnd` on hang-up; a cutscene holds the ring and hides the phone widget. Choice points (`DT_DialogueChoices`): when the line's time is up a UMG plate in the subtitle band offers 2-3 options (number keys, W/S or d-pad/stick and Interact, a mouse click; prompts follow the last device), the question's subtitle held above it, the player's movement locked; the line's `ChoiceTimeout` picks `IsDefault` with a draining bar; a pause freezes it and the press that closes the pause menu never picks; a cutscene hides and freezes it. |
| Captions + subtitles (`ui/Hud`, `captionStack`) | UMG subtitle widget fed by the dialogue subsystem and by Sound Cue captions from `DT_Captions` | Subtitles always on; caption priority threat > info > ambience, at most 2 sfx captions, 1 beside a line, 1 ambience; never rise into the view (low band near a figure). |
| ObjectiveSystem (`objectives/`) | Objective subsystem + `DT_Objectives` | Scene-scoped: leaving clears it; the next scene's objective on entry. |
| InteractionSystem (`interaction/`) | Line trace from the camera + an interface on interactables (`DT_Interactables`) | View cone dot > 0.97, within 2 m, nothing solid between (trace stops `radius` short); prompt shows the bound key/button. |
| CutsceneSystem (`cutscenes/`) | Level Sequencer (map in the module comment) | Camera "third" = CineCamera keys (`From` at t, `To` at t + duration, ease as the curve); "first" = blend back to the player camera over `duration`, and at the hand-over every remaining state event (flag, objective, emit, post, music) fires before the HUD returns; skip = fade to black, jump to the end state on a fully black frame, fade in from the next; input lock owned by the cutscene. Scene `emit` events become Sequencer event tracks (e.g. `test_room.cine_mark` puts Leah on her mark, `test_room.cine_rim` turns on the shot's rim light; its payload `{ offset, reach, power, color, follow, tube }` is a per-shot light key, i.e. a point-light track in the Sequence: `Offset` (exported in UE axes and cm) is horizontal from Leah's position (X, Y relative to her) with an absolute height (Z is the light's height above the floor, not above her), attenuation radius = `reach` (metres as authored: x 100 for cm), intensity = `power`, light colour, `follow` 0..1 = how much of the corridor tube's flicker the light follows (0 = steady, 1 = flickers with the tube), `tube` 0..1 = how much of the real fluorescent batten's light stays on for the shot (a multiplier on its intensity, 1 when absent: the 6.3 s shot dims it to 0.35); `test_room.cine_rim_off` fades the rim out over 1.2 s and puts the batten back to 1 at once). |
| Tuning minigame (`minigames/tuning/`) | A bench actor with a render-target (or material-parameter) scope screen, a widgetless input context, `DT_Tuning` | The dial (0..1) sets the live wave's frequency (`min + v (max - min)`); match 1 within `Tolerance`, 0 at `Window`; held `Hold` s in tolerance locks a layer, the hold drains at `Decay` x time outside; layers in order, each from its `Start`. Mouse x / wheel / A-D / right stick x / triggers turn it (Dial rates), a click per `detent`. Static falls as (1 - match)^2, the hum rises with the match, "[The hum steadies]" on a lock. A scene may freeze the dial and knock it off (1.2: the bench suit's burst). |
| ThreatPresence (`scenes/shared/ThreatPresence.ts`) | `UThreatPresenceComponent` on every eater actor (one per figure; every number a UPROPERTY) | What an eater does to the senses by being near, per frame from the XZ distance to the pawn: its static (`sfx.static.suit`, Sound Class `Threat`, attenuation off) on the curve `threatGain(d)` (`audio/threatCurve.ts`: silent past ~13 m, surfacing at 8-7 m, 3.15 dB/m from 6.2 to 2 m, still rising inside 2 m) as a Curve asset, trimmed -9 dB under a cutscene; occlusion by a line trace to the chest socket (low-pass, -6 dB); Leah's steps dipped around 3.6 kHz (a Submix effect parameter from the distance); "[Static roars]" once inside 3 m in clear view (re-armed past 6 m) and the caption band low inside `lowIn`; screen snow `StaticAmount` = snowMax x smoothstep(10, 1.2, d)^1.5 (a post-process blend weight per owner); the figure's own prelit glow `FigureGlow` = smoothstep(3.2, 1.5, d) on that figure's MID only. Releasing it (the figure gone) silences and clears all of it at once. Used by the test room's figure and 1.1b's still figure. |
| Scene tuning (`BaseScene.tuningValue`, scenes.json `tuning`) | `DT_SceneTuning`, read by the level Blueprint / the scene's actors on BeginPlay (Get Data Table Row `<scene>__<key>` into a variable) | How the web build reads it: scenes.json `tuning[key]` is a bare number or `{ value, unit?, note? }` (schema.ts SceneTuningDef, validated: camelCase key, finite value, known unit, whole `count`). Scene code calls `this.tuningValue(key, fallback)` once, in `load()`/`enter()` or a field read there, never per frame; the runtime uses the value exactly as written (metres, seconds, dB: no conversion at run time; only the export turns `m`/`mps` into cm and cm/s). If the key is absent it returns `fallback` (the scene's former constant) and warns once per scene and key, so a scene keeps running while its numbers move and a missing row shows in the console. What goes in: gameplay-facing design numbers (timings, distances and radii, patience, speeds, mix levels a designer would tune). What stays in code: rendering and maths internals (shader constants, easing shapes, cull margins, allocation-free scratch sizes) and the engine-wide tunings with their own homes (PlayerController `DEFAULT_TUNING`, audio levels in AudioSystem / foley `FOLEY_LEVELS`, the tuning minigame's `DT_Tuning`). In Unreal, read each row once at BeginPlay; a missing row should log like the web build does. |
| SuitOverlay (`suit/`, `ctx.suit`) | `USuitScreenComponent` on the player pawn: a post-process material for the band (its parameters = `PS1Renderer.setSuit`), an Audio Component for the hum (`sfx.suit.hum`, SFX class, no reverb send) | Leah's own suit seen from inside: the top edge of the slim 2017 flat panel at the bottom of the picture (15 Hz static cells, a rolling sync bar, a thin satin bezel and a straight glare line, cold spill on the world above), drawn in the 320x240 picture before the dither, only through her own eyes (a cinematic camera slides it away). The scene's `DT_Scenes` Suit* row is applied before the level's own start logic (web: `System.prepareScene`, before `enter()`), so a checkpoint restore that switches it on (`switchOn({ instant })`: full power at once, no power-on sound or caption, no false starts) stands. Power on opens the tube from a line (an `auto` switch-on stutters twice first; `sfx.suit.on` captioned), off closes it. The hum and picture rise with the nearest eater on the eaters' own loudness curve (`suitThreat(d)`), `forceShift` fakes that rise, `drop(s)` is dead silence then a stutter back, random flickers at the scene's rate (REDUCE FLASHING: a third of the jolt, no deep drop-out). Q toggles it where `SuitToggle`. |
| ScareSystem (`scares/`, `ctx.scares`) | A `UScareSubsystem` (WorldSubsystem) reading `DT_Scares` and `DT_ScareTargets`; one component or Level Sequence per kind | Every scare is a data row; a kind is a runner (kinds/: staticCutout a Sound Class mix modifier taking Threat and the beds to 0 plus the static master off; flicker a float curve on the light's intensity and its emissive with an arc cue at the fitting; windowSlam a Level Sequence on the window actor: pane transform, figure visibility, slam cue, the suit's flicker; reflection a figure behind Leah shown only in a glass while she looks at it; footstepsStop a component bound to the player's footstep notify; grab the sting, its cue and the static jolt on a Sequence's first frame, the level's own grab (2.7: the yank Montage and the camera drop) fired from its event track). Once per save by default (a flag, so no restore replays it); one run per id. Events start/end. The reflection's (and a window's `opening`) mask is the stencil (`reflectionSlot.ts`: a quad writing stencil 7 where the glass shows, a far-plane depth reset there, the figure stencil-tested): in Unreal Custom Depth / Stencil on the figure with a post-process material that draws it only inside the glass's stencil, the walls behind never hiding it. |
| Frame budget (`rendering/Renderer`) | `stat unit`, `stat rhi`, a per-view draw-call budget | The 150 draw calls / 50k triangles a frame count every scene pass of it: the main pass, the arms overlay and any extra pass a scene draws (1.3's door mirror, 1.7's peephole lens: `Renderer.beginFrame` / `countPass`, `info.passes`). In Unreal a SceneCapture or planar reflection is a whole extra view: count it, gate it on the surface being on screen, limit its show flags and distance. |
| StealthSystem (`stealth/`, `ctx.stealth`; rules in `stealthLogic.ts`) | A `UStealthSubsystem` (WorldSubsystem) reading `DT_StealthWatchers`, `DT_Dampener`, `DT_LightZones` and the scene's `stealth*` `DT_SceneTuning` rows; guards as Characters on a spline (Behavior Tree: patrol, stop and turn, walk on), scanners as actors with a sight cone; AI Perception sight for the line of sight (see-through colliders = a trace channel chain-link ignores) | One meter per watcher (0..1): while she is in its cone, in range and in clear sight it fills at `stealthFill` x light (`DT_LightZones` share, `stealthLit` in light, `stealthDark` in the dark; a guard's torch or a scanner counts as lit) x posture (`stealthCrouch` / `stealthStill` / `stealthRun`) x distance (`stealthNearBoost` inside `stealthNear`, down to `stealthFar` at range) x centring (`stealthEdge` at the cone's edge); crouched in the dark it stays under `stealthCalm`. Out of view it leaks (`stealthLeak`), drains once calm (`stealthDrain`). States: unaware -> suspicious at `stealthSuspicious` (a guard stops and turns to her last seen spot, `stealthTurnRate`; a sound and caption; `stealthSearch` s, then walks on) -> alerted at 1 (`stealthAlertGain` past suspicious): her feet locked, the static surges, fade (`stealthFadeOut`) and the last checkpoint restored (or the scene from `StealthRestart`). Scanners never see her while the dampener runs; guards still do inside `stealthDampenerNear`. Feedback is diegetic: the suit's static and hum by the highest meter (`suit.setThreat`), a vignette share steady under REDUCE FLASHING, guard steps and radio, the gate's hum and chirp. The dampener: Q / pad X in a scene whose row has one (before the suit's own toggle), a battery that drains while on and recharges off, a hum, a dying whine at empty, an LED on the box in her right hand (`SOCKET_Jug` of the arms for now) and a HUD bar (DAMPENER, cells; FLAT when empty). Events `stealth:state`, `stealth:spotted`, `dampener:power`, `dampener:low`. |
| ChaseSystem (`chase/`, `ctx.chase`; rules in `chaseLogic.ts`, `Traversal.ts`, `screenBreath.ts`) | A `UChaseSubsystem` (WorldSubsystem) reading `DT_Chase`, `DT_Paths`, `DT_Traversal` and the scene's `chase*` / `vault*` / `squeeze*` `DT_SceneTuning` rows; the eater a Character moved along a Spline Component (not navmesh: it follows the authored route through every obstacle); sight a line trace from its eye (`chaseEyeHeight`) on a channel chain-link ignores; vaults and squeezes as trigger volumes playing a canned Montage / camera curve | The eater keeps to the path: her progress is her position projected onto it (a local window `chaseProjectWindow` m around the last projection, so a loop never jumps), its speed `base + chaseRubber x (gap - startGap)` clamped to [min, max], so it closes when she stops and eases when she pulls away. Out of its sight for `chaseSightLose` s it loses her (`chase:lost` sight): it hesitates at `chaseHesitate` of its pace for `losBuy` s, then searches at `chaseSearch` until it sees her again (`chase:regained`). The dampener (Q / pad X) is a burst there: `BurstCost` of the battery at once, `BurstSeconds` invisible (`chase:lost` burst; it crawls, it cannot catch), then off. Within `catchDistance` it has her: feet held, the static surges, `sfx.chase.caught`, fade over `chaseFadeOut`, then the save restored (this scene's) or the scene restarted at `Restart`; with `scriptedAt` past that distance it emits `chase:scripted` and the scene takes over. Reaching the path's end (`chaseEndMargin`) ahead of it ends the chase `escaped`. Stamina drains at `chaseStamina` of its rate and comes back `chaseRegen` times faster while it runs. Its static is the threat curve (`ThreatPresence`, the suit's hum and tearing), the music bed `music.chase` with a peak layer `music.chase.peak` (`setPeak`). `ScreenBreath` lifts the suited figures' screens behind windows by its distance (`chaseBreath*`). Traversal: a vault carries her over in `vaultTime` (an arc `vaultClear` over the top, the eye tucked `vaultTuck` and rolled `vaultRollDeg`, feet locked as `traverse:vault`, landing `vaultLand` past it), auto when she pushes on into it (any forward move input: run, walk, winded, or stopped against it) facing it within `vaultFaceDeg`, `vaultWindedTime` times slower winded, or on its Interact (the interactable's `height` makes the wall top a vertical look target: DT_Interactables.HeightCm); a squeeze slows her to `squeezeSpeed`, rolls the eye `squeezeRollDeg` and scrapes her shoulder every `squeezeScrapeEvery` s. Events `chase:start`, `chase:lost`, `chase:regained`, `chase:caught`, `chase:scripted`, `chase:end { result }`, `traverse:vault`, `traverse:squeeze`. |
| MenuSystem, Hud (`menus/`, `ui/`) | UMG; copy from `ui.json` (export it as a String Table) | Every card shares the grain and scanlines (render the UI before the post pass or add the grain in UMG). |
| Settings | GameUserSettings subclass | Ranges/enums sanitised on load; `reduceFlashing` honoured by anything that flickers. |

## The look (Phase 8: late-PS2 / early-PS3)

Picture and bars: 16:9, no letterbox in play. While she is held (every cutscene shot, a connected call
in a scene with `DT_Scenes.FramedCalls`, P.1's closet, 2.6 from the pickup, 2.7 from the grab) two bars
of 12 % of the height close in top and bottom (a UMG overlay or the post material) and the lens opens
by 1 / 0.88 with them (`Renderer.setBars`, `BAR_SHARE`, `BAR_LENS`). In 2.6's jump and 2.7's grab the
eater is drawn over the bars (`setPopOut`): give its mesh a Custom Stencil value and let the bar pass
skip those pixels. Its hands on the bars are `src/scenes/depot/frameGrip.ts`: a Control Rig / Two Bone
IK per arm, the effector deprojected from the bar's edge on screen.


The 320x240 PS1 stage is gone (owner's direction, Phase 8): no low-resolution target, no vertex
snap, no affine warp, no 15-bit dither. What follows replaces `MF_PS1VertexSnap` and `PP_PS1`.

- **Resolution:** the display's (the web build: CSS pixels x min(devicePixelRatio, 1.5) x a dynamic
  render scale 0.5..1, MSAA x4, filtered up). In Unreal: native resolution with dynamic resolution or
  TSR at a fixed screen percentage; MSAA or TAA either is fine. Still no bloom, no motion blur, no
  lens effects.
- **Materials** (`rendering/ps1Material.ts`, `createPS1Material`: the name stays, the patch changed):
  per-pixel Lambert, textures filtered (trilinear, mips, anisotropy 8) with a faint per-texel detail
  grain up close (`DETAIL_AMOUNT`), linear distance fog. Three terms of light: the scene's real
  lights x `DIRECT_GAIN` 1.5; the baked fill (vertex colours from `DT_BakeEmitters`) x `BAKE_GAIN`
  0.6; and a sky lift, a hemisphere fill from the scene's ambient colour (`setSkyLift`: sky
  `LIFT_SKY`, ground `LIFT_GROUND`, never under `LIFT_FLOOR`), which is what keeps every scene
  readable. In Unreal: default lit materials, a Sky Light at the scene's ambient colour for the lift,
  the bake as vertex colour or lightmaps.
- **Shadows:** a light row with `DT_Lights.CastShadows` casts (one or two key lights a scene, PCF
  soft; 1024 px for a spot or the sun, 512 px cube faces for a point light; a dark light draws no
  map). Every solid lit mesh casts and receives; glass, glows, screens, emissive fittings and `UCX_`
  hulls do not cast (`lighting.ts prepareShadows`). In Unreal: Cast Shadows on those lights only.
- **Post-process material** (from `rendering/postShader.ts`; the web build runs it as two passes: a
  develop pass at the scene's internal resolution, then a display pass that only reads the
  developed picture, so the tone mapping's cost follows the render scale; one material in Unreal):
  exposure (`EXPOSURE` 1.7) ->
  ACES filmic tone mapping -> display gamma -> brightness, split-tone grade (shadow tint linear
  (0.006, 0.028, 0.068), `Grade`), `Desaturate`, the suit band, tape damage (wobble, line jitter,
  head switching, the tracking band: only with `TapeDamage`, nothing at rest), `ChromaBleed` (rest
  0.12), film grain at 24 Hz (`GRAIN` 0.03, display pixels), the suit `Static`, `Scanlines` (rest 0),
  `Vignette` (rest 0.55), the fade to tape black.
  Scalar parameters with the same names as cutscenes.json `post` params (`desaturate staticAmount
  tapeDamage grade vignette chromaBleed scanlines`) so Sequencer drives them directly; `Static` is a
  sum of owners (each figure adds its share by distance).
- **Distance fog:** Exponential Height Fog off; use linear fog in the material (scene fog colour and
  near/far from `DT_Scenes` FogStartCm/FogEndCm) so the far end of a corridor is a void.

### Graphics tiers (SETTINGS > GRAPHICS: AUTO / LOW / MEDIUM / HIGH)

One table, `TIERS` in `src/rendering/quality.ts`, says what each tier spends per pixel. HIGH is the
look described above; LOW is for Intel HD / UHD class integrated graphics, where the first real
bench (docs/perf-log.md) showed the frame bound by per-pixel cost, not by triangles or draw calls.
A tier never changes materials, the light set, what casts, the grade, the fog, the audio or the HUD.

| Setting (`TierSettings`) | LOW | MEDIUM | HIGH | Unreal scalability |
| --- | --- | --- | --- | --- |
| `msaa`: samples of the HDR scene target | 0 | 2 | 4 | `sg.AntiAliasingQuality` (0 = FXAA, 2-3 = TAA / MSAA) |
| `fxaa`: edge filter in the display pass (on the developed luma) | yes | no | no | `r.AntiAliasingMethod 1` (FXAA) on Low |
| `pixelRatio`: most of the display's pixel ratio used | 1.0 | 1.25 | 1.5 | `sg.ResolutionQuality` (the upper bound) |
| `scaleMin` / `scaleStart`: dynamic render scale floor / start | 0.4 / 0.71 | 0.5 / 1 | 0.5 / 1 | `r.DynamicRes.MinScreenPercentage` 40 / 50 / 50, `r.ScreenPercentage` 71 / 100 / 100 |
| `shadowSize`: a spot or sun map's side (px) | 512 | 768 | 1024 | `sg.ShadowQuality` (`r.Shadow.MaxResolution`) |
| `shadowPointSize`: a point light's cube face (px) | 256 | 384 | 512 | `sg.ShadowQuality` (`r.Shadow.MaxResolution` for point lights) |
| `shadowTaps`: hardware-PCF taps per shadowed light | 1 | 3 | 5 | `sg.ShadowQuality` (`r.ShadowQuality` 1 / 3 / 5: the filter's sample count) |
| `shadowEvery`: shadow maps redrawn every n frames | 2 | 1 | 1 | Low: cache shadows (`r.Shadow.CacheWholeSceneShadows`, movable lights set to update on a timer) |
| `chroma`: the three extra taps of the composite-video colour softness | no | yes | yes | `sg.PostProcessQuality` (a static switch in the post material) |
| `detail`: the lit material's detail grain on magnified textures | no | yes | yes | `r.MaterialQualityLevel` (Low drops the detail node) |
| `anisotropy`: world textures | 2 | 4 | 8 | `sg.TextureQuality` (`r.MaxAnisotropy`) |
| `particles`: share of rain streaks and dust motes drawn | 0.6 | 1 | 1 | `sg.EffectsQuality` (Niagara spawn-rate scale) |
| `mirror`: scale of a scene's extra-pass target (1.3's door mirror 640x480, 1.7's peephole 384 px) | 0.5 | 0.75 | 1 | `sg.ReflectionQuality` (planar reflection / scene capture screen percentage) |
| `mirrorEvery`: the door mirror redrawn every n frames | 2 | 1 | 1 | scene capture `Capture Every Frame` off, captured on a 30 Hz timer |

- **AUTO** (`pickTier`, from the WebGL renderer string; Unreal: the hardware benchmark behind
  `UGameUserSettings::RunHardwareBenchmark` / `ApplyHardwareBenchmarkResults`): Intel HD / UHD and
  pre-Xe Iris, old AMD integrated parts (Vega 3, R2-R7, HD) and phone GPUs start on LOW; Iris Xe,
  integrated Arc, Radeon integrated graphics (Vega 6-11, 660M-890M), GeForce MX / GT and unknown
  GPUs on MEDIUM; discrete NVIDIA / AMD RX / Arc A- and B-series and Apple silicon on HIGH. While
  playing, AUTO steps one tier down when `GOVERNOR_WINDOWS` (3) one-second windows in a row are
  slow (mean frame over 20 ms) with the render scale already at its floor (`TierGovernor`); the
  step is remembered for that GPU until the player picks AUTO again. It never steps up by itself.
  The step's shader changes (shadow taps) wait for the next scene load; nothing compiles in play.
- `?gfx=low|medium|high` pins a tier for one page load (`?bench&gfx=low`); the debug overlay and
  `?bench` show the tier (`*` / `(auto)` when AUTO chose it).
- **Point-light shadows** (`rendering/shadowFaces.ts`): a static prop batch's triangles are sorted
  once, on scene entry, by the cube face they fall in around the scene's casting point light, and
  each of the six cube passes draws only its face's range plus the triangles that straddle faces.
  P.1's shadow pass went from 94.8k to 50.4k triangles, 1.4's from 108.7k to 56.3k, 2.1's from
  93.9k to 30.1k, with the same casters. Nothing to port: Unreal culls per cube face itself.

## Audio

| Demo | Unreal |
| --- | --- |
| Buses `music`, `voice`, `sfx` -> master (`AudioSystem`) | Sound Classes `Music`, `Voice`, `SFX` under `Master`; Submixes of the same names |
| Speech duck: effects bus -7 dB (`VOICE_DUCK_DB`), attack 0.08 s, release 0.4 s, two lines back to back never release in between | Sound Class Mix (or Submix sidechain) pushed by the dialogue subsystem while a line plays |
| Broadcast lines (`delivery: broadcast`: a TV or radio in the room): the set's speaker chain (`tvChain`: 250 Hz-5 kHz band, +4 dB cabinet resonance at 1.1 kHz, +2.5 dB at 3 kHz, tanh saturation), 3D at the set (`broadcastSource`, ref 2 m), room send 0.32, `BROADCAST_VOLUME` (5-6 LU under the -17 LUFS anchor), no speech duck | The voice line played as a 3D sound on the TV actor, Sound Class `Voice_Broadcast` with a Submix effect chain (band-pass EQ + waveshaper), excluded from the speech-duck mix |
| Body sounds soft clip (`STEP_KNEE_DB` -10 / `STEP_CEIL_DB` -7.2) | A Submix `Body` with a soft-knee Dynamics Processor; footsteps, breath and wading route there |
| Threat static (`{ threat: true }`): its own copy of that soft clip, then the duck make-up (`THREAT_DUCK_DB` -3.5 net under speech) | A Submix `Threat` (same Dynamics Processor) into `SFX`, its Sound Class Mix duck 3.5 dB lighter than the rest of `SFX` |
| Gameplay make-up +5 dB (`GAMEPLAY_MAKEUP_DB`) after the body/threat clips, then the gameplay ceiling (-7.5 knee / -4.5 dBFS) on effects + reverb return: room ~-33 LUFS, walk ~-26, run ~-19 (integrated; the loudness table below) | Submix output gain on `SFX`, then a Dynamics Processor on it |
| Jump scares bypass the make-up and the ceiling (`{ scare: true }`): a hit held 0.45 s and a tail, momentary max ~-5.6 LUFS, peaks -5 dBFS, a small room send (`SCARE_SEND` 0.05); limiter -3 dBFS, safety clip from -4.5 to -1 dBFS | A `Scare` submix straight to master (its own small reverb send); a master limiter |
| Scare duck: every threat voice -8 dB (`SCARE_DUCK_DB`) ~30 ms after a scare starts, held 1.5 s, back over ~1 s | A Sound Class Mix on `Threat` pushed by the scare cue (fade in 0.03 s, duration 1.5 s, fade out 1 s) |
| Occlusion (`{ occlusion: true }`, `setOcclusion(k)`): -6 dB and a 1.5 kHz low-pass when a wall is between the listener and the source, glided 0.3 s | Sound Attenuation > Occlusion: Enable Occlusion, Low Pass Filter Frequency 1500, Volume Attenuation 0.5, Interpolation Time 0.3 |
| A threat's static under a cutscene: -9 dB (scenes.json `test_room.tuning` `cineStaticDb`), eased 0.8 s (`cineStaticGlide`) | The Level Sequence pushes a Sound Class Mix on `Threat` (-9 dB, fade 0.8 s) for its length |
| Cutscene `"sound"` event `volume` (linear, default 1; `DT_CutsceneEvents` Value) | The Sequencer audio section's Volume |
| UI sounds (`audio.ui`: move, tick, select, back) on their own context, heard over a paused game; `ui.interact` / an interactable's `sound` (`DT_Interactables` Sound); `ui.objective` on an objective change in play | Sound Class `UI` (Is UI Sound: on, so it plays while paused) under `Master`; the interactable's Use Sound; an objective-updated cue played by the objective subsystem |
| Title card: the backdrop's beds 6 dB down (`TITLE_BED_DB`) while the state is `menu` | A Sound Class Mix on `SFX` active on the title map/menu (-6 dB, fade 1.2 s in, 0.6 s out) |
| Text with VOICE ACTING off (setting `voices`, the default): the line types on with a soft click (`ui.type`) and holds long enough to be read aloud; Interact finishes the typing, then the page, then the line | The subtitle widget's typewriter; the dialogue subsystem plays `SW_<line id>` only when the setting is on |
| Soft props (`BoxCollider.soft`: holdall, mattress): never a step, a brush plays `sfx.brush.fabric` (`player:brush`) | A collision channel the Character can't step up onto (Can Character Step Up On: No) and an overlap/hit cue |
| Room reverb presets `room`, `corridor`, `small`, `street` and the room tone level: per scene from scenes.json `reverb` / `roomTone` (`DT_Scenes` Reverb, RoomTone), applied before the scene's `enter()` and reset (room tone 1, the default reverb) on every exit; a scene may still change them in a scripted beat (1.1's mute drops the room tone) | Audio Volumes with Reverb Effects / Submix reverb per space; the room tone a Sound Class Mix level per level |
| 3D sounds: refDistance 1.5 m, rolloff 1; a scene's positioned beds and one-shots are scenes.json `sounds` (`DT_SoundEmitters`) | Sound Attenuation (inner radius 150 cm, natural falloff); Ambient Sound actors at the rows' locations |
| Phone filter | Submix `Phone` with band-pass EQ and a little distortion |
| Voice files `public/assets/audio/voice/<line id>.ogg` (generated speech: Kokoro-82M, Apache-2.0, cast in `tools/voices/voices.json`, made by `tools/voices/generate.py`; -15 LUFS in the file = the -17 LUFS anchor at the output) | `SW_<line id>` waves from the 48 kHz sources `art/audio/voice/<line id>.wav` (imported to `Audio/Voice`, `SC_Voice`, by `import_all.py` when present); `S_<line id>` cues. A line's time is its wave's length + 0.25 s; the jaw flap runs over the wave's length (`DialogueSystem.spokenSeconds`) |
| Placeholder sounds: procedural synths (`src/audio/foley.ts`, `dsp.ts`, `placeholderAudio.ts`), seeded so every render is the same; `npm run audio:placeholders` renders them to `art/audio/placeholders/<asset id>.wav` (48 kHz mono 16-bit; `--all` for every synth, `--check` against `list.json`). The WAVs (~33 MB) are gitignored; `list.json` (committed) lists id, synth, loop, length, LUFS M/S and peak of each | Temporary `SW_<asset id>` waves to block out a level until the real recordings come; each is already levelled to its asset's K-weighted level, so a real file levelled to the same LUFS drops in |
| An asset's `vary { rate, gain }` (one-shots only: a random playback rate within +-rate and gain within +-gain dB per play, `varyPlay`) | Sound Cue Modulator node (Pitch Min/Max = 1 -+ rate, Volume Min/Max = 10^(-+gain/20)); with several real takes, a Random node in front of it |
| Landings (`landIntensity`: footstep intensity by fall height, `LAND_INTENSITY` 0.4 m 0.68, 0.9 m 0.8 (about a heavy step), 2 m 1.15, 4 m 1.6; crouched x0.8) | The landing cue's volume from a Curve over the fall height (Character `OnLanded`, velocity Z), through the `Body` submix |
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

**Exports are bound to their sources.** Every exporter ends in `glbkit.finish_glb`, which has
`art/lib/sourcestamp.py` record, when the build script exits, the GLB, its FBX twin and its shared
textures, with the sha256 of the build script and of every local kit module it imports
(`charkit`, `peoplekit`, `propkit`, `citykit_atlas`...), in the committed manifest
`art/export/sources.json` (one line per model). `npm test` (`tests/artSources.test.ts`, without
Blender) recomputes it and fails when a script or kit changed after the export ("re-run
art/build_leah.py"), when a GLB/FBX/texture is not the bytes its script wrote (hand-edited, or
exported from a changed `.blend`), or when a committed model has no entry; `npm run art:sources`
prints the same list. The `Art exports rebuild` workflow (`.github/workflows/art.yml`) rebuilds every
model headless (`art/rebuild_all.sh`, the `bpy` 5.3.0 module from PyPI) and fails unless every file
comes out byte for byte the committed one. So the FBX in `art/export/unreal/` is always what the
scripts make today: rebuild from the scripts, never from a `.blend` edited by hand (the `.blend`
files are saved for inspection; Blender's save is not byte-stable, so they are not hashed).


Every committed FBX is re-checked by `npm test` without Blender (`tests/fbxExport.test.ts`, a binary
FBX reader in `tests/fbx.ts`): GlobalSettings UnitScaleFactor 100, UpAxis 2/+1, FrontAxis 1/+1,
CoordAxis 0/-1; a static mesh's node tree (`SM_<Name>` at the root, `UCX_<SM_Name>_NN` hulls at the
root, `SOCKET_` empties and `emit_` meshes under the mesh, nothing else, no `.001` suffix, parts
0-20 file units); a character's height in metres and armature at scale 1; one `.glb` for every
`.fbx` at the same relative path (`props/city/` ships as `models/city/`). Two different meshes are
named `SM_StreetLamp` (the apartment's lamp column in `props/`, the city kit's in `props/city/`):
import them into separate folders, or rename one at the source.

- **Characters** (`art/build_*.py` -> `art/export/unreal/SK_<Name>.fbx`): FBX 7.4, geometry in
  metres with `UnitScaleFactor` 100 declared (Unreal converts to cm on import; asserted by
  `charkit.assert_fbx_unreal`), Z up / -Y forward, no leaf bones, deform bones only (UE Mannequin bone names). The
  idle is exported as one take named exactly `A_<Name>_Idle` (`A_SuitedFigure_Idle`, `A_Leah_Idle`).
  Import: Skeletal Mesh, Import Animations, Uniform Scale 1.0, Convert Scene on, Force Front XAxis
  off, Use T0 As Reference Pose off, Normals *Import Normals*, Vertex Color *Replace* (baked AO),
  Material *Do Not Create*. Retarget with an IK Rig (chains in `art/README.md`). Leah's
  `eyelid_upper_l/r` bones (children of `head`) blink in her idle by scaling along their length;
  they are outside the retarget chains. A scene holds them open (or blinks them on cue) with
  `src/scenes/shared/eyelids.ts` (EyeLids: `hold(open)`, `blink()`, applied after the idles):
  an AnimBP layer over the takes' lids driven by a Sequencer float track.
- **Skeleton and retargeting (no finger or IK bones, by design).** The characters carry the UE4-style
  Mannequin body chain (`root, pelvis, spine_01..03, neck_01, head, clavicle/upperarm/lowerarm/hand,
  thigh/calf/foot/ball`) plus `jaw` and Leah's `eyelid_upper_l/r`. They have no finger chains (the
  hands are modelled as four curled fingers and a thumb skinned to `hand_*`: at 320x240 a hand is a
  few pixels, and the first-person arms are their own rig, `SK_LeahArms`, with modelled finger
  poses per grip take) and no `ik_foot_*` / `ik_hand_*` bones. Adding them was weighed and left out:
  every take and both export formats would change for bones nothing animates, and UE5 does not need
  them to retarget. The path in Unreal:
  1. Import `SK_<Name>.fbx` (settings above). Create an **IK Rig** on it with the chains
     Spine `spine_01`-`spine_03`, Neck `neck_01`-`head`, LeftArm `clavicle_l`-`hand_l`, RightArm
     `clavicle_r`-`hand_r`, LeftLeg `thigh_l`-`ball_l`, RightLeg `thigh_r`-`ball_r`, retarget root
     `pelvis`; add Full Body IK goals on `hand_l/r` and `foot_l/r` if the game needs IK.
  2. Create an **IK Retargeter** from the UE5 Mannequin's IK Rig (`IK_Mannequin`) to it. Manny has
     `spine_01`-`spine_05` and `neck_01`-`neck_02`: the chains map by name (Spine, Neck), not bone to
     bone. Leave Manny's finger chains (`index_*`...`thumb_*`) unmapped: they retarget to nothing
     and the hand keeps its modelled pose. Both rest poses are A-poses (ours ~30-34 degrees, Manny's
     ~45): run *Auto Align* in the retarget pose.
  3. Foot and hand IK for the final game: add **virtual bones** in the Skeleton editor
     (`VB ik_foot_l` from `root` to `foot_l`, and so on) or generate the `ik_*` bones with the
     Mannequin's *IK Bone* setup; Control Rig / the AnimBP's leg IK reads those. The web build's
     takes keep their own bones only, so nothing here breaks when the IK bones are added in Unreal.
  4. `jaw` and `eyelid_upper_*` are outside every chain: drive them from the takes (lip flap,
     blinks) or a facial pose asset; retargeting leaves them alone.
- **Textures**: import the shipped atlases in `art/textures/T_<Name>_D.png` (64-256 px; every one,
  `T_Leah_D` included, is 256 px or less). `art/textures/hires/` holds higher-resolution paint
  sources (`T_Leah_D` at 512 px, its face painted at 2x), downsampled into the shipped files: keep
  them for repaints, do not import them. Settings: Filter Nearest, No Mipmaps, compression
  UserInterface2D, sRGB on. Material: BaseColor = texture x vertex colour. The FBX never embeds
  them; it references each atlas by a path relative to the FBX into `art/textures`
  (`../../textures/T_Leah_D.png` from `art/export/unreal/`, `../../../textures/...` from `props/`,
  `../../../../textures/...` from `props/city/`: `charkit.fbx_texture_paths`), so Unreal's importer finds
  them from any checkout and the FBX bytes do not depend on where it was built; `npm test`
  (`tests/fbxExport.test.ts`) fails on an absolute texture path or one that does not resolve to
  `art/textures`. The web GLBs do not embed them either: every exporter ends with `glbkit.finish_glb`
  (`art/lib/glbkit.py`), which writes each atlas once to `public/assets/textures/models/T_<Name>_D.png`
  (byte for byte its `art/textures` source: a GLB carrying another picture under that name fails the
  export, no hashed fork is ever written) and points the GLB's image at it by a relative `uri`;
  AssetManager shares one texture per file (one fetch, decode and upload however many props use the
  atlas: 11.4 MB of embedded copies became 1.8 MB of shared files). `npm test`
  (`tests/glbAssets.test.ts`) fails on an embedded image, a missing file, a name that is not
  `T_<Name>_D.png`, a shipped PNG that differs from its source or one no GLB references;
  `python3 art/lib/glbkit.py public/assets/models` fixes a GLB written without it.
- **Web-only packing (nothing to rebuild in Unreal):** the GLBs are meshopt-compressed by
  `tools/glb-pack/pack.mjs` at the end of `finish_glb` (20.2 MB -> 9.9 MB); the FBX files carry the
  full, uncompressed data. Skinned GLBs also hold a half-density index buffer the web build draws
  past ~15 m (`src/assets/modelLod.ts`, `LOD_FAR` / `LOD_NEAR`): in Unreal use the engine's own
  skeletal LOD generation on `SK_*` instead. The web build draws a route scene's per-cell prop
  batches through one `BatchedMesh` per material (`src/scenes/blocks/cellDraw.ts`); in Unreal the
  placed static meshes are instanced or merged by the engine (HISM / Nanite), so nothing carries over.
- **Names:** exported node and mesh names are plain: never a Blender name-collision suffix
  (`SOCKET_Hinge.001`), which Unreal would import as a socket a Blueprint looking up `Hinge` never
  finds. `propkit.plain_names` gives every exported prop its plain names (the flat's four doors are
  built in one .blend); `charkit.assert_fbx_unreal_prop` rejects a `.NNN` on any node or geometry
  (sockets `SOCKET_[A-Za-z][A-Za-z0-9]*`, emit parts `emit_[a-z][a-z0-9_]*`) and the GLB test does
  the same for the web files.
- **Static props:** `SM_`, pivot at the base centre, `UCX_` collision matching the visible mesh
  (never an invisible wall).
- **Sets** (`art/sets/build_*.py` -> `art/export/unreal/sets/<set>/SM_*.fbx`): the shells are level
  kit in set space (place at the level origin); the props are placed from sets.json (`flat`,
  `flat_p1`, `flat_p2` for P.1/P.2: positions in the game frame, rotY in degrees; `DT_SetPlacements`).
  The flat's candles are sets.json `flat.candles` (`DT_Candles`), the light in its windows `flat.glows`
  (`DT_Glows`), its lights and fill scenes.json p1 / p2 `lights` and sets.json `flat.bake`. Doors are `SM_Flat_*Door` actors swung about their hinge (Timeline); the closet crack in P.1 is the
  left leaf at 15 deg. The P.1 set's battery (scenes.json `tvBattery`, `DT_Scenes` TvBattery) is a
  float on the scene's GameMode: drains `1 / WalkSeconds` per second while Leah moves (x `RunFactor`
  running), dims the held set's screen/light below `Low`, and at 0 restores the checkpoint.
- **Peter's home (1.4, again in 2.1):** the `SM_PH_*` kit from `art/props/build_peter_home.py`
  (`art/export/unreal/props/SM_PH_*.fbx`, atlases `T_PeterHome_D` / `T_PeterHomeProps_D`, 256 px).
  The level pieces (`SM_PH_Shell`, `_Lino` (the kitchen floor, surface tile), `_Kitchen`, `_Yard`, `_City`, `_KidsCorner`) are in room space:
  place each at the level origin (room frame in `src/scenes/peterHome.ts`). The furniture and doors
  have base-centre pivots; their placements (game frame, metres, yaw in degrees) are sets.json
  `peter_home` (`DT_SetPlacements`). `emit_` parts (windows, TV, lamp shades, back-door pane) are
  emissive slots; `SOCKET_Light` marks a shade's bulb. The scene's baked fill (sets.json
  `peter_home.bake`, scaled 0.7 by `prelight`) is a lightmap in Unreal; its four point lights are real
  (sets.json `peter_home.lights`), and the back step's rig is scenes.json 1_4 `lights` with variant
  `step` (`step_fill` rides 0.32 / 0.2 / 0.3 m off the camera: a light on the camera rig). The
  people's head turns toward Leah and the back-step sitting pose are additive bone offsets in the
  demo (Control Rig / Look At, a sit animation); lip flap is the `jaw` bone between a line's start
  and end. Expressions (frightened, numb, grief) are keyed in each take on the extra face bones
  `brow_l/r` and `lip_corner_l/r` (art/README.md "Expressions"); they come in with the AnimSequences.
- **Test room:** `src/scenes/testRoom.ts` and the `test_*` data rows are a systems test bed, not
  game content; its runtime-built props are not carried over.
- The demo's prelit vertex attribute `_ps1baked` (the suited figure's screen glow and rim) is
  web-only: in Unreal light the figure with the screen's emissive and a small local light.
- **Leah's apartment** (`art/props/build_apartment.py`, `SM_Apt_*` + `SM_StreetLamp`): one level
  `L_Apartment` for 1.1, 1.5-1.8 and 2.4/2.5. The static props are sets.json `apartment`
  (`DT_SetPlacements`); the moving pieces stand on the scene's marks (scenes.json `1_1` marks
  `apt_door`, `apt_lock_upper`, `apt_lock_lower`, `apt_chain`, `apt_photo`, `apt_tv_screen`,
  `apt_couch`, `apt_suit`: `DT_Marks`, converted like the rest of the data; `src/sets/apartment.ts`
  `APT_MARKS` reads them), and 1.1's interactables sit on the same marks (`at` + `offset`,
  `DT_Interactables` Mark / Location): a scene that reuses the set (1.5-1.8, 2.4/2.5) copies the
  `apt_*` marks. The room pieces (`SM_Apt_Floor/Walls/Ceiling/Hallway`)
  are authored in room space and go at the level origin. Moving pieces become Blueprints:
  `BP_AptFrontDoor` (leaf hinged at its pivot, opens inward to 60 degrees; `SM_Apt_LockThumb` x2
  turning on their spindle, `SM_Apt_DoorChain` swinging on its frame anchor, the photo frame
  straightened on the way out) and `BP_AptTV` (`MI_TVBroadcast`: the card is a UV offset into
  `T_HalcyonBroadcast_D`, 128 x 96 px cells; the MUTE / POWER LOCKED OSD and the ticker are
  additive quads over the glass). Baked fake light by time of day (`apartmentLight`, emitters sets.json
  `apartment.bake.morning` / `.night`) is the stand-in for a Lightmass bake; the four movable lights
  are sets.json `apartment.lights` (one row per light and time of day, the same ids: `DT_Lights`
  `apartment__<id>__<variant>`; the desk lamp and the hood on their props' `Light` sockets); the
  pools of light on the floor and the bench are `apartment.glows` (`DT_Glows`).

## City kit (1.1b, 1.3, 2.2, 2.7)

`art/props/build_city_kit.py` writes 62 `SM_` pieces to `art/export/unreal/props/city/` (list and
pivots: art/README.md "Static props"; the 21 named businesses `SM_Shopfront_*` and the tenements
`SM_Tenement_C/D/E/F/B2` are Phase 8's, from the table `art/props/city_fronts.py`). Import as the fixtures below: Static Mesh, Combine Meshes on,
Import Collision on (`UCX_`), sockets from `SOCKET_` empties, Uniform Scale 1.0. Materials, one
per atlas: `M_CityFronts` (T_CityFronts_D, 1024 x 512: the businesses' fascias, windows, doors, sign faces, walls and trims; opaque like M_CityKit; the lit signs at night are the scene's glow decals `shop_green` / `shop_red` / `shop_cold` in DT_Glows, an emissive decal or a small emissive card in Unreal), `M_CityKit`, `M_CityStreet`, `M_CitySigns`, `M_CityWreck` (the burned bus `SM_Bus_Burned`;
opaque, BaseColor = texture x vertex colour AO) and `M_CityCutout` (**Masked**, opacity mask = the texture's alpha, clip 0.5, two-sided: the
chain-link, scaffold netting, chalk and puddle decals; the web build batches it apart and cuts it in
`ps1Material.ts` FRAG_MAP: past `CUT_NEAR` (1.2 m) its mipmapped alpha against a 4x4 screen-position
Bayer (a fine mesh far off becomes a stable screen-door grey, not moire), inside it the alpha
filtered between texels cut at `CUT_NEAR_EDGE` 0.47 (wire at arm's length stays a thin line, not a
checkerboard of texel blocks). In Unreal: mipmaps on T_CityCutout_D, DitherTemporalAA off, the same
screen-door on the far path). Okoye's `emit_sign` and the lamp's `emit_lamp` take `MI_CitySigns_Emit` /
`MI_CityStreet_Emit` (unlit; the sign glows by day at ~0.9, the dead last R is painted dark in the
texture). Each facade has a dark backing plane 0.95 m inside its face (web crack cover; harmless in
Unreal, or delete it). Puddles are decals; the demo puts a 12 mm `water` (footstep surface) box
under each one: in Unreal a Physical Material on a thin trigger/collision volume.

Layout: the 1.1b level is sets.json set `main_street` (one row per piece: asset, position in metres
in the world frame of schema.ts, yaw in degrees about +Y), exported converted as `DT_SetPlacements`
(Set `main_street`): spawn one Static Mesh Actor per row (or an ISM per Mesh), at Location / Rotation
/ Scale. Rows are tagged by part (`street_east`, `street_west`, `main_south`, `main_north`, `lot`,
`footways`, `roads`, `barriers`, `furniture`) and the far rows that carry both streets on into the
fog past the walk (`far_street_south`, `far_alleys`, `far_main_west`, `far_main_east`: seen, never
walked; their own World Partition cells / an HLOD layer in Unreal).
Okoye's Repair stands at (31, 0.15, -53.5) facing +Z; the 1_2 interior is the same building in
its own frame (`MAIN_STREET_TO_SHOP`, from sets.json main_street `frames.shop`, `DT_SetFrames`: offset (-31, -0.15, +57.2), no turn), so in Unreal the
shop interior sublevel sits behind that facade at that transform. walkToWork batches the block in
6 m cells (the set's `cullCell`, 6: rows bucketed by the pivot's cell, `DT_SetPlacements.Cell`; one
draw call per texture per cell) and draws a cell only if `ViewCuller`
(`blocks/viewCull.ts`) passes it: inside the fog's far distance (scenes.json 1_1b `fog.far`, 40 m;
people 2.5 m sooner, where they are ~93 % fog colour) and in the eye's own street or seen through
the junction's mouth (zones and a portal: sets.json main_street `cull`, `DT_CullZones` / `DT_CullPortals`), tested on the camera pose the frame draws
(`beforeRender`). In Unreal: World Partition / HLOD cells plus precomputed visibility (or cull
distance volumes) over the two streets, and exponential height fog ending at the same 40 m.
Faces pressed into a neighbouring building's mass are stripped at load (`stripHidden`, never a
facade's own window or shop recess): Unreal leaves them to occlusion culling.

## Set layouts, marks, paths and beats

Every static prop placement of every set lives in `src/data/sets.json` (`{ version, sets: { <id>:
{ frame, cullCell?, placements: [...] } } }`), laid down at runtime by `BaseScene.placeSet(setId,
opts)` and exported as `DT_SetPlacements`. The sets: `flat` (the childhood flat, P.1 and P.2; rows
with `variant` `night` only at night), `flat_p1` / `flat_p2` (each scene's own dressing),
`apartment` (Leah's apartment, 1.1 and Act 1's nights), `peter_home` (1.4), `okoye_shop` (1.2,
room frame) and `main_street` (1.1b's block, the world frame of schema.ts; also seen from 1.2's
window and the title). In Unreal: one level (or sublevel) per set, a Static Mesh Actor per row.
What stays in code (moving or derived pieces, not static placements): doors on hinges, P.2's
toppled bookcase (a non-yaw rotation), the apartment's moving pieces (ApartmentSet), the test room's
greybox. The flat's candles are data (`candles`, below), placed by `FlatScene.candle`.
- A row's `emit` names a slot: the scene hands each slot a material (the `emit_` parts take it;
  with no material for the slot they are not drawn). Unreal: the emissive MI the slot names.
- `name` gives a row a stable id the scene reads (a socket, a fixture's light position:
  `okoye_shop` `scope`, `bench_lamp`, `radio`, `clock`, `front_door`; `peter_home` `table`,
  `pendant_table`, `pendant_kitchen`; `main_street` `okoye_repair`): the DT row is `<set>_<name>`.
- `water: [hx, hz]` on a puddle row adds the 12 mm `water` footstep volume under it.
- `placeSet` options: `variant` (`day` / `night`), `filter`, `offset` + `rotY` (move the whole set:
  `MAIN_STREET_TO_SHOP` puts the block in 1.2's frame), `within` (a pivot box: the part a view can
  see), `collide: false` (a view through a window: no colliders), `emit`, `each(row, parts)`.

Marks, paths and beats are per scene in scenes.json:
- `marks: { <name>: { pos, yaw?, face?: [x, z], model?, gaze? } }`: where a character (feet) or a
  scene-driven prop (pivot) stands, turned by `yaw` (degrees, the model's own turn as in
  `addModel`: 0 = as authored, characters face +Z) or toward `face`; `gaze` [x, y, z] is where
  they look when idle (Milo's on the TV). `DT_Marks`. Used by 1.1b
  (`figure`, `citizen_bus`), 1.2 (`okoye`, `figure_day`, `figure_dusk`, and the bench staging:
  `suit_bench` the suit on the bench, `bench_seat` where Leah sits, `suit_counter` / `suit_mat` the
  suit screen on the counter and where it slides to), 1.4 (`june`, `milo`,
  `dana`, `peter`, `june_window`, `step_leah`, `step_peter`, `peter_waits`, `star_1`, `star_2`),
  P.1 (the parents, the figure, the closet beats' marks), P.2 (`okoye_young`, `young_leah`) and
  the title (`figure`). In Unreal: Target Points (or the actors' placed transforms) by row name.
- `paths: { <name>: { model?, points: [[x, y, z], ...], speed, start? } }`: a walker's route,
  walked end to end and back at `speed` m/s from `start` m along it. `DT_Paths`. 1.1b's three
  citizens. In Unreal: a Spline Component per path, the walker an AI following it.
- `beats: { <timeline>: [{ t, id, duration?, note? }] }`: a scripted timeline, seconds from its
  start; the scene acts out each beat id (`note` says what it does). `DT_Beats`. In Unreal: a
  Level Sequence event track (one key per beat, the event named by the beat id).
- `sounds: { <name>: { sound, pos, volume?, refDistance?, loop?, note? } }`: a scene's positioned
  sounds (beds and beat one-shots at a point: P.1's rain, siren, the CRT's and the father's hiss,
  the stairwell, the creaks and the scream; 1.1's street; 1.2's hum, street and door; 1.4's beds),
  played with `BaseScene.playSound(name, opts)` / `soundAt(name)`. `DT_SoundEmitters`. Where the
  level is the scene's mix in code (1.2's `OKOYE_MIX`, 1.4's `BED`), the row's note says so.

## Light calibration (DT_Lights IntensityUE)

The demo's lights are physical in three.js (r187): a white Lambert surface facing a point or spot
light at d metres gets illuminance E = I * d^-decay lux and shows luminance E / pi cd/m2, drawn
1:1 before the Phase 8 look (which adds `DIRECT_GAIN` 1.5 on the lights, exposure 1.7 and ACES in the
post pass: `IntensityUE` is still the pre-gain value, so match the final picture by eye with the
post-process exposure, not by scaling the rows).
UE5's point and spot lights fall off with the inverse square, windowed by Attenuation Radius with
the same (1 - (d/r)^4)^2 window as three's `distance`, so one candela value matches the demo
exactly at one distance d_ref (`lightIntensityUE` in tools/export-unreal/convert.mjs):

    IntensityUE (cd) = Intensity * d_ref ^ (2 - Decay)
    d_ref = AttenuationRadius / 2 (where the light does its work), or 2 m (LIGHT_REF_DISTANCE_M) without one

Nearer than d_ref the UE light is brighter than the demo's, farther dimmer (decay 1.6: +18 % at
d_ref / 1.5, -15 % at 1.5 d_ref); a decay-2 light maps exactly everywhere. Set the light's
Intensity Units to Candelas, Attenuation Radius to AttenuationRadiusCm, Use Inverse Squared
Falloff on. Directional: Intensity is illuminance in lux as it is. Hemisphere (and a scene's
ambient, DT_Scenes AmbientIntensity): the sky's illuminance in lux, a Sky Light with a uniform
cubemap of radiance E / pi (the ground colour as the lower hemisphere).
The other half of the match is exposure: a post-process volume with Manual exposure at
EV100 = -0.263 (UE_EXPOSURE_EV100 = log2(1 / 1.2): UE scales luminance by 1 / (1.2 * 2^EV100), so
1 cd/m2 is 1.0 in the scene colour, as in the demo), Apply Physical Camera Exposure off, Lumen off
(the demo has no bounce light: its fill is DT_BakeEmitters, baked into the lightmap or vertex
colour). `tests/exportUnreal.test.ts` checks every point and spot row gives the demo's
illuminance at its CalibrationDistanceCm.

## Lighting as data

Every scene's lights are data, read by one module (`src/rendering/lighting.ts`):
- `lights` (scenes.json per scene, sets.json per set; `LightDef`): real point / spot / directional /
  hemisphere lights at rest. `BaseScene.addLights(list, { variant, socket, only })` creates them
  (a socket light stands at its placed prop's socket plus `offset`), `lightDef(id)` reads one for a
  scene's own animation (flicker, dusk, a shot's rig through `applyLight`). What animates a light
  stays code, named by its `flicker`. `DT_Lights`.
- `bake` (scenes.json: a list; sets.json: per variant): the baked fill (`bakeEmitters`, the
  Lambert + wrap + `(1 - d / r)^pow` loop every scene shares; `setBake(set, variant)`). A scene's
  `prelight()` adds its own bounce term in code. `DT_BakeEmitters`.
- `glows` (scenes.json / sets.json; `GlowDef`): additive light decals, one material per entry, its
  quads in the world frame (`glowDef`, `glowQuads`). `DT_Glows`.
- `candles` (sets.json `flat`): candle stubs and their pools. `DT_Candles`.
The test room's emitters and lights are scenes.json `test_room` `lights` / `bake` (no longer
`EMITTERS` in code). Identity was checked on the move: per scene, the light list (type, colour,
range, decay, cone, position, target), the glow quads' geometry and colours and the baked
vertex attributes matched the build before it; the only differences were time-dependent (a
flicker's intensity, a swinging bulb, a halo turned to the camera).

### P.1: the hold-still timeline

From the hand-over (Leah in the closet with the TV, move locked as `p1:closet`, look soft-clamped
to the crack) P.1 runs scenes.json p1 `beats.hold_still` on game time; `p1.ts` `holdBeat()` acts
each one out: `door_crack` 0.9 s (the closet door eases to its crack over 2.4 s, a soft creak),
`floorboard` 3.6 s (a creak down the hall, captioned), `screen_bends` 5.8 s (the father's screen
warps: a warp loop rises over 2.5 s), `figure_crosses` 8.2 s (the figure walks `figure_from` ->
`figure_to` over 7 s), `father_turns` 14.0 s (over 2.2 s), `flicker` 16.6 s (every TV flickers for
1.5 s, the warp rising toward the next beat; calm with REDUCE FLASHING), `silence` 17.8 s (every
screen black and every hiss cut, the room down to air; her own set black for 1.9 s; the father and
the figure gone), `groan` 19.2 s (one floorboard where he stood), `scream` 20.8 s (through the
walls, occluded), `black` 27.3 s (hard cut to black, her TV's hiss alone), `to_p2` 28.9 s (the hiss
handed over, the next scene with no fade). What leads up to it is the opening (the father at the
barricade, the mother kneeling to hand Leah the set, then stepping aside: P.1 beats 1-2, driven by
dialogue and the player, not a clock) and the cutscene `p1_closet`, whose emits cue the closet
(`p1.closet_setup`, `p1.closet_close`, `p1.hold_still`: `DT_CutsceneEvents`). Their few motion
timings stay constants in `p1.ts` (`ASIDE_AT`/`ASIDE_DUR`, `KNEEL_IN`, `RISE`, `CLOSET_SHUT`,
`MOTHER_LEAVE_AT`/`MOTHER_LEAVE`): each is the length of one move inside a take (keys in that
move's Sequence in Unreal), not a beat of its own.
In Unreal: one Level Sequence with an event track keyed from `DT_Beats` (Timeline `hold_still`),
the level script binding each event to its action.

### 1.4: the objective chain

1.4 has four objectives, one per real goal (script.md 1.4: talk to the family, a quick game with
June, help Dana): `1_4_say_hi_kids` (the opening cutscene), `1_4_play_june`, `1_4_help_dana`,
`1_4_find_peter`. The steps inside a goal never change the objective (no chime churn): they are
carried by the people, the interactables' prompts and the sounds, plus a one-time HUD hint where a
rule is not obvious (ui.json `hints`: `june_count` with the first count, `june_seek` with the first
star, `dana_table` with the table; Unreal: a UI subsystem's one-shot hint widget keyed by id).
A non-call sequence's `onEnd` actions (dialogue.json; `DT_DialogueSequences.SequenceOnEnd`) run
when the sequence ends, played through or cut short in play or by a cutscene (never when stopped
from the pause card): `1_4_june_star` and `1_4_milo_straps` (Milo's line, Dana's retort from the
kitchen and Peter's answer: one exchange, in script order) emit `1_4.hello`; the latter also sets
`1_4_dana_hi` and `1_4_peter_hi`. With both kids greeted the hello starts June's game (flag
`1_4_game` = 1, objective `1_4_play_june`, the first count and June's giggle). Two steps stay in
level script because they count or read state, not an event: a found star (`1_4.star_found`:
`1_4_game` + 1; the 5th ends the game: objective `1_4_help_dana`, Dana looks round at the plate
stack) and carrying (`1_4.carry`: plates in hand -> Dana's gesture; plates set and nothing else
carried -> Dana looks round at the fridge; the squash set -> the held beat, then `1_4_find_peter`).
In Unreal: the same actions on the dialogue subsystem's sequence-end event, and the two counters
in the level blueprint.

### 1.1: Stay Bright (the TV that won't turn off)

`src/scenes/stayBright.ts`, set `apartment` (day), scenes.json `1_1`. The scene enters black and
the timer trigger plays `1_1_wake` (eyes opening on the couch, the blanket, sitting up, the glide
into her eyes). The broadcast (`1_1_broadcast`, a progression sequence: no prompt is usable until
it ends) plays through the set's speaker (`delivery: broadcast`), its voice rising out of sleep
over ~6 s (`WAKE_VOICE` legs); the CRT cycles its cards on the line events (ident, the count, the
anchor, Unity Night). At its end the programme jolts round again. The objectives are the morning's
routine only, never the TV (FEEL r7: the TV is a diegetic beat): the suit (`1_1_suit`: flags `1_1_suit_taken`,
`suit_on`), the locks (`1_1.lock`: three locks a round, two rounds with `1_1_check_again` between,
then `1_1_locks_done`), the door. The TV (`1_1.tv`) cannot be turned off: during the broadcast a
press clicks (`sfx.apt.tv.power`) and shows POWER LOCKED for `lockedOsdSeconds` (1.8 s) over the
anchor, who talks on (flag `1_1_tv_osd` holds the prompt meanwhile); after it, POWER LOCKED, then MUTE
for 5 s (7 s the first time); the first mute drops the whole room out (every bed and the room
tone, 0.18 s), and after a 0.7 s beat of silence the dead set says "Good morning, Leah." over the
anchor's card (`1_1_muted`: a quiet scare, not one of the four jump scares); the room creeps back
over 2.4 s. A player who never tries the set meets it at the door: with the suit and locks done,
standing in `1_1_door_near`, the set mutes itself behind her and speaks; the door's prompt waits
for flag `1_1_tv_spoke`. The door (`1_1.leave`) plays `1_1_leave` (the locks, her fingers on the
photo frame, the door opening into black; first-person arms takes as Sequencer animation tracks),
then the next scene. The beds and the set's sounds are scenes.json `sounds` (`DT_SoundEmitters`:
`city`, `fridge`, `tv_hum`, `tv_bed`, `tv_power`, `tv_blip`). Light: a grey overcast morning
(ART r7: it read as night): four lights (the daylight through the blind, its bars on the floor and seat; the TV's cold flicker, an accent; the hood light over the hob; the window), ambient #7a7e80 at 0.34, the window's bake the key, each wall papered differently from `T_ApartmentWalls_D` (`M_ApartmentWalls`). In Unreal: Level Sequences `1_1_wake` / `1_1_photo` / `1_1_leave`; BP_AptTV
(the card cycle on the dialogue line events, the mute, the scare's room-tone Sound Class Mix to
0.15 and back); the lock rounds and the objective choice in the level Blueprint, flags as
GameplayTags.

### 1.1b: the walkers and the still figure

The walk ends at Okoye's storefront: a lit display window 0.85 m deep in front of a painted shop interior (`T_CityShop_D`, `M_CityShop`), a real door (glass panel, letterbox, bell, the OPEN card); using the door plays Level Sequence `1_1b_enter` (a wide of the storefront, a cut on a tone to Leah at the glass, the latch, the fade) and then 1.2. The still figure stands on the north kerb by the lamp (`DT_Marks` `1_1b__figure`), so every route to the door passes it within 4.5-8.5 m; its screens run brighter and colder than any citizen's and it turns to face Leah only while she is not looking.

`src/scenes/walkToWork.ts` on the `main_street` set. Citizens: `DT_Paths` `1_1b__citizen_a/b/c`
(a polyline walked end to end and back, standing a while at each end; `SpeedCms`, `StartCm`) and
`DT_Marks` `1_1b__citizen_bus` / `citizen_stoop` / `citizen_laundry` (standing on their idles: the bus
stop, and on Leah's own block a neighbour on the stoop across the road and one at the laundry; every
mark named `citizen_*` is a stander; the block's neighbours are drawn only within `blockStanderFar`, 24 m, `DT_SceneTuning`). Her stoop's sides are closed by its railings (`SM_Tenement_A`:
handrail, mid rail, balusters, a `UCX_` box per side). The street door's shut is `DT_SoundEmitters`
`1_1b__door_shut`. A walker plays
`A_Citizen_Walk` (an in-place cycle authored for 0.86 m/s: play rate = speed / 0.86) while it
moves and `A_Citizen_Idle` while it stands, cross-faded; each carries a soft static loop (~8 dB
under a threat at 1 m, no threat curve) and a soft moving collider. Avoidance, so nobody can be
trapped: it reads Leah from 4.5 m ahead and eases aside to pass at 1.4 m between centres, never off
the footway; if she stands in its way it stops facing her, after its patience steps aside (away
from her, if that lane is clear) or turns back, never sidles to within 1.1 m of her, and drifts back
onto its line once past. In Unreal: AI on a spline (`DT_Paths` Points) with an avoidance task (stop,
side-step, turn back) and those distances as Blackboard / task properties. The figure (`DT_Marks`
`1_1b__figure`): hidden until Leah reaches the corner (trigger `1_1b_main_corner` emits `1_1b.figure_arm`), then simply
there across Main Street, facing her corner, the first frame she is not looking at its mark; it is
never seen to move (no idle, no head turn while she looks): each frame she is not looking, the
whole body is yawed to face her (actor yaw toward the player, about its mark), so every time she
looks back it is facing her. The first sight of it stops the birds for good. It carries a
`UThreatPresenceComponent`; once she has crossed Main Street (`1_1b_crossed`) and is not looking,
it is gone. "Not looking" is the same view-cone test the memory spots use (a dot product against
the camera forward plus a line trace). Culling: rows are bucketed into 6 m cells (`DT_SetPlacements`
Cell) and drawn only within the fog (40 m; people 2.5 m sooner) and in the eye's street or seen
through the junction's mouth: HLOD cells and precomputed visibility in Unreal.

### 1.3: Curfew Walk (the route, the still figure, Jump 1)

`src/scenes/curfewWalk.ts`, set `curfew_route` (sets.json, generated by `art/sets/curfew_route.py`: plain Python, run it after editing the layout; `tests/curfewRoute.test.ts` fails when its output and the committed set differ), scenes.json `1_3`. The long way round one city block from Okoye's step to Leah's stoop (Main Street, Harlow, Cutler, her street); the three chase landmarks are named rows (`scaffold_*`, `bus_burned`, `lot_fence_*`) and the route's marks `route_*` and path `route` are the ones 2.7's chase reuses (`DT_Marks`, `DT_Paths`). Beats: the curfew sirens at the Harlow corner (trigger `1_3_sirens`, or a timer at 50 s), her suit switching itself on `suitAfterSirens` later (SuitOverlay `auto`), Peter's call `callAfterSuit` after that (`1_3_call`, its alley line waiting for flag `1_3_saw_figure`); the still figure in the alley (shown only while unseen, never moving, `UThreatPresenceComponent`), then on the next street, nearer; the curfew windows going dark at seeded times; dusk easing to night along the route (`DT_SceneTuning` `nightDim`, `skyNight`).
- Checkpoint `1_3_cutler` (spawn `cutler`): on a restore the sirens are already up, her suit is already on (instant, silent), `1_3_saw_figure` comes from the save, and if the save cut Peter's call short (flag `1_3_call_done` not set; its `onEnd` sets it) he rings again `callResumeAfter` s in and the call resumes at the line she was hearing (flag `1_3_call_line`, the index of the line that had started; `DialogueSystem.play(id, { fromLine })`). In Unreal: the same flags in the SaveGame and a "start at row" on the dialogue subsystem.
- Culling: zones and portals (`DT_CullZones` / `DT_CullPortals`; main, harlow + its alley, cutler + the lot, her street; mouths at z -40.5 and z 18) and the fog's far end; at load the faces no `stand` box (where the eye can actually be, from a crouch to the top of her stoop, and the door mirror's virtual eye) can see are stripped (`stripUnseen`, `DT_CullZones` Stand rows), after the faces pressed into a neighbour's mass (`stripHidden`).
- The follower (`curfew/Follower.ts`, rules in `curfew/followerLogic.ts`; `DT_SceneTuning` `1_3__follow*`): a list of her own footsteps (a ring buffer of points) is his path, so he is always somewhere she could walk. A closing clock runs while she does not look and gives his distance along it; he is only ever placed, never animated walking: a new place is taken only when neither it nor he is in the view frustum with a clear trace. Five additive poses by distance. Watched past the limit: the picture's exposure stutters to 0, he is placed `followDarkStep` nearer, it comes back (a plain fade under REDUCE FLASHING). In Unreal: a spline or point array on the player, a Character with collision (0.26 m half width), `WasRecentlyRendered` is not enough (use the frustum and trace test), Post Process exposure for the dark; hide him from the door's reflection capture.
- The street's haunts (`curfew/streetHaunts.ts`; `DT_Haunts` / `DT_HauntPools` `1_3_street`, three of six a playthrough): the tower's windows (atlas glows `haunt_windows_*`: his back, his face, his head over; one stage each time she looks away), the set on the footway showing her own back (a SceneCapture2D 256x192 at 10 Hz, only while the set is in view; he stands behind her in it), the parked car's lights, the city's hush, one lit window keeping pace with her, riders on the burned bus.
- Jump 1, her door (interactable `1_3_door` on mark `door_glass`): the key, her eyes come up to the glass, the suit drops to silence, and the figure is in the glass right behind her (`DT_Scares` `1_3_door_reflection`, reflection kind, no sting: the bait); she whips round: nothing ("[Nothing there]"), a step out, the empty street held for `emptyHold` s; she turns back to the door and he is standing at it (`1_3_door_turn`, grab kind, the sting in the turn), black, silence, 1.4. The glass is a cheap planar reflection (`curfew/doorGlass.ts`: the street drawn again from the eye mirrored in the glass's plane, an oblique near plane on the glass, into a 320x240 target the glass shows, darkened and tinted); it draws only within 7 m of the glass, in front of it and while the glass is in the eye's frustum, and only the cells within 14 m of the virtual eye, counted in the frame's budget. The figure is masked onto the glass with the stencil (the scare library), its rectangle from `DT_ScareTargets` `1_3__1_3_door_glass`. In Unreal: a Planar Reflection actor (or a SceneCapture2D with a 320x240 target, show flags trimmed, a 16 m max view distance) enabled only while the glass is on screen; Leah's body "Visible in Scene Capture Only"; the figure through Custom Stencil.

### 1.5 / 1.6: the speakerphone calls, the line drop, the freeze

`src/scenes/twoAmCall.ts` (1.5) and `lastCall.ts` (1.6), both `apartmentNight/NightApartment.ts` on ApartmentSet `night`: the phone on the table rings (`tablePhone.ts`), the call is on speaker (`DT_DialogueSequences` Speaker true: the voice, the open line and the hang-up from the phone's position in the room, `SPEAKER_VOLUME`, a room send; in Unreal an Audio Component on the phone actor routed through the phone Submix effect), and the routine (kettle, locks, tea, window; `routine.ts`) names the objective's next step. The set that will not turn off cycles its night cards (`DT_SceneTuning` `tvCard*`). 1.5: the suited figure in the sodium pool below (mark `figure`, shown only while the street is out of view), gone at the call's end on the first dark step of the street lamp's flicker (`DT_Scares` `1_5_lamp`; no jump). 1.6: the call's line events drive the scene: his suit's static on the line, the bend, the window, the freeze (`freezeRamp.ts`: the walk eased to 0 over `freezeMove` s, the look slowed to `freezeLookFloor` over `freezeLook` s, both smoothstep, never a snap, then input locked as `1_6:freeze`; vignette and desaturation narrowing with it), the attack (one designed take), the line drop (`HangUp` false: `dropLine` cuts the open line's hiss, no clack) with every static source dying with him (`DT_Scares` `1_6_drop`, staticCutout), "Peta?" ... "Peter?", CALL ENDED. In Unreal: a timeline on the player controller scaling AddMovementInput / AddYawInput by the two curves, then DisableInput; the narrowing a post-process blend.

### 1.7: The Long Night (the peephole, the time cuts, Jump 2)

`src/scenes/longNight.ts`, ApartmentSet `night` plus the landing (sets.json `apartment_landing`). Redials ring out (`phoneDialer.ts`; Peter, once Dana); the escalation is `DT_Beats` `1_7__escalation__*` on a clock that runs only while no call or line is up: the landing bulb's flicker (`DT_Scares` `1_7_landing_flicker`, its arc at `DT_ScareTargets` `1_7__1_7_landing_bulb`), the neighbours' suit screens glowing through the walls (`screenBleed.ts`, glows `bleed_*`), the hush (`1_7_hush`, staticCutout), three knocks, "Peter?". The peephole (`peephole.ts`): the landing drawn from the lens with a 150 deg camera into a 384 px target, laid on a disc whose UVs bend it into an equidistant fisheye in front of a viewer camera parked off the set; the eye can look round within 32 x 18 deg; a blink and the thing at the end of the landing is gone. Its lens pass counts in the frame's budget. Unreal: a SceneCapture2D at the lens (FOV 150, a 384 render target) shown on a disc in front of a peephole camera, the fisheye in the disc's material (UV remap), the lids a widget animation. Time cuts (`timeCutBeds`, `timeCutBedsFade`, `timeCutFade`, `timeCutBlack`): black, the decoder's LED clock rolling on, the beds held low; in Unreal Sequencer fades driving the clock's TimeOfNight parameter. Her suit on its hook switches itself on (warning crackle, burst) and dies `suitDieAfter` s after she pulls the plug. Dawn eases in (1.8's environment, the window's `dawn` light), and at the sill, looking at `DT_ScareTargets` `1_7__1_7_window` Location for `slamLookHold` s, Jump 2: `1_7_window_slam` (windowSlam: the figure posed at `apt_slam_figure` outside the pane `emit_glass`, the shudder, the slam at the look point, the sting; her head snaps back `slamRecoil` deg), black, 1.8.

The watch, between the peephole and the time cut (`apartmentNight/watchLogic.ts` holds the rules, engine-free; `nightWatch.ts` stages them): BP_NightWatch runs the steps of `WATCH_STEPS` (phases teach, fix, lull, lure, find, handle, dark, break, relief, kettle) on `DT_SceneTuning` `watch*`. A lock undoes itself only out of the camera's view (its sound at the door, `DT_SoundEmitters` `watch_*`) and sets the flag its `DT_Interactables` row (`1_7_w_*`) waits on; left alone, the next goes, then the door leaf (BP_FlatDoor: thumb turns, chain, a hinge with collision) stands ajar, wide, then closes and locks itself. The haunts are `DT_Haunts` rows of pool `1_7_night`, four drawn a playthrough, each an actor hidden at its mark, shown only while its place is off camera and marked noticed on a look; the TV one is a Scene Capture at mark `apt_tv_cam` on the set's screen. Knocking on the door is answered with one more. The handle: Interact held at the door (`1_7_w_hold`) for `watchHoldFor` s in all while it is shoved, then the locks go home. The dark: the post-process exposure to `watchDarkLevel`, steps toward her, a spot light on her phone, the fuse box's trigger `1_7_w_fuse` (`SM_Apt_FuseBox`); it is only there in the dark (`fuseLogic.ts`, engine-free): the light holds `watchFuseLit` s and goes, and the eater (BP_Eater, its suit hidden) stands at mark `apt_eater_1`, her movement held and her look free, one mark nearer for every `watchFuseStep` s it is off her view; the box (`1_7_w_lift`) held for `watchFuseJam` s, a Two Bone IK bringing its hand past her onto it, empties the room for `watchFuseRelief` s; then `watchFuseBlack` s of black, `watchFuseSearch` s of her light on nobody, a click behind her, and it stands `watchFuseFrom` behind her as her control rotation is thrown round (`watchFuseTurn`), its mouth `watchFuseNear` from the camera after `watchFuseCharge` s and `watchFuseIn` after `watchFuseFace` more (`DT_Scares` `1_7_fuse`), `watchFuseOut` s of black, wet tracks (decals) up to her feet, then black, then the lights.

### 1.8: Morning

`src/scenes/morningAfter.ts`, ApartmentSet `dawn`: seated on the floor against the couch (move locked, the look limited to `lookYawRange`), Dana's call in her hand (`1_8_dana_call`, answered on her own after `rings`), then her look eased to the photo by the door and a hard cut to black; the demo moves on to 2.1. In Unreal: a first-person Level Sequence (the look a camera track blended from the player's view) and BP_LeahPhone.

### 2.1: The Visit (the first choices)

`src/scenes/theVisit.ts`: Peter's home by day (sets.json `peter_home` with the `visit` variant's row, the Rep's chair `rep_chair`; both outside doors shut), lit only by the living-room window (`DT_SceneTuning` `windowLight`, `bakeWindow`; the shades, lamp and set dark). Dana on the sofa (`A_Dana_SitCouch`, apron hidden), the Halcyon Rep on the chair (`SK_HalcyonRep`, `A_HalcyonRep_SitStep`; his screen an even white, `DT_Cast` screen gain/tint, no static). `2_1_open` (Level Sequence: the room, over his shoulder onto Dana, his single, the glide into her eyes), then first person with her movement locked: the offer (`2_1_040_rep`) is a choice point (`DT_DialogueChoices`: Stay quiet, the default on its 12 s timeout, goes to 090; Push back plays 050 and 080; Push back hard plays 050-080, the lines 060/070 carrying the condition `2_1_pushed_hard`, and sets that flag for 2.4). Heads look at whoever speaks (an Anim BP look-at on `head`, `headTurnRate`, `headMaxDeg`); on 090 the Rep's look drops `eyeDrop` to her chest screen (her suit on and dim: DT_Scenes SuitStrength). The hall clock ticks every `clockPeriod`.

### 2.4: The Fake Call

`src/scenes/fakeCall.ts`: ApartmentSet `night`, the suit on its charger by the door (standby static, LED). `2_4_open` (the card "Two weeks later.", the street, Leah standing), then PETA rings in her hand (BP_LeahPhone): left alone it rings out after `rings` (MISSED) and rings again after `ringAgainAfter`, answered by her after `ringsAgain`. The call (`2_4_call`) has two choice points: ask where he is / say nothing (goes to 040), then test him / say nothing (goes to 110): on 060 when 2.1's hard push did not happen, on 070 ("You've been asking a lot of questions.", condition `2_1_pushed_hard`) when it did. After the click her look (a first-person camera track with a tremor of `shake` deg) goes to the parents' photo (`photoTurn`, push to `photoFov`) and the suit (`suitTurn`); then the interactable `2_4_switch` on the charger ("Turn it off at the wall") kills the LED, the screen (`deadAfter`) and its hiss; `endHold`, cut to black, on.

### 2.7: The Chase (the run, Jump 3 / the fourth sting, the ending)

`src/scenes/theChase.ts`: `curfew_route` by night in rain minus the rows the chase replaces, plus `chase_route` (the cordon, the torn lot fence, the lot wall knocked down to 0.85 m, the scaffold collapsed across Harlow, Okoye's open front and floodlights). `DT_Chase` `2_7` (path `2_7__chase`, the burst, `ScriptedAtCm`), `DT_Traversal` `2_7__fence_torn` (squeeze) and `2_7__lot_wall` (vault, Interact `2_7_vault`); the crawl is plain collision (the fallen platform over a 1.25 m gap: only a crouched capsule passes; in Unreal the crouched capsule half height under it). Checkpoints `2_7_lot`, `2_7_harlow` (`DT_Actions`); a catch restores the last. Suited figures at dark windows (marks `window_suit_*`) breathe with the eater's distance (ScreenBreath). Past `ScriptedAtCm` the level takes the eater: the floods ramp up (`floodRise`), Okoye shouts from his door (`A_Okoye_Shout`, `opt_rig` visible), the music's peak layer to full, the eater driven up behind her (`closeGap`); between `yankMin` and `yankMax` s, on her reaching the catch (`yankAt`, mark `chase_catch`), `DT_Scares` `2_7_yank` (grab: the sting, `sfx.2_7.yank`, the static jolt), the chase music cut (rain and the eater's hum stay), `A_LeahArms_Yanked` and the camera dropped to the ground over `dropSeconds` onto the first frame of `2_7_ending` (Level Sequence, input locked): the loom (`A_SoulEater_Loom`, mark `ending_eater`), the lift at 1.3 s (`A_SoulEater_Lift`: it takes her under the arms and raises her until her face is about 30 cm from its own; her eye eased to mark-relative `lifted` in the Sequence), the peel in her face at 3.6 s (`A_SoulEater_LiftPeel`, the teeth rings' bones spun `teethSpin` deg/s, the maw's pale light `mawLight` on a point light moved to `teeth_ring_1`), the tear and the whine, the drain at 4.3 s (a post blend to grey, chroma bleed and vignette; wisps from her mouth; `sfx.2_7.drain`, `sfx.2_7.heart`), then at 6.0 s a hard cut to the side close-up, both faces in profile (`SK_Leah` at mark `ending_leah_lifted` in `A_Leah_Lifted`, the `rolled` face, jaw open, a thread of light to the maw) on `sfx.2_7.hit` and `sfx.2_7.scream` (the loudest moment of the demo, played like a sting round the gameplay ceiling; a static jolt `hitJolt`, a third under REDUCE FLASHING), held 2.8 s, then a hard cut to black, every Sound Class to 0, and the end level with no fades: `black` 0.6 s of silence, then the metal drop `music.end.metal` at full level with the thanks card on its first beat (`END_TIMING`).

Budget (the web build's graph under 100k triangles): the closed side streets are jersey-barrier lines (`chase_checkpoint_main_*`, `_street_*`, `_east_*` rows in `DT_SetPlacements` for `chase_route`) instead of 1.3's checkpoint barriers and street works, and their loose clutter is not placed; faces nobody can see from the chase's stand areas or farther than the fog (26 m) from them are stripped at load (`stripUnseen`, `stripBeyond`). In Unreal the same areas are the level's playable bounds: use HLOD / distance culling to the fog instead of stripping.

## End card

The `end` scene (`src/scenes/endCard.ts`) is the demo's last screen and is never saved. About a second
(1.15 s, scenes.json end `tuning.black`) of black and true silence (every Sound Class and the
reverb return pulled to 0 over 0.12 s as it starts, room tone 0) with the body frozen (no steps, breath or landing), then `game.endScreen()`:
`SaveSystem.complete()` clears the save (the title then offers NEW GAME, never CONTINUE back into
the last scene), the pause controller goes to menu, and the end screen (`MenuSystem.showEnd`) fades
up (MenuSystem `END_TIMING`: the thanks on the drop's first beat, the logo at 2.4 s, the buttons at 4.8 s): the logo as the biggest element, "Thanks for playing the demo" (ui.json `hud.endThanks`) on one
line above it and smaller, the tease (`end.tease`) small under it inside title-safe, one button per links.json entry that has a url (opened in a new tab;
empty = hidden), PLAY AGAIN and MAIN MENU. Its music (`music.end.metal`, the metal drop: music bus, looping, 200 bpm, block RMS about -15..-19 dBFS at the output,
`tuning.musicVolume` 0.9, after `tuning.black` 0.6 s of silence; `music.endRock` is the earlier quiet cue, unused) starts with the headline at once (`musicAttack` 5 ms) and fades over 1.6 s when the player picks. In
Unreal: a small level (or the last Sequence's end) with WBP_EndScreen, input mode UI only, the save
slot deleted on BeginPlay, the music an Audio Component on `SC_Music` faded out on EndPlay.

## Load-failure card

Production builds never fall back to another scene. A scene whose chunk fails to fetch twice
(`SceneManager.loadModule` retries once after `RETRY_DELAY`) or that throws while it is built calls
`onLoadFailed`: play stops (state menu, mouse free, no pause card, dialogue and phone down, HUD
cleared), the screen is cut to black and the load-failure card comes up in NO SIGNAL's look
(ui.json `hud.loadFailOsd` "NO TAPE", `loadFail` "TAPE WON'T LOAD", `loadFailBody`, a RELOAD button
`loadFailReload`; click, Enter / Space, the pad's A / Start or the interact key reload the page).
When the fetch failed on a player-started entry, the save is first written for the scene it was
going to, so RELOAD then CONTINUE lands there. An unknown scene id goes back to the title instead.
(The dev server and `?debug` fall back to `startScene` with a warning.) In Unreal: a failed level
stream, a missing pak chunk or a failed async load shows the same widget (WBP_LoadFailed) with a
retry that reopens the level from the save; the copy comes from the same String Table.

## DT_Sounds: placeholders to recordings

`DT_Sounds` has one row per assets.json audio asset, named by the asset id every other table uses
(`DT_SoundEmitters.Sound`, `DT_Interactables.Sound`, cutscene `sound` / `music` events). To build
the audio in Unreal: create `SW_<Name>` (the wave) and `S_<Name>` (a Sound Cue or MetaSound) per
row from `Wave` / `Cue`; set the Sound Class from `SoundClass` (`SC_Music`, `SC_Voice`, `SC_SFX`);
looping from `Loop`; a Modulator node from `VaryPitch` / `VaryGainDb` (one-shots only); attach the
caption from `CaptionId` (a `DT_Captions` row). Until a recording exists, `npm run
audio:placeholders` renders the procedural stand-in (`PlaceholderKind` / `PlaceholderSynth` /
`PlaceholderParams`) to `art/audio/placeholders/<asset id>.wav`, 48 kHz, to import as a temporary
wave. A recording that replaces a placeholder is levelled to the row's `LufsM` / `LufsS` (K-weighted,
the placeholder's measured loudness) with a peak no higher than `PeakDb`, so every mix level in the
scenes keeps its meaning; voice lines keep their line id as the file name (`SW_<line id>`).
`SOUND_COLUMNS` (convert.mjs) maps every assets.json audio key to a column: a new key fails
`npm test` until it has one.

## Caption cooldown and once-per-scene

`DT_Captions` carries two repeat rules (subtitles.json `captions`), applied by `AudioSystem.caption`
every time a sound would show its caption: `OncePerScene` (shown the first time in a scene visit,
never again until the scene is re-entered) and `CooldownSeconds` (after showing, the same caption
is not shown again for that many seconds of GAME time: paused time does not count, so a pause never
uses a cooldown up; 0 = no cooldown; e.g. `sfx.1_4.giggle` "[June giggles]" every 20 s at most, though
the giggle itself plays every time). Both are cleared on scene entry. Independently the HUD never
stacks the same text twice: a caption already up is extended, on game time. In Unreal: the caption
subsystem keeps a per-caption last-shown game time (`UWorld::GetTimeSeconds`, which stops while
paused) and a set cleared on level load; the subtitle widget extends a duplicate instead of adding
a line.

## Okoye's shop interior (1.2)

`art/props/build_okoye_shop.py` (one 256 px atlas, `M_OkoyeShop`): the room-space level kit
`SM_ShopShell`, `SM_ShopWindow`, `SM_ShopFrontDoor` (`SOCKET_Bell`), `SM_ShopBackDoor` (pivot = the
shop floor's centre: place at the origin of the shop's frame) and the props (base-centre pivots).
Frame (three.js, metres): interior x -3..3, z -3.5..3.5, ceiling 2.9; the storefront is the +Z wall
(inner face z 3.5, outer 3.7) with the window x -2.7..0.9 (sill 0.75, head 2.35) and the street
door x 1.35..2.35 (2.15 high); the closed workshop door is in the back wall, x 1.6..2.5. The
placements are sets.json `okoye_shop` (`DT_SetPlacements` Set `okoye_shop`), Okoye's and the
passer-by's marks scenes.json 1_2 `marks`. The shell's faces overlap at every join (0.1 m past the
floor, ceiling and corners, reveals into the walls), with backing faces inside the front and back
walls, a closed backing box 5 cm behind floor, ceiling and side walls and a board behind the
workshop door: the web build's vertex snap can open sub-pixel seams, and they show the shell, not
the sky. Harmless in Unreal (no vertex snap); keep them or delete the backing faces.
The street through the window is `main_street` moved into the shop's frame (`MAIN_STREET_TO_SHOP`:
offset (-31, -0.15, +57.2), no turn), cut to what the window can see (`within` x -16..16,
z 3.8..26), without colliders, without Okoye's own storefront (the shop's shell is it) and one trash
can that would stand in the doorway's view. In Unreal: the shop is a sublevel behind Okoye's facade
in the Main Street level at that transform, so the window looks onto the real street; the dusk
(1_2_dusk) drives the window light, the street lamps' emissive MI and the sky by a curve.

## Title street (title_main)

The title card's key art: `title_main` (scenes.json `titleBackdrop`, framed by its `titleView`:
pos (39.5, 1.55, -46.4) looking at (25, 2.45, -49.9), fov 40) is `main_street` cut to what that
camera sees (`within` x 6..46, z -66..-38), no colliders, three lamps lit (the heads at x 27.6 and
16 on the north footway, 37 on the south), Okoye's lightbox on, and a suited figure on its mark
(scenes.json title_main `marks.figure`) in a lamp's pool. Never played (not in `order`): PRESS START
starts the demo's first scene. Fog 7..40 m, the same block and fog as 1.1b. In Unreal: a small title
level (or a streaming sublevel of Main Street with only those rows' cells loaded), a CineCamera at
`titleView` (`DT_Scenes.TitleView`), a Niagara rain sheet, the lightbox's emissive on a flicker
curve (steady with reduce flashing).

## Practical lights (fixtures, halos, pools)

Every practical light is a static mesh from `art/props/build_light_fixtures.py` (glb for the web,
`art/export/unreal/props/SM_*.fbx` for Unreal, atlas `art/textures/T_LightFixtures_D.png`, 128 px)
plus a real light and two runtime-only fakes (halo, pool) whose settings are listed below so they are
rebuilt as a light, a camera-facing material and a decal. The test room's lights are scenes.json
`test_room` `lights` (`DT_Lights`; `testRoom.ts` `buildLights` places them and animates them,
`buildGlows` its halos and pools); the same fixtures are what Phase 3 scenes place.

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
round the candles, the TV and the window is prelit into vertex colour (scenes.json `test_room` `bake`,
`DT_BakeEmitters`): bake it to vertex colour or a lightmap in Unreal.
