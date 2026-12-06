# art/: source art for characters

Every character model is built in Blender **from a script**: the script is the source of
truth, the `.blend` it saves is a convenience copy for inspection or hand edits (if you
edit a `.blend` by hand, the script no longer reproduces it: port the change back).

| Asset | Script | Web build | Unreal | Texture |
| --- | --- | --- | --- | --- |
| `SK_SuitedFigure` (`model.figure`) | `build_suited_figure.py` | `public/assets/models/suited_figure.glb` | `export/unreal/SK_SuitedFigure.fbx` | `textures/T_SuitedFigure_D.png` |
| `SK_Leah` (`model.leah`) | `build_leah.py` | `public/assets/models/leah.glb` | `export/unreal/SK_Leah.fbx` | `textures/T_Leah_D.png` |
| `SK_Okoye` (`model.okoye`) | `build_okoye.py` | `public/assets/models/okoye.glb` | `export/unreal/SK_Okoye.fbx` | `textures/T_Okoye_D.png` |
| `SK_OkoyeYoung` (`model.okoye_young`) | `build_okoye.py -- young` | `public/assets/models/okoye_young.glb` | `export/unreal/SK_OkoyeYoung.fbx` | `textures/T_OkoyeYoung_D.png` |
| `SK_Father` (`model.father`) | `build_parents.py -- father` | `public/assets/models/father.glb` | `export/unreal/SK_Father.fbx` | `textures/T_Father_D.png` |
| `SK_Mother` (`model.mother`) | `build_parents.py -- mother` | `public/assets/models/mother.glb` | `export/unreal/SK_Mother.fbx` | `textures/T_Mother_D.png` |
| `SK_LeahYoung` (`model.leah_young`) | `build_leah_young.py` | `public/assets/models/leah_young.glb` | `export/unreal/SK_LeahYoung.fbx` | `textures/T_LeahYoung_D.png` |
| `SK_Peter` (`model.peter`) | `build_peter.py` | `public/assets/models/peter.glb` | `export/unreal/SK_Peter.fbx` | `textures/T_Peter_D.png` |
| `SK_Dana` (`model.dana`) | `build_dana.py` | `public/assets/models/dana.glb` | `export/unreal/SK_Dana.fbx` | `textures/T_Dana_D.png` |
| `SK_Milo` (`model.milo`) | `build_milo.py` | `public/assets/models/milo.glb` | `export/unreal/SK_Milo.fbx` | `textures/T_Milo_D.png` |
| `SK_June` (`model.june`) | `build_june.py` | `public/assets/models/june.glb` | `export/unreal/SK_June.fbx` | `textures/T_June_D.png` |
| `SM_Shop*`, `SM_Oscilloscope`... (`model.prop.shop_*` etc., Okoye's Repair) | `props/build_okoye_shop.py` | `public/assets/models/props/SM_*.glb` | `export/unreal/props/SM_*.fbx` | `textures/T_OkoyeShop_D.png` |

## Rebuilding

Blender 4.2+ (built with 5.3; the `bpy` Python module or `blender --background`):

```
<blender python> art/build_suited_figure.py            # or: blender -b -P art/build_suited_figure.py --
<blender python> art/build_leah.py
<blender python> art/build_leah.py -- no-previews      # skip the turnaround renders
<blender python> art/build_peter.py                     # and build_dana.py, build_milo.py, build_june.py
<blender python> art/render_previews.py -- blend=art/source/SK_Leah.blend out=/tmp/leah z=1.2 dist=2 res=480x480 views=0,40,90,180
```

Each build writes the GLB, the FBX, the texture, `source/SK_<Name>.blend` and
`previews/SK_<Name>_{front,threequarter,side,back}.png` (320x240, flat studio light: for
the shape, not the look; judge the look in-game through the PS1 pipeline). It prints
the triangle count. Then `npm run build` and look at the model in the test room
(`npm run dev`, `?debug=1`).

Peter's family (`build_peter.py`, `build_dana.py`, `build_milo.py`, `build_june.py`) is built
on `lib/peoplekit.py`: Leah's head re-proportioned per person (`Head`: her landmark tables
remapped between a new chin and crown, width and feature curves, kid marks for big heads),
the face painter at 2x (`paint_face`), hair shells and flat strand cards, clothes lofts,
the shared hand and boot, the citizens' suit (housings, `screen_front`/`screen_back`,
webbing, stickers) and `finish` (AO, rig, A-pose rebind, idle, exports). Their previews are
512 px (`previews/SK_<Name>_{front,threequarter,side,back,head_front,head_threequarter}.png`).

