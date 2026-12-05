# art/: source art for characters

Every character model is built in Blender **from a script**: the script is the source of
truth, the `.blend` it saves is a convenience copy for inspection or hand edits (if you
edit a `.blend` by hand, the script no longer reproduces it: port the change back).

| Asset | Script | Web build | Unreal | Texture |
| --- | --- | --- | --- | --- |
| `SK_SuitedFigure` (`model.figure`) | `build_suited_figure.py` | `public/assets/models/suited_figure.glb` | `export/unreal/SK_SuitedFigure.fbx` | `textures/T_SuitedFigure_D.png` |
| `SK_Leah` (`model.leah`) | `build_leah.py` | `public/assets/models/leah.glb` | `export/unreal/SK_Leah.fbx` | `textures/T_Leah_D.png` |

## Rebuilding

Blender 4.2+ (built with 5.3; the `bpy` Python module or `blender --background`):

```
<blender python> art/build_suited_figure.py            # or: blender -b -P art/build_suited_figure.py --
<blender python> art/build_leah.py
<blender python> art/build_leah.py -- no-previews      # skip the turnaround renders
<blender python> art/render_previews.py -- blend=art/source/SK_Leah.blend out=/tmp/leah z=1.2 dist=2 res=480x480 views=0,40,90,180
```

Each build writes the GLB, the FBX, the texture, `source/SK_<Name>.blend` and
`previews/SK_<Name>_{front,threequarter,side,back}.png` (320x240, flat studio light: for
the shape, not the look; judge the look in-game through the PS1 pipeline). It prints
the triangle count. Then `npm run build` and look at the model in the test room
(`npm run dev`, `?debug=1`).

`lib/charkit.py` is the shared toolkit: lofts of cross-section rings (`Builder.loft`),
straps swept along paths (`ribbon`), boxes, mirroring with `_l`/`_r` weight swap,
skeleton helpers, the A-pose rebind, idle keying, AO baking and the numpy texture
painter, plus both exporters.

### Static props

`props/build_basement_props.py` (toolkit: `props/propkit.py`) builds the test room's
basement props in one run (~2 s): `SM_Mattress`, `SM_Holdall`, `SM_Papers`,
`SM_KitchenChair`, `SM_KitchenChair_Cardigan`, `SM_CeilingJoists`, `SM_CeilingServices`
(conduit, junction box, soil pipe). It writes `public/assets/models/props/SM_*.glb`,
`export/unreal/props/SM_*.fbx`, `source/SM_BasementProps.blend`, the shared 256 px atlas
`textures/T_BasementProps_D.png` and the 128 px decal sheet `textures/T_Stains_D.png`
(also copied to `public/assets/textures/`, `tex.stains`). Metres, Z-up, pivot at base
centre (the two ceiling kits are in room space, pivot at the room origin), `UCX_<name>_NN`
collision boxes, Cycles AO baked to the `Col` vertex colour.

```
<blender python> art/props/build_basement_props.py
```

`props/build_light_fixtures.py` (same toolkit, ~1 s) builds the practical lights every scene
hangs its light on: `SM_PendantBulb`, `SM_FluorescentBatten`, `SM_FluorescentBatten_Dead`,
`SM_EmergencyLamp`, `SM_CandleStub` on the 128 px atlas `textures/T_LightFixtures_D.png`
(`M_LightFixtures`, and `M_LightFixtures_Emit` for the glowing parts). Mesh names the game relies
on: `emit_<part>` (the bulb glass, diffuser, lens: drawn as an unlit, unsnapped emissive by the
runtime, its own material slot in Unreal) and `SOCKET_Light` / `SOCKET_Flame` empties (where the
light, halo or flame goes; Unreal static mesh sockets). Pivots at the mounting point (ceiling top
centre, wall backplate centre, candle base). Light, halo and pool settings for Unreal:
docs/UNREAL_HANDOFF.md "Practical lights".

```
<blender python> art/props/build_light_fixtures.py
```