`lib/charkit.py` is the shared toolkit: lofts of cross-section rings (`Builder.loft`),
straps swept along paths (`ribbon`), boxes, mirroring with `_l`/`_r` weight swap,
skeleton helpers, the A-pose rebind, idle keying, AO baking and the numpy texture
painter, plus both exporters.

### Cast (Phase 3)

`lib/castkit.py` builds the supporting cast on top of charkit (additive; charkit is
unchanged): Leah's head design as a parametric `HeadSpec` (sculpted loft, split mouth
rings, ears, lids, `crop`/`short`/`long` hair shells plus ribbon cards), a `BodySpec`
body (torso, collar, arms, hands with split thumbs, legs, shoes), TV rigs (`crt_box`,
`screen_mesh`, straps), the skeleton (Mannequin names plus `jaw`, parent `head`, unkeyed
so the game can drive it, and `eyelid_upper_l/r`), blinks and breathing, the 512 px
painted atlas (2x face region), Cycles previews (`SK_<Name>_head*.png` close-ups too)
and a multi-take FBX export (one NLA track per take, read back by `assert_takes`).

```
<blender python> art/build_okoye.py                # SK_Okoye        A_Okoye_Idle
<blender python> art/build_okoye.py -- young       # SK_OkoyeYoung   A_OkoyeYoung_Idle, A_OkoyeYoung_Kneel
<blender python> art/build_parents.py -- father    # SK_Father       A_Father_Idle, A_Father_Brace
<blender python> art/build_parents.py -- mother    # SK_Mother       A_Mother_Idle, A_Mother_HoldTV, A_Mother_Kneel
<blender python> art/build_leah_young.py           # SK_LeahYoung    A_LeahYoung_Idle, A_LeahYoung_HoldTV, A_LeahYoung_Huddle
<blender python> art/props/build_cast_props.py     # SM_PortableTV (emit_screen, SOCKET_Light, SOCKET_Grip, UCX)
```

Extra takes are loops/holds for cutscenes (`BaseScene.playIdle(obj, 'A_Father_Brace')`);
their previews are `SK_<Name>_<Take>_*.png`. `CAST_TALLY=1` prints triangles per part.
`SM_PortableTV`'s `emit_screen` carries a painted snow frame; a scene that wants live
static applies the static material to it itself.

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