`ui/build_logo.py` (plain Python + numpy) draws the title logotype `textures/T_Logo_DistortedLight.png`
(240 x 64 at the game's pixel; copied to `public/assets/ui/`, assets.json `ui.logo`): hand-set
letterforms as polygons on the pixel grid, static in the counters, a tracking tear through T/O and
LIGHT on a maker's plate. `python3 art/ui/build_logo.py`.

## Conventions

- **Units/axes:** metres, Z up, the character faces **-Y**, its left side (`*_l`) is +X,
  pivot between the feet at the origin. The glTF exporter converts to three.js Y-up
  (faces +Z); the FBX exporter keeps the geometry in metres and declares `UnitScaleFactor` 100
  in the file (Unreal converts to cm on import: Leah 1.688 file units -> 168.8 cm), axes Z-up /
  -Y forward, so Unreal imports the character facing +Y like the Mannequin (see
  docs/UNREAL_HANDOFF.md). `charkit.assert_fbx_unreal` checks every written FBX.
- **Naming:** `SK_<Name>` skeletal mesh, `T_<Name>_D` colour texture, `M_<Name>`
  material, `A_<Name>_Idle` idle animation. Mesh names the game relies on:
  `screen_front`, `screen_back` (the suited figure's screens: the runtime puts the
  animated static on them, see `prepareLoadedModel` in `src/assets/placeholderModels.ts`).
- **Budget:** PS1-era, about 1,500-3,000 triangles per character (figure ~2,530 incl.
  screens, Leah ~1,970); one 256 px atlas and one material per character (the figure
  adds two screen materials). Silhouettes faceted on purpose: 16 sides round the coat,
  12 round the head, 8 on limbs.
- **Atlas UVs:** `Builder.uv` in `lib/charkit.py` insets every atlas region by half a texel,
  so nearest-neighbour sampling never wraps into the neighbouring region (a seam on the edge
  once drew a line of scarf orange down Leah's back). Every character atlas follows this.
- **Textures:** power-of-two PNG, 256 px, painted procedurally in the script (wool
  noise, fold streaks, seams, stains, grime), posterized, sampled nearest. Baked
  **ambient occlusion lives in vertex colour** (`Col` -> glTF `COLOR_0`, FBX vertex
  colour; multiply it in the Unreal material).
- **Prelit screen light (figure only):** the custom vertex attribute `_ps1baked`
  (exported to glTF via `export_attributes`) holds the chest screen's cold under-glow
  and the rim light, baked in the authored pose. The web build adds it to the
  Gouraud light, scaled by `setFigureGlow`. Unreal ignores it (use a real light or a
  material emissive bounce there).
- **Skeleton:** UE Mannequin bone names (UE4-style spine count): `root, pelvis,
  spine_01..03, neck_01, head, clavicle_l/r, upperarm_l/r, lowerarm_l/r, hand_l/r,
  thigh_l/r, calf_l/r, foot_l/r, ball_l/r`. No finger bones: the figure's gloves model four curled fingers and a thumb skinned to `hand_*`; Leah's hands are mittens. The
  armature object is named `Armature` so Unreal drops it and `root` is the root bone.
  The meshes are authored in the pose they stand in, then **rebound to an A-pose rest**
  (arms raised ~30-34 degrees, like the Mannequin); the idle brings the arms back down.
- **Idle:** `A_SuitedFigure_Idle` (12 s loop: a 6 s breath of a fraction of a degree,
  the head held cocked, one slow extra tilt from the neck; the `head` bone is not keyed:
  the game turns it) and `A_Leah_Idle` (8 s loop: a 4 s breath through chest and
  shoulders, weight drifting foot to foot over 8 s with the feet planted, the head bowed
  and settling). 30 fps keys.

## Web build

`assets.json` lists the GLB as `src` and keeps the `placeholder`, so a missing file still
gives the code-built stand-in. On load (`AssetManager.loadModel`): `convertObjectToPS1`
(PS1 Lambert materials, nearest textures, vertex colours kept), `prepareLoadedModel`
(screens and prelit light), then `poseAtIdle` (clones stand in the idle's first frame,
so colliders measured by `BaseScene.addModel` match what is seen). A scene loops the
idle with `this.playIdle(obj)` (`IdleAnimator`, an AnimationMixer updated on game time
after the scene's `update`, only while the model is visible).

Export settings (in `charkit.export_glb`): GLB, Y up, selected objects, texture
embedded, active colour attribute, custom `_` attributes, skins, actions as clips,
sampled animation, no Draco.

## Unreal Engine 5 import

Export settings (in `charkit.export_fbx_unreal`): FBX 7.4, apply unit scale + *FBX All*
scaling (with Blender's metric scene at unit scale 1 this leaves the vertices in metres and writes
`UnitScaleFactor` 100: the file says "1 unit = 1 m", Unreal scales by 100 on import; after export
`charkit.assert_fbx_unreal` reads the file back and fails the build unless it holds UnitScaleFactor
100, axes Z up / -Y forward, armature scale 1 and a 1-2.5 unit tall figure), forward -Y / up Z, no leaf bones, deform bones only, primary bone axis Y /
secondary X, smoothing by face, colours sRGB, baked animation of the one action,
nothing embedded (textures are imported separately from `art/textures/`).

1. Import `art/export/unreal/SK_<Name>.fbx`: Skeletal Mesh on, Import Animations on,
   *Import Uniform Scale* 1.0, *Convert Scene* on, *Force Front XAxis* off,
   *Use T0 As Reference Pose* off, *Import Morph Targets* off, Normals: *Import
   Normals*, *Vertex Color Import Option*: *Replace* (the baked AO), Material Import:
   *Do Not Create Material* (or create and replace).
   The three meshes of the figure combine into one skeletal mesh with three material
   slots (`M_SuitedFigure`, `M_Screen_Front`, `M_Screen_Back`).
2. Import `art/textures/T_<Name>_D.png` with Filter *Nearest*, Mip Gen *NoMipmaps*,
   Compression *UserInterface2D* (or *VectorDisplacementmap* for no compression),
   sRGB on. Material: Base Color = texture x Vertex Color, roughness ~0.9, unlit/lit
   per the PS1 post-process. The screen slots get the animated static material
   (a flipbook or a noise material; the web build's static is 15 Hz, phosphor tint
   #c8d4dc, a rolling sync bar).
3. The idle comes in as `A_<Name>_Idle`: the exporter writes the action as one take of exactly
   that name (an NLA strip named after the action, no `Armature|` prefix).
4. Retarget to the UE5 Mannequin: create an IK Rig for the character (chains: Spine
   `spine_01`-`spine_03`, Neck `neck_01`-`head`, LeftArm `clavicle_l`/`upperarm_l`-`hand_l`,
   RightArm likewise, LeftLeg `thigh_l`-`ball_l`, RightLeg likewise; retarget root
   `pelvis`), then an IK Retargeter against the Mannequin's IK Rig. The rest poses are
   both A-poses; run *Auto Align* in the retarget pose if the arm angles differ (the
   Mannequin's are ~45 degrees, ours ~30-34). UE5 Manny has `spine_01`-`spine_05` and
   `neck_01`-`neck_02`: map the chains, not single bones.