`props/build_peter_home.py` (same toolkit, ~15 s) builds Peter's home for scene 1.4 (and 2.1):
the level pieces in room space (`SM_PH_Shell` walls/floor/ceiling with every opening,
`SM_PH_Kitchen`, `SM_PH_Yard` back step and yard, `SM_PH_City` the grey skyline past the fence,
`SM_PH_KidsCorner`) and its props (`SM_PH_Fridge` with the magnet collage, `SM_PH_Depot9Badge`,
table, chairs, sofa, armchair, TV cabinet, coat rack with the family's suits, shades, lamp, windows,
three doors, plates, jug, June's star) on two 256 px atlases, `textures/T_PeterHome_D.png`
(architecture, furniture) and `textures/T_PeterHomeProps_D.png` (the fridge door, the badge, the
rota, the kids' drawings, plates; painted with 3x5 / 5x7 pixel fonts so every word is readable).
Source `source/SM_PeterHome.blend`. ~7.8k triangles for the whole kit.

```
<blender python> art/props/build_peter_home.py
```

`props/build_apartment.py` (same toolkit, ~20 s) builds Leah's apartment, the hero set of Act 1
(1.1 by morning; 1.5-1.8 by night; 2.4/2.5): 35 `SM_Apt_*` meshes (~9.1k tris in all) on two 256 px
atlases it paints itself, `textures/T_ApartmentShell_D.png` (boards, wallpaper, plaster, trim, the
street) and `textures/T_ApartmentProps_D.png` (everything in the room): the room shell (floor,
walls with the window and two door openings, ceiling, the landing behind the front door), the
street three storeys down and the tenement opposite (`SM_Apt_Street`, `SM_Apt_FacadeBlock`,
`SM_StreetLamp`), the furniture and the storytelling dressing (couch and the two blanket states,
coffee-table clutter, CRT, workbench and desk lamp, kitchenette, fridge, window with blinds, front
door with deadbolt, lock and chain track, its thumb turns and chain as separate pieces, the suit on
its charging hook, her parents' photo, unopened mail). The CRT's glass maps card 0 of
`textures/T_HalcyonBroadcast_D.png` (`ui/build_halcyon_broadcast.py`, numpy + Pillow: the Halcyon
broadcast's four cards, the set's MUTE / POWER LOCKED OSD and the ticker crawl). The room frame
(x east, -z north, metres) and every mesh's pivot are in the script's docstring; the placements are
`src/sets/apartment.ts` (`ApartmentSet`). Sockets and emit parts are exported under their plain
names (`SOCKET_Light`, `emit_screen`) even though one .blend holds them all.

```
<blender python> art/props/build_apartment.py
python3 art/ui/build_halcyon_broadcast.py
```

`props/build_okoye_shop.py` (same toolkit, ~1.5 s) builds Okoye's Repair, the shop interior of
scene 1.2 (it returns in 2.3, 2.5 and the chase's end), on one 256 px atlas `textures/T_OkoyeShop_D.png`
(`M_OkoyeShop`; the whole kit draws in one call): the room-space level kit `SM_ShopShell`,
`SM_ShopWindow`, `SM_ShopFrontDoor` (`SOCKET_Bell`), `SM_ShopBackDoor` (pivot = the shop floor's
centre: place at the origin) and the props `SM_ShopCounter`, `SM_ShelfTVs`, `SM_ShelfRadios`,
`SM_TVStack`, `SM_Workbench`, `SM_BenchLamp`, `SM_Oscilloscope` (`emit_screen` with UVs 0..1 for the
tuning trace, `SOCKET_Dial` for `SM_ScopeKnob`), `SM_SuitChestUnit` (Mrs. Adeyemi's cracked suit),
`SM_SuitRack`, `SM_Radio`, `SM_FramedPhoto`, `SM_Calendar`, `SM_WallClock`, `SM_Stool` (base-centre
pivots, front -Y). Storefront for the street kit (three.js frame): interior x -3..3, z -3.5..3.5,
ceiling 2.9; front wall inner face z 3.5, outer z 3.7 (0.2 thick); window opening x -2.7..0.9, sill
0.75, head 2.35; street door x 1.35..2.35 (centre 1.85), 2.15 high; back (workshop) door in the back
wall x 1.6..2.5, 2.1 high.

```
<blender python> art/props/build_okoye_shop.py
```

Every prop script exports through `propkit.export_fbx`, which reads each written FBX back with
`charkit.assert_fbx_unreal_prop` (the same units/axes contract as the characters, plus: collision
named `UCX_<mesh>_NN` beside the mesh, `SOCKET_` empties and `emit_` meshes parented to it,
nothing else) and stops the build on any break.

`props/build_city_kit.py` (same toolkit, ~4 s; atlases painted by `props/citykit_atlas.py`, its
lettering from the game's pixel font `src/ui/pixelFont.ts`) builds the modular day/night city of
1.1b, 1.3, 2.2 and the 2.7 chase: 36 `SM_` pieces, ~12.5k triangles in all, on five atlases (256 px; cutout 128):
`T_CityKit_D` (brick, render, windows, doors, shutters, stoops, trims; `M_CityKit`),
`T_CityStreet_D` (paving, kerbs, asphalt, street furniture, cars, hoarding; `M_CityStreet`),
`T_CitySigns_D` (the Halcyon billboard, posters: STAY BRIGHT. STAY SAFE., UNITY NIGHT IN 30 DAYS,
CURFEW, MISSING; shop fascias, Okoye's lightbox with its dead last R; `M_CitySigns`) and
`T_CityCutout_D` (RGBA: chain-link, scaffold netting, puddles, chalk hopscotch, tags, a stencil;
alpha-tested, glTF alphaMode MASK, `M_CityCutout` Masked in Unreal) and `T_CityWreck_D` (the
burned-out bus; `M_CityWreck`). Signage is the game's pixel font made bold (`Canvas.sign_text`), sized
on its quad to stay readable at 320x240 from where the script points at it (two-texel stems, letters
at least 5 screen pixels tall): the billboard from the corner of Main, Okoye's 5 x 1.25 m lightbox
(square texels, the dead last R a dark tube) from across the road.
- Facades (pivot: middle of the frontage at footway level, the building runs back along +Y, one
  `UCX_` for its volume plus stoops/pilasters): `SM_Tenement_A` (8 m, five-step stoop, fire escape),
  `SM_Tenement_B` (6 m), `SM_Shopfront_Pawn`, `SM_Shopfront_Laundry`, `SM_Shopfront_Shuttered`
  (8 m), `SM_CornerStore` (8 m, shuttered, the two-step stoop at local x 2.8, the ghost-sign side
  return on +X), `SM_OkoyeRepair` (6 m; `emit_sign`, `SOCKET_Sign`, `SOCKET_Door`; its window x -2.7..0.9, sill 0.75, head
  2.35, and street door x 1.35..2.35, 2.15 high, match the 1_2 interior's storefront, local x = the
  shop's x). Each has a dark
  backing 0.95 m inside its face so a hairline crack from vertex snapping shows the building's dark,
  never the sky.
- Ground (pivot centre, top at the surface): `SM_Pavement_4` / `_Drain` (4 x 3 m, top 0.15, kerb on
  -Y), `SM_Kerb_Corner` (3 x 3, kerbs on -X and -Y), `SM_Road_4` / `_Manhole` (4 x 7, centre dash
  along X), `SM_Road_Junction` (7 x 7).
- Furniture and barriers (pivot base centre, front -Y): `SM_StreetLamp` (`emit_lamp`,
  `SOCKET_Light`), `SM_Billboard_Halcyon`, `SM_BusStop`, `SM_Car_Sedan`, `_B`, `SM_Car_Covered`,
  `SM_Fence_ChainLink` (3 m panel), `SM_Barrier_Jersey`, `SM_Barrier_Crowd`, `SM_RoadWorks`,
  `SM_Cone`, `SM_Scaffold_Bay` (2.6 x 1.3 m, walk-through: poles only collide), `SM_Hoarding`,
  `SM_Hydrant`, `SM_TrashCan`, `SM_BinBags`, `SM_Newsbox`, `SM_Tree_Bare`, `SM_StreetSign_Main`,
  `SM_Bus_Burned` (11 x 2.5 x 3 m, ~1.2k tris, front +X, doors on the kerb side -Y: the shell of a
  city-line bus burned where it stopped, windows blown out, gutted to seat frames and ash, the roof
  fallen in over the middle, tyres melted flat so it sits nose-down; `SOCKET_Door`, `SOCKET_Scuff`
  (2.2's scuff marks by the rear wheel), `SOCKET_Roof` (the hole); two `UCX_`; for 1.3, 2.2, 2.7;
  preview `previews/SM_Bus_Burned_v*.png`),
  decals `SM_Decal_Hopscotch`, `SM_Decal_Puddle_A`, `_B` (no collision; a scene puts a film-thin
  `water` collider under a puddle).
Placing: `placeProp('model.city.<snake_name>', [x, y, z], { rotY })`; yaw -90 turns a facade's
front to -X, 90 to +X, 180 to -Z. The reference block (Leah's street and Main Street) is a placement
table in `src/scenes/blocks/mainStreet.ts` (`mainStreetLayout()`, laid with `placeCityBlock(scene,
rows, { offset, rotY, skip, within, collide })`); 1.1b plays in it, 1.2 can see it through Okoye's
window with `MAIN_STREET_TO_SHOP`.

```
<blender python> art/props/build_city_kit.py [-- only=SM_A,SM_B]
<blender python> art/props/render_prop_preview.py -- glb=public/assets/models/city/SM_Bus_Burned.glb out=art/previews/SM_Bus_Burned z=1.3 dist=21 res=640x480 views=35,90,150,215,300
```

### Sets (Phase 3)

`sets/build_flat.py` (propkit conventions) builds the childhood flat of P.1/P.2 (not her adult apartment above) as a
kit: three level-kit shells in apartment space (`SM_Flat_ShellLiving`, `SM_Flat_ShellHall`,
`SM_Flat_ShellBedroom`; pivot at the apartment origin, placed at [0, 0, 0]) and 27 props
(`SM_Flat_*`, pivot at the base centre; the doors hinge on their +X edge). Two 256 px atlases
(`T_FlatShell_D`, `T_FlatProps_D`), one material each; `UCX_` boxes; AO and grime in `Col`. Writes
`public/assets/models/sets/flat/*.glb`, `export/unreal/sets/flat/*.fbx` (asserted like the
props), `source/SM_Flat.blend`. The placement list (where each piece, door angle and candle
goes) is `src/scenes/flat/FlatScene.ts`: in Unreal one level with the shells at the
origin and the props placed from it.

```
<blender python> art/sets/build_flat.py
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
- **Budget:** PS1-era, about 1,500-3,500 triangles per character (figure ~2,960 incl.
  screens, Leah ~3,430); one atlas and one material per character (the figure adds two
  screen materials). Silhouettes faceted on purpose: 16 sides round the coat, 8-10 on
  limbs; the figure's head 12, Leah's head 16 columns spaced unevenly (dense across the
  face, sparse round the back) on 17 rings placed on the features.
- **Leah's head (cinematic close-ups at 0.7-1 m):** brow ridge, eye sockets, cheekbones,
  nose, lips, chin and the jaw's angle are modelled (`FEATURES`, `NOSE_D` in
  `build_leah.py`: radial displacements over the head loft), not only painted. Hair is a
  shell over the skull from a hairline (a side parting grooved in, combed flat over the
  ears) plus strand cards at the temples; the ponytail is three tapered locks under an
  elastic; ears are lofted with a rim and lobe, their tops under the hair.
- **Shared parts:** `charkit.boot` (sole slab proud of the upper, heel block, toe spring,
  a shaft narrowing at the ankle) and `charkit.hand` (palm, four curled fingers, a split
  thumb) build both characters' feet and Leah's hands; the figure keeps its own gloves.
- **Atlas UVs:** `Builder.uv` in `lib/charkit.py` insets every atlas region by half a texel,
  so nearest-neighbour sampling never wraps into the neighbouring region (a seam on the edge
  once drew a line of scarf orange down Leah's back). Every character atlas follows this.
- **Textures:** power-of-two PNG, painted procedurally in the script (wool
  noise, fold streaks, seams, stains, grime), posterized, sampled nearest. Baked
  **ambient occlusion lives in vertex colour** (`Col` -> glTF `COLOR_0`, FBX vertex
  colour; multiply it in the Unreal material). `T_SuitedFigure_D` is 256 px.
  `T_Leah_D` is **512 px** so her face can carry a close-up: the body is painted at
  256 px and doubled with nearest sampling (the same texels: the body keeps its 256
  density), and the head, hair shell, ears and eyelids are painted at twice that density
  in their regions (`paint_hi`). Still one texture and one material; UVs are in the
  256-px region layout (normalised), so the half-texel inset is a whole texel at 512.
- **Prelit screen light (figure only):** the custom vertex attribute `_ps1baked`
  (exported to glTF via `export_attributes`) holds the chest screen's cold under-glow
  and the rim light, baked in the authored pose. The web build adds it to the
  Gouraud light, scaled by `setFigureGlow`. Unreal ignores it (use a real light or a
  material emissive bounce there).
- **Skeleton:** UE Mannequin bone names (UE4-style spine count): `root, pelvis,
  spine_01..03, neck_01, head, clavicle_l/r, upperarm_l/r, lowerarm_l/r, hand_l/r,
  thigh_l/r, calf_l/r, foot_l/r, ball_l/r`. No finger bones: the figure's gloves and
  Leah's bare hands model four curled fingers and a split thumb skinned to `hand_*`.
  Leah adds `eyelid_upper_l/r` (children of `head`, pointing down the lid from the
  crease; not on the Mannequin, so retargeting leaves them alone: drive them from
  the idle or a facial pose asset). Her lids are authored shut and the idle scales each
  bone along its length (local Y) to open them (`LID_OPEN` 0.16 of the lid shows) and
  to blink: no morph targets, so the blink survives GLB and FBX as plain bone keys. The
  armature object is named `Armature` so Unreal drops it and `root` is the root bone.
  The meshes are authored in the pose they stand in, then **rebound to an A-pose rest**
  (arms raised ~30-34 degrees, like the Mannequin); the idle brings the arms back down.
- **Jaw (lip flap):** every humanoid has a `jaw` bone (`charkit.jaw_bone`, child of `head`,
  hinge just in front of the ear line, pointing to the chin; not on the Mannequin, so
  retargeting leaves it alone). The head loft is split at the lips into two coincident rings
  (lower skinned to `jaw` by `charkit.jaw_weight`, upper to `head`, normals welded across the
  seam by `weld_normals`) with a folded mouth slot behind them (`charkit.mouth_slot`) that
  shows as a dark gap when the jaw turns open (`JAW_OPEN_DEG` 9). Idles never key the jaw;
  the runtime drives it (`talk`, `lipFlap` in `src/assets/modelAnimation.ts`); in Unreal,
  drive the bone from a curve or Control Rig.
- **Optional parts are separate meshes with their own material slot** so a scene can hide
  them: Peter's `suit` (housings and webbing, `M_Peter_Suit`; hide the screens with it) and
  `badge` (the Depot 9 lanyard and clip, `M_Peter_Badge`), Dana's `apron` (`M_Dana_Apron`).
  All share the character's atlas.
- **Kids' screens** carry the custom property `screenGain` 0.45 (a glTF node extra ->
  `userData.screenGain`): `prepareLoadedModel` dims their static by it and gives a dimmed
  screen no halo or glint. Stickers are painted into the atlas (stars, a dinosaur, a sun,
  hearts) and placed as small octagon decals on the housings.
- **Budgets (tris):** Leah 3,449; Peter 3,262 body + suit 558 + badge 152 + screens 96;
  Dana 3,440 + apron 424; Milo 3,284 + screens 96; June 3,546 + screens 96. The kids keep
  the adults' feature set (split thumb, jaw, lids, stickered suit) and so sit over the
  ~2,000 aim.
- **Leah's hair** is a dark, low-saturation brown (`#362e2b` family) so it stays brown under
  the warm sodium rim and reads dark ash in cold light (it shifted orange before).
- **Idle:** `A_SuitedFigure_Idle` (12 s loop: a 6 s breath of a fraction of a degree,
  the head held cocked, one slow extra tilt from the neck; the `head` bone is not keyed:
  the game turns it) and `A_Leah_Idle` (8 s loop: a 4 s breath through chest and
  shoulders, weight drifting foot to foot over 8 s with the feet planted, the head bowed
  and settling, two blinks at 1.6 s and 5.3 s: shut in 0.1 s, held 0.05 s, open over
  0.17 s; the elbows are authored soft, ~14 degrees, so the arms never hang dead
  straight). 30 fps keys (Leah every frame, for the blinks).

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
