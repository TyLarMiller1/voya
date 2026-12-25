# art/: source art for characters

Every character model is built in Blender **from a script**: the script is the source of
truth, the `.blend` it saves is a convenience copy for inspection or hand edits (if you
edit a `.blend` by hand, the script no longer reproduces it: port the change back).

| Asset | Script | Web build | Unreal | Texture |
| --- | --- | --- | --- | --- |
| `SK_SuitedFigure` (`model.figure`) | `build_suited_figure.py` | `public/assets/models/SK_SuitedFigure.glb` | `export/unreal/SK_SuitedFigure.fbx` | `textures/T_SuitedFigure_D.png` |
| `SK_Leah` (`model.leah`) | `build_leah.py` | `public/assets/models/SK_Leah.glb` | `export/unreal/SK_Leah.fbx` | `textures/T_Leah_D.png`, `T_LeahSuit_D.png` |
| `SK_Okoye` (`model.okoye`) | `build_okoye.py` | `public/assets/models/SK_Okoye.glb` | `export/unreal/SK_Okoye.fbx` | `textures/T_Okoye_D.png` |
| `SK_OkoyeYoung` (`model.okoye_young`) | `build_okoye.py -- young` | `public/assets/models/SK_OkoyeYoung.glb` | `export/unreal/SK_OkoyeYoung.fbx` | `textures/T_OkoyeYoung_D.png` |
| `SK_Father` (`model.father`) | `build_parents.py -- father` | `public/assets/models/SK_Father.glb` | `export/unreal/SK_Father.fbx` | `textures/T_Father_D.png` |
| `SK_Mother` (`model.mother`) | `build_parents.py -- mother` | `public/assets/models/SK_Mother.glb` | `export/unreal/SK_Mother.fbx` | `textures/T_Mother_D.png` |
| `SK_LeahHome` (`model.leah.home`, Leah at home: jumper, jeans, slippers) | `build_leah_home.py` | `public/assets/models/SK_LeahHome.glb` | `export/unreal/SK_LeahHome.fbx` | `textures/T_LeahHome_D.png` |
| `SK_LeahYoung` (`model.leah_young`) | `build_leah_young.py` | `public/assets/models/SK_LeahYoung.glb` | `export/unreal/SK_LeahYoung.fbx` | `textures/T_LeahYoung_D.png` |
| `SK_LeahArms` (`model.arms.leah`, first-person arms) | `build_fp_arms.py -- rig=adult` | `public/assets/models/SK_LeahArms.glb` | `export/unreal/SK_LeahArms.fbx` | `textures/T_LeahArms_D.png` |
| `SK_LeahArms_Home` (`model.arms.leah_home`, her arms at home in 1.5-1.8: the oatmeal jumper's sleeve and rib cuff; takes A_LeahArms_*) | `build_fp_arms.py -- rig=home` | `public/assets/models/SK_LeahArms_Home.glb` | `export/unreal/SK_LeahArms_Home.fbx` | `textures/T_LeahArms_Home_D.png` |
| `SK_LeahYoungArms` (`model.arms.leah_young`, first-person arms) | `build_fp_arms.py -- rig=young` | `public/assets/models/SK_LeahYoungArms.glb` | `export/unreal/SK_LeahYoungArms.fbx` | `textures/T_LeahYoungArms_D.png` |
| `SK_Peter` (`model.peter`) | `build_peter.py` | `public/assets/models/SK_Peter.glb` | `export/unreal/SK_Peter.fbx` | `textures/T_Peter_D.png` |
| `SK_Dana` (`model.dana`) | `build_dana.py` | `public/assets/models/SK_Dana.glb` | `export/unreal/SK_Dana.fbx` | `textures/T_Dana_D.png` |
| `SK_Milo` (`model.milo`) | `build_milo.py` | `public/assets/models/SK_Milo.glb` | `export/unreal/SK_Milo.fbx` | `textures/T_Milo_D.png` |
| `SK_June` (`model.june`) | `build_june.py` | `public/assets/models/SK_June.glb` | `export/unreal/SK_June.fbx` | `textures/T_June_D.png` |
| `SK_Citizen_A` (`model.citizen.a`) | `build_citizens.py -- variant=a` | `public/assets/models/SK_Citizen_A.glb` | `export/unreal/SK_Citizen_A.fbx` | `textures/T_Citizen_A_D.png` |
| `SK_Citizen_B` (`model.citizen.b`) | `build_citizens.py -- variant=b` | `public/assets/models/SK_Citizen_B.glb` | `export/unreal/SK_Citizen_B.fbx` | `textures/T_Citizen_B_D.png` |
| `SK_Citizen_C` (`model.citizen.c`) | `build_citizens.py -- variant=c` | `public/assets/models/SK_Citizen_C.glb` | `export/unreal/SK_Citizen_C.fbx` | `textures/T_Citizen_C_D.png` |
| `SK_HalcyonRep` (`model.halcyon_rep`) | `build_citizens.py -- variant=rep` | `public/assets/models/SK_HalcyonRep.glb` | `export/unreal/SK_HalcyonRep.fbx` | `textures/T_HalcyonRep_D.png` |
| `SK_SoulEater` (`model.soul_eater`; the eater out of its disguise, 2.6/2.7: takes A_SoulEater_Idle, A_SoulEater_Unfold, the ending's Loom/PeelOpen/Lift/LiftPeel, P.1's closet: DoorPeer/DoorTilt/DoorWithdraw and the backward walk BackAway, the chase's Run (CMU mocap, `art/mocap/cmu/`, `lib/mocapkit.py`), Gallop, Swipe, Shriek, the near miss's Pounce, Scrabble, Rise (hand-keyed); P.1's closet climax: DoorPeer, DoorTilt, DoorWithdraw) | `build_soul_eater.py` (the body a generated scan fitted to the rig, `art/source/ai/` and `lib/meshfit.py`; the head sculpted in the script, `build_head` / `head_disp` / `paint_head`; the hands and the hidden rig from the suited figure warped: imports `build_suited_figure.py`) | `public/assets/models/SK_SoulEater.glb` | `export/unreal/SK_SoulEater.fbx` | `textures/T_SoulEater_D.png` |
| `SK_DepotGuard` (`model.depot_guard`; Depot 9's night guard, 2.6: takes A_DepotGuard_Idle, A_DepotGuard_Walk) | `build_citizens.py -- variant=guard` | `public/assets/models/SK_DepotGuard.glb` | `export/unreal/SK_DepotGuard.fbx` | `textures/T_DepotGuard_D.png` |
| `SM_Depot_*`, `SM_PeterNote`, `SM_Manifests` (`model.depot.*`; Depot 9, 2.6: the hall shell, the charging rails, scanner gates, cover, lockers, the office) | `props/build_depot_kit.py` | `public/assets/models/props/depot/SM_*.glb` | `export/unreal/props/depot/SM_*.fbx` | `textures/T_DepotKit_D.png`, `T_DepotProps_D.png`, `T_DepotCutout_D.png` |
| `SM_Shop*`, `SM_BenchLamp`... (`model.prop.shop_*` etc., Okoye's Repair) | `props/build_okoye_shop.py` | `public/assets/models/props/SM_*.glb` | `export/unreal/props/SM_*.fbx` | `textures/T_OkoyeShop_D.png` |
| `SM_Oscilloscope`, `SM_ScopeKnob` (`model.prop.oscilloscope`, `model.prop.scope_knob`; the 1.2 bench scope) | `props/build_scope.py` | `public/assets/models/props/SM_*.glb` | `export/unreal/props/SM_*.fbx` | `textures/T_Oscilloscope_D.png` |
| `SM_Apt_FuseBox` (`model.apt.fuse_box`; the breaker of 1.7's watch) | `props/build_fuse_box.py` | `public/assets/models/props/SM_*.glb` | `export/unreal/props/SM_*.fbx` | `textures/T_AptFuseBox_D.png` |
| `SM_Apt_Phone`, `SM_Apt_TeaMug` (`model.apt.phone`, `model.apt.tea_mug`; the night routine's props, 1.5-1.7) | `props/build_night_props.py` | `public/assets/models/props/SM_*.glb` | `export/unreal/props/SM_*.fbx` | `textures/T_AptNightProps_D.png` |

## Rebuilding

**Every export is stamped.** `glbkit.finish_glb` (the last step of every exporter) has
`lib/sourcestamp.py` record the outputs in `export/sources.json` when the script exits: the GLB,
its FBX twin and its textures with the hashes of the script and of every local module it imports.
`npm test` fails when a source changed without a re-export, or an export changed without its
script (`npm run art:sources` lists what to re-run). `art/rebuild_all.sh` rebuilds everything
(`BLENDER_PY=<python with bpy>`; ~4 minutes) and checks the tree, as CI's `Art exports rebuild`
workflow does. A run that fails does not stamp. `node tools/art-sources/index.mjs --stamp <script>`
restamps by hand: only right after re-running that script in a Blender that did not record.

**Web GLBs are packed.** `finish_glb` ends by running `node tools/glb-pack/pack.mjs` on the GLB
(so an export needs Node and `npm ci`: the pinned `meshoptimizer` encoder): geometry and animation
go into `EXT_meshopt_compression` buffers (positions, indices, colours, joints, the baked light and
every `UCX_` hull bit-exact; normals, UVs, weights and keyframes quantised inside `MAX_ERROR`), and
a skinned mesh gets a second, half-density index buffer over the same vertices
(`primitive.extras.lod1`, drawn past ~15 m by `src/assets/modelLod.ts`). The packer is
deterministic and its hash is one of every export's sources. The FBX twins are never packed.
`node tools/glb-pack/pack.mjs --stat <folder>` prints sizes; a packed file is left alone.

Blender 4.2+ (built with 5.3; the `bpy` Python module or `blender --background`):

```
<blender python> art/build_suited_figure.py            # or: blender -b -P art/build_suited_figure.py --
<blender python> art/build_leah.py
<blender python> art/build_leah.py -- no-previews      # skip the turnaround renders
<blender python> art/build_peter.py                     # and build_dana.py, build_milo.py, build_june.py
<blender python> art/build_citizens.py                  # the three citizens, the Rep and the depot guard; `-- variant=b` for one
<blender python> art/build_soul_eater.py               # the eater (re-run it after build_suited_figure.py changes)
<blender python> art/render_previews.py -- blend=art/source/SK_Leah.blend out=/tmp/leah z=1.2 dist=2 res=480x480 views=0,40,90,180
```

Each build writes the GLB, the FBX, the texture, `source/SK_<Name>.blend` and
`previews/SK_<Name>_{front,threequarter,side,back}.png` (flat studio light: for the shape,
not the look; judge the look in-game through the PS1 pipeline). It prints the triangle
count. Then `npm run build` and look at the model in the test room (`npm run dev`,
`?debug=1`).

**Rebuilds are deterministic:** building again from unchanged scripts leaves the GLBs,
FBXs, textures and `.blend` files byte-identical, so `git status` stays clean (the
`.blend` is saved before the previews render, so it is the same with or without
`no-previews`). The Cycles previews are review renders whose noise differs run to run:
rebuild with `no-previews` unless the look changed, and commit previews only then.
charkit pins the FBX exporter's ids and timestamps (`export_fbx_unreal`), writes a
`.blend` only when its content changed (`charkit.save_blend`: zero `face_sets_color_seed`,
compressed, compared with the file on disk) and the painters seed their noise. New build
scripts save through `charkit.save_blend` (people: `peoplekit.save_blend`), never
`bpy.ops.wm.save_as_mainfile` directly.

**Textures ship at 256 px or less** (the PSX 64-256 px rule): a painter that works at
512 (`peoplekit.to_512`: the people's faces are painted at twice the body's density)
writes its full-resolution source to `textures/hires/T_<Name>_D.png` and ships a
box-filtered 256 px `textures/T_<Name>_D.png` (`Painter.save`, `charkit.SHIP_TEXTURE`);
the GLB embeds the shipped one. Import the shipped file into Unreal; the hires source is
kept for a later higher-detail pass.

`lib/charkit.py` is the shared toolkit: lofts of cross-section rings (`Builder.loft`),
straps swept along paths (`ribbon`), boxes, mirroring with `_l`/`_r` weight swap,
skeleton helpers, the A-pose rebind, idle keying, AO baking and the numpy texture
painter, plus both exporters.

### People kit

Every person but the suited figure and Leah is built on **one kit, `lib/peoplekit.py`**
(on top of charkit), so they share one head, one body, one suit and one rig:

- **Head:** Leah's head design re-proportioned per person (`Head`, or `Head.scaled(...)`
  for the cast's parametric heads): her landmark tables remapped between a new chin and
  crown, width and feature curves (`cheeks`, `beard`, `moustache`, `upperlip`/`lowerlip`...),
  kid marks for big heads; `build_head` (split mouth rings, the mouth slot, 4-ring ears,
  lids) and the hair builders (`hair_shell`, `hair_strand`, `hair_lock`, `hair_style`,
  `curtain`, `glasses`).
- **Body:** `BodySpec` (`joints(H)` -> the skeleton's joints `J`, `torso_rows()`) with
  `body_torso`, `body_arm`, `body_hand` (split thumb), `body_leg`, `body_shoe`,
  `collar_band`; the older free-form builders (`torso`, `panel`, `arm`, `forearm`, `leg`,
  `hand`, `boot`) for the family's tailored clothes.
- **One suit and screen builder:** `suit_crt` builds every suit unit (bezel, glass
  recess, tilt; returns a `CRT` with `.front`, `.d`, `.a`, `.up`,
  `.glass_w/h`), `suit(b, S)` the citizens' suit (front and back units, webbing,
  buckles, cinch; `suit_spec(B, ...)` sizes `S` to a body), `crt` a homemade rig's set,
  `suit_screen(name, unit, gain=)` / `screen_mesh` the glass (a 4x3 grid, a white `Col`
  layer, `screenGain` extra), `sticker` the decals. Mesh names are fixed for the game:
  `screen_front`, `screen_back`, `suit`, `badge`, `apron`; bones Mannequin plus `jaw`,
  `eyelid_upper_l/r` and the expression bones `brow_l/r`, `lip_corner_l/r`.
  Two eras (`SUIT_ERA` 2017, `suit_crt(..., era=)`, `suit_spec(..., era=)`): the 2017
  Halcyon unit is a manufactured flat panel, `PANEL_DEPTH` (0.085) x its width deep
  (`crt_depth(w, d, era)`; a 0.36 m chest unit is ~3 cm), a thin bezel with a chin that
  carries the HALCYON wordmark and a standby LED (`paint_panel`), a power button on the
  flank, strap lugs, one flat quad of glass (`suit_screen`); `fit_strap` keeps a strap
  path on the slim slab. Era 1999 is the jury-rigged tube set (`CRT_DEPTH` 0.5 x its
  width, the bell tapering back, vents, knob and switch): the prologue's rigs
  (`crt`, the parents, young Okoye). The straps go over the shoulders with their
  buckles, and the cinch round the ribs. `suit(b, S)` takes atlas overrides
  (`uv_housing`, `uv_housing_back`, `uv_strap`, `uv_metal`, `knob_uv`) for a character
  whose atlas differs (Okoye).
- **Expressions:** the inner brows (`brow_l/r`) and the mouth's corners (`lip_corner_l/r`)
  are short bones on the face (`Head.face_bones`, weights by `Head.face_weights`), moved by
  a take (`pk.with_expression(pose_fn, HEAD, 'grief')`, presets in `pk.EXPRESSIONS`:
  `frightened`, `numb`, `grief`, `neutral`). Every take keys their location (rest when it
  sets none, `charkit.FACE_BONES`), so a cross-fade blends the face with the body. Young
  Leah: frightened through the night, numb in P.2's `HuddleLook`; the mother: grief in
  `Kneel` / `KneelOffer`. Unreal: the same bone tracks in each AnimSequence (or curves to a
  pose asset if the final faces get morph targets).
- **Expression swaps (PS1 texture faces):** `pk.save_expressions(Q, NAME, path)` (after
  `Q.save`) repaints the face of the atlas for `sad`, `smile` and `fear`
  (`pk.FACE_EXPRESSIONS`: brows inner/outer and knit, worry lines, lid opening/droop/rims,
  mouth curve/width/part, cheeks, chin), from the same rng state as the neutral paint, so
  only those strokes differ. Written to `art/textures/T_<Name>_<Expr>_D.png` (512 source in
  `hires/`) and copied byte for byte to `public/assets/textures/faces/` (not `models/`: no
  GLB references them); `assets.json` ids `tex.face.<key>.<expr>`. Leah, Peter, Okoye,
  OkoyeYoung, Dana and the mother have them. Runtime: `src/scenes/shared/faceExpressions.ts`
  (`FaceExpressions.for(model, ctx.assets).set('sad')`, `FACE_LIDS` for the eyelid cue);
  Unreal: a FaceTexture parameter on `MI_<Name>` keyed per beat. `tests/faceExpressions.test.ts`
  checks every variant ships and equals its source.
- **Necks:** Leah's (`build_leah.py` ROWS 1.38-1.487) and Peter's (`rx` below the jaw) taper
  from the shoulders to under the jaw instead of a straight column.
- **Hands never pass through a screen:** `finish` (and `build_leah.py`) run
  `charkit.assert_hands_clear` on every take (8 frames each): no hand vertex inside the
  posed glass rectangle (+15 mm) from 0.22 m behind it to 0.12 m in front; the build fails
  and names the take, frame and hand otherwise (`CK_HANDS_WARN=1` only reports, while posing).
- **Faces in close-up:** the mouth opens only inside the painted lips (`jaw_weight`
  corner pinch 3..14 degrees), the slot's inner fold follows its column (the corners never
  swing out through the cheek), its colour is the lips' dark inner red, not black; the AO
  of the head and hair is floored (`charkit.floor_vertex_colors`, 0.66), so hair hanging off
  the cheek never bakes a black ring round the face; the face's own skin (its atlas region,
  UV u, v >= 0.5) is floored higher, `FACE_AO_FLOOR` 0.86 (`floor_vertex_colors(...,
  uv_min=(0.5, 0.5))`), so a collar, scarf or suit box under the chin never bakes a smear
  across the jaw. `soften_face_normals(body, H)` bends the face's shading normals toward an
  ellipsoid round the skull (0.45 on the face, 0.75 under the jaw, never steeper than 12
  degrees below level): the lower face's true normals face the floor 25-60 degrees and went
  black under every scene's overhead key. Silhouette unchanged; Unreal imports the custom
  normals (Import Normals). `build_leah.py` calls both too. `paint_face` palette
  `warm_shadow` (the form shade goes warm in the shadows, cool-free) and `mottle` (warm/cool
  blots, ruddy nose, cheeks and ears, an olive cast under the jaw) keep skin from reading
  waxy grey; stubble follows a beard line, never a band across the cheeks.
- **Painters:** `paint_face` (with `soft_shading` for the cast's softer modelling),
  `paint_hair_shell` (`style` `strands` / `tufts` / `crop`), `paint_ears_lids`,
  `paint_housing`, `paint_webbing`, `paint_stickers`, `paint_halcyon_decals` (the
  Halcyon sticker and printed labels), cloth patterns; `to_512` for the 2x face region.
- **finish(name, glb, meshes, H, J, a_pose, pose_fn, seconds, takes=..., anim=...)**: bakes
  AO, rigs to `skeleton(J, H)`, rebinds to the A-pose rest, keys the idle and every take,
  culls hidden faces, decimates to the budget, writes the GLB and the multi-take FBX
  (read back by `assert_takes`) and returns `(armature, {mesh: triangles}, [actions])`.
  Then `previews(name, height, FLAGS, H, ao, actions)` (512 px:
  `SK_<Name>_{front,threequarter,side,back,head_front,head_threequarter}.png` and
  `SK_<Name>_<Take>_{front,threequarter,side}.png`) and `save_blend(name, img)`.

`lib/castkit.py` is a deprecated shim over peoplekit (its docstring maps the old names);
nothing imports it.

**Takes (the API other build scripts use):** every animation is named
`A_<Anim>_<Take>` (`Anim` is the character's name, or a shared one: the citizens'
`Citizen`); the idle is always first, `A_<Anim>_Idle`. Add a take to a peoplekit
character through `finish(..., takes=[...])`, with either

- `pk.Take('Kneel', 6.0, pose_fn, step=2, plant=False)` (keyed by `key_take` from a pose
  function `t -> (rots, locs[, lid scales])`; `plant` holds the feet where the rest pose
  has them: off for a sit or a kneel), or
- a keyer `lambda ao: at.sit_step(ao, NAME, ...)` returning an action already keyed on
  the armature (`lib/actingtakes.py`: `sit_step` -> `A_<Name>_SitStep`, `stir`, `wave`,
  `gesture` -> `A_<Name>_Talk`).

Takes must be keyed **before the cull** (finish does this): the cull keeps every face any
take shows. `build_leah.py` has no finish(): key a new take into its `takes` list, before
its `cull_hidden_faces` call. Never key a take after export, and never rename a take
(scenes play them by name: `BaseScene.playIdle(obj, 'A_Father_Brace')`).

**Budget: every character is under 3,000 triangles** (`TRI_BUDGET` 2,990, screens and
optional parts included). Two steps in `finish` (and in `build_leah.py`) get there
without touching the silhouette first:

1. `charkit.cull_hidden_faces` deletes the faces no pose can show: for each face, rays
   (48 directions within 82 degrees of its normal, from its centre and near its corners)
   in frames of every take plus `CULL_POSES` (arms up/forward, a deep crouch, a head
   turn); a face that escapes in any pose stays. Optional meshes (a removable suit, the
   badge, the apron) never hide another mesh's faces; the eyelids are always kept. It
   takes the scalp under hair shells, limb ends inside sleeves and the trunk, the body
   under fixed housings, doubled hems. `PK_NO_CULL=1` builds without it;
   `CK_CULL_DUMP=1` prints the culled faces.
2. `charkit.decimate_to_budget` then collapses only as far as needed, in order: hands
   (to 0.5), feet (0.5), forearms and calves (0.6), thighs, upper arms, pelvis (0.7),
   X-symmetric. Faces, heads, hair, the coat's outline and the suit are never decimated;
   nor is any face weighted >= 0.2 to the collar and shoulder bones (`DECIMATE_PROTECT`:
   clavicles, neck, spine_03, head), so the collar keeps its silhouette. `finish` fails the
   build if the total is still over the budget.

`CAST_TALLY=1` prints triangles per built part (budget work).

```
<blender python> art/build_okoye.py                # SK_Okoye        A_Okoye_Idle
<blender python> art/build_okoye.py -- young       # SK_OkoyeYoung   A_OkoyeYoung_Idle, A_OkoyeYoung_Kneel
<blender python> art/build_parents.py -- father    # SK_Father       A_Father_Idle, A_Father_Brace, A_Father_Strap, A_Father_Order (P.1 "Closet. Now.")
<blender python> art/build_parents.py -- mother    # SK_Mother       A_Mother_Idle, A_Mother_HoldTV, A_Mother_Kneel, A_Mother_KneelOffer, A_Mother_Dread (P.1 stairwell: hand to her mouth), A_Mother_Fret (P.1 after the hand-over)
<blender python> art/build_leah_home.py            # SK_LeahHome     A_LeahHome_Idle, A_LeahHome_HoldSelf, A_LeahHome_SitCouch (1.5/1.6 openings; reuses build_leah.py's head and texture painter)
<blender python> art/build_leah_young.py           # SK_LeahYoung    A_LeahYoung_Idle, A_LeahYoung_HoldTV, A_LeahYoung_Huddle, A_LeahYoung_HuddleLook
<blender python> art/build_fp_arms.py -- rig=adult  # SK_LeahArms     A_LeahArms_Idle, _TurnLock, _PullChain, _TouchFrame, _TakeSuit, _PhoneRead, _TakeScreen, _GripPhone, _GripSuit, _GripCarry, _GripPlates, _GripJug (sockets SOCKET_Suit, SOCKET_Screen, SOCKET_Plates, SOCKET_Jug)
<blender python> art/build_fp_arms.py -- rig=home   # SK_LeahArms_Home: SK_LeahArms' takes (A_LeahArms_*, same names: one montage set) in her jumper's sleeves
<blender python> art/build_fp_arms.py -- rig=young  # SK_LeahYoungArms A_LeahYoungArms_Idle, A_LeahYoungArms_HoldTV (socket SOCKET_Hold)
<blender python> art/build_peter.py                # SK_Peter        A_Peter_Idle, A_Peter_SitStep, A_Peter_Talk, A_Peter_Talk2
<blender python> art/build_dana.py                 # SK_Dana         A_Dana_Idle, A_Dana_Stir, A_Dana_Talk, A_Dana_StirTalk, A_Dana_SitCouch
<blender python> art/build_june.py                 # SK_June         A_June_Idle, A_June_Wave, A_June_Talk, A_June_Talk2
<blender python> art/build_milo.py                 # SK_Milo         A_Milo_Idle, A_Milo_Talk, A_Milo_Talk2
<blender python> art/build_leah.py                 # SK_Leah         A_Leah_Idle, A_Leah_SitStep
<blender python> art/build_citizens.py             # SK_Citizen_A/B/C  A_Citizen_Idle, A_Citizen_Walk; SK_HalcyonRep  A_HalcyonRep_Idle, A_HalcyonRep_SitStep
<blender python> art/props/build_cast_props.py     # SM_PortableTV (emit_screen, SOCKET_Light, SOCKET_Grip, UCX)
<blender python> art/props/build_hung_suit.py      # SM_Apt_HungSuit (Leah's suit on its hook: emit_screen, SOCKET_Light)
<blender python> art/props/build_fuse_box.py       # SM_Apt_FuseBox
<blender python> art/props/build_night_props.py    # SM_Apt_Phone (emit_screen, SOCKET_Speaker), SM_Apt_TeaMug (emit_tea, SOCKET_Steam)
```

Extra takes are loops/holds for cutscenes; their previews are `SK_<Name>_<Take>_*.png`.
`SM_PortableTV`'s `emit_screen` (UV 0..1 over the domed glass) carries a painted snow frame;
a scene that wants live static applies the static material to it itself (P.1: `liveScreen`).
`SM_Apt_HungSuit` is her suit built and painted like SK_Leah's (peoplekit `suit_crt`,
`paint_housing`, `paint_webbing`, the Halcyon decals); `build_fp_arms.py`'s TakeSuit grips its
chest unit at the centre the script prints (`HUNG_SUIT_CHEST` there: keep them in step).
`props/build_night_props.py` (propkit, ~1 s) builds the pieces the 1.5-1.7 night routine moves, on one
128 px atlas `T_AptNightProps_D` (AO in vertex colour): `SM_Apt_Phone`, Leah's smartphone (2017: a slim glass slab) face up
on the coffee table (the same phone as the first-person rig's; `emit_screen` the LCD quad, UV 0..1,
where `src/scenes/apartmentNight/tablePhone.ts` draws the call; `SOCKET_Speaker` the grille the
speakerphone call is heard from: `dialogue.speakerSource`, an Audio Component there in Unreal) and
`SM_Apt_TeaMug`, her chipped mug by the kettle (`emit_tea` the tea's surface, hidden until she pours;
`SOCKET_Steam` where `steam.ts` rises). Pivots at the base centre, metres; `UCX_` hulls; source
`source/SM_AptNightProps.blend`.
The first-person sleeves are 12-sided rings (`SLEEVE_SIDES`), the forearm in soft folds
(`FOLDS_ADULT` / `FOLDS_YOUNG`: position, ring scale, amplitude, the fuller side's angle), the coat cuff a rolled
lip; `paint_folds` paints the crests, troughs, elbow crease and worn elbow along the sleeve's
V (`sleeve_v`). Each arms model stays under 1,800 triangles (adult and home 1,744 with the phone, young 1,680; raised from 1,000 in round 9 for hands of segmented fingers with knuckles, a thumb rooted in the palm and painted nails, then from 1,400 for FEEL p4r6 #2: eight-sided digits rounded off at the pad and a thumb that tapers through its joints into a broad flat pad, about 580 triangles a hand). The phone grip (`PHONE_READ_AT`, `PHONE_CURL`, `PHONE_THUMB`, `PHONE_SPREAD`) holds the phone low and right of centre, the fingers close together round its left edge, the thumb bent onto the keys.

### Citizens (`SK_Citizen_A/B/C`)

Phase 8 additions: `SK_Citizen_D/E/F` (`model.citizen.d/.e/.f`: an old woman in a long grey coat,
a gaunt man in a belted tan mac, a stocky one in an oxblood jacket and cap) are the middle-distance
crowd at `CROWD_BUDGET` 1,990 triangles (a deeper decimation ladder than the cast's, set in the
script, `CROWD_LADDER`); every citizen A-F also has `A_Citizen_Wait` (12 s: stood in a queue, a
long look down the road) and `A_Citizen_SitStep` (sat on a bench, forearms on the thighs); a scene
names the take in a `cast` row's `takes.idle` (1.1b's bus queue, 2.2's Cutler Street). The
citizens, the Rep, the guard, Leah, Peter, Dana and Okoye ship their atlases at the painted 512 px
(`ship=512`; the expression atlases too, `ship_faces`); Peter and Dana, seen close indoors, are not
decimated to 3,000 any more (`CAST_BUDGET` 4,600: 3,738 and 3,590 triangles). Leah and Okoye stay
at the kit's 2,990 because they stand in street scenes whose graphs are at the 100k cap.

The crowd: three suited strangers from one script, `build_citizens.py` (variants in
`VARIANTS`), all sharing one skeleton and one set of takes named `A_Citizen_*` so a scene
can play any take on any of them:

| Variant | Height | Look |
| --- | --- | --- |
| A | 1.74 m | grey overcoat to the knee, flat cap, cropped grey hair, a dark housing |
| B | 1.63 m | belted olive mac, hair in a bun, an oxblood shoulder bag, a taped-up housing |
| C | 1.70 m | navy work jacket, jeans, sneakers, a mustard beanie, a worn housing |

All are shorter than the suited figure (1.93 m), so the figure towers over a crowd. Their
suits are the people kit's (`suit_spec` + `suit`), with the Halcyon sticker and a printed
label on the housings; their screens run dim (`screenGain` 0.6, `SCREEN_GAIN`), so an
eater's bright static still reads as the threat. Takes:

- `A_Citizen_Idle` (a standing loop, feet planted).
- `A_Citizen_Walk`: an **in-place** walk cycle (`WALK_T` 1.1 s, two steps; the root stays
  at the origin, the legs solved by sagittal two-bone IK so each stance foot stays planted
  on the ground while the pelvis bobs). Authored for **0.86 m/s** (`WALK_SPEED`; stride
  `WALK_STRIDE` 0.58 m per step, measured 0.85 m/s of foot travel): the scene moves the
  actor and plays the clip at `speed / 0.86`.

Unreal: one skeleton for the three meshes (`SK_Citizen_A` imports first, B and C onto its
skeleton); the walk is in-place, so use it in a Blend Space or with Root Motion off.

`SK_HalcyonRep` (variant `rep`, 2.1's Halcyon Rep) comes from the same script on the same
skeleton: 1.78 m, a spotless grey suit (single-breasted jacket over trousers, a white shirt
and a charcoal tie, the breast pocket), no rain, wear or wet hems, the housing a clean
pale grey; his screen is the scene's own soft even white (no static). No walk: his takes
are `A_HalcyonRep_Idle` (very still) and `A_HalcyonRep_SitStep` (actingtakes.sit_step at a
dining chair's height: sat upright, hands clasped).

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

`props/build_peter_hall.py` (imported by `build_peter_home.py`, so run it after) builds the hall and entrance dressing on `textures/T_PeterHall_D.png` (256 px): the coat rack with the family's suits, shoe rack, radiator with socks and gloves, phone table and mirror, key rack, calendar, framed photos, wall clock, the kids' drawings, height chart, switches, doormat.

```
<blender python> art/props/build_peter_hall.py
```

`props/build_apartment.py` (same toolkit, ~20 s) builds Leah's apartment, the hero set of Act 1
(1.1 by morning; 1.5-1.8 by night; 2.4/2.5): 35 `SM_Apt_*` meshes (~9.1k tris in all) on two 256 px
atlases it paints itself (plus `textures/T_ApartmentWalls_D.png`: each wall and room papered differently, damp and mould under the window, a picture's ghost, the kitchen trellis, a ceiling water mark), `textures/T_ApartmentShell_D.png` (boards, wallpaper, plaster, trim, the
street) and `textures/T_ApartmentProps_D.png` (everything in the room): the room shell (floor,
walls with the window and two door openings, ceiling, the landing behind the front door), the
street three storeys down and the tenement opposite (`SM_Apt_Street`, `SM_Apt_FacadeBlock`,
`SM_StreetLamp`), the furniture and the storytelling dressing (couch and the two blanket states,
coffee-table clutter, the flat TV (`SM_Apt_TV`), workbench and desk lamp, kitchenette, fridge, window with blinds, front
door with deadbolt, lock and chain track, its thumb turns and chain as separate pieces, the suit on
its charging hook, her parents' photo, unopened mail). The TV's glass maps card 0 of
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
wall x 1.6..2.5, 2.1 high. `SM_ShopShell`'s faces overlap at every join (`OVER` 0.1 m: walls past the floor,
ceiling and corners, floor and ceiling under/over the walls, reveals into the walls), with backing
faces inside the front and back walls (`BACKING`, holes `BACK_IN` smaller than the openings), a
closed backing box `BEHIND` 0.05 m behind floor, ceiling and side walls, and a board behind the
closed workshop door: the web build's vertex snap can open a seam, and it shows the shell. The
placements are `src/data/sets.json` set `okoye_shop`.

```
<blender python> art/props/build_okoye_shop.py
<blender python> art/props/build_scope.py        # SM_Oscilloscope + SM_ScopeKnob (T_Oscilloscope_D, 128 px)
```

`props/build_scope.py` builds the bench scope the 1.2 minigame is framed on: a 128 x 96 px
silkscreened front panel (KESTREL D43, INTEN / FOCUS / VOLTS / TIME with tick arcs, the FREQ
dial's 1-7 over the knob's 288 degree travel, AC/DC/GND, IN, PWR, finger grime), knurled knobs
on silver skirts with pointer lines, the tube's hood, `emit_screen` (UVs 0..1 for the live
canvas; the graticule is drawn there by TuningScope), SOCKET_Light, SOCKET_Dial.

Every prop script exports through `propkit.export_fbx`, which reads each written FBX back with
`charkit.assert_fbx_unreal_prop` (the same units/axes contract as the characters, plus: collision
named `UCX_<mesh>_NN` beside the mesh, `SOCKET_` empties and `emit_` meshes parented to it,
nothing else) and stops the build on any break.

`props/build_city_kit.py` (same toolkit, ~4 s; atlases painted by `props/citykit_atlas.py`, its
lettering from the game's pixel font `src/ui/pixelFont.ts`) builds the modular day/night city of
1.1b, 1.3, 2.2 and the 2.7 chase: 62 `SM_` pieces, ~37k triangles in all, on five atlases (256 px; `T_CityFronts_D` 1024 x 512, below; the cutout painted at 256 so the puddles' dithered wet rims and the chalk's strokes hold):
`T_CityKit_D` (brick, render, windows, doors, shutters, stoops, trims; `M_CityKit`), `T_CityShop_D` (Okoye's display window and the shop seen through it; `M_CityShop`),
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
- The named businesses and the later tenements (Phase 8, the owner's playtest: "the streets are all
  the same and the same businesses are repeated"): one table, `props/city_fronts.py` (plain Python:
  each shop's width, storeys, wall, trim, fascia, ground-floor layout, sign furniture, upper
  windows, what stays lit at night, and the regions of its atlas), painted by
  `props/cityfronts_paint.py` into `T_CityFronts_D` (1024 x 512, `M_CityFronts`: fascias, windows,
  doors, sign faces, the walls and trims they use), built by `business()` / `tenement_x()` in the
  kit. Twenty-one `SM_Shopfront_<Name>` (8 or 6 m, the Pawn's frame, door recess and collision; ~800-1,050
  triangles each): Pharmacy (a lit green cross), Liquor (red tubes behind bars), Checks, Halcyon
  (the fitting centre: white cladding, two lit mannequins in 2017 suits, the one clean front),
  Bakery, Takeaway, Phone, Barber (a pole), Church, Cleaners, Bar (boarded), Hardware, Video
  (closing down, 30 SEPT 2017), Butcher, Market (the covered market's gateway, Harlow's landmark),
  Greengrocer, Noodle (2.2's, closed), Electronics (burned, across from the bus), Travel, Shoes,
  Shuttered_B (a nameless dead front for the far ends). Tenements `SM_Tenement_C` (8 m painted
  brick), `_D` (6 m, two storeys of stucco), `_E` (8 m yellow brick, two bays), `_F` (6 m, six
  storeys, fire escape), `_B2` (B in blue render). Every business stands once in `main_street` and
  once in `curfew_route`, no two neighbours on a building line are the same piece
  (`tests/cityFronts.test.ts`); the streets' characters: Main the high street (Okoye's, the pharmacy
  across from him, Halcyon past the checkpoint), Harlow the market street under the scaffold,
  Cutler the dead street (the burned bus, the burned shop, shutters), her street residential.
  The lit signs are glows written by `sets/curfew_route.py` (`shop_green`, `shop_red`, `shop_cold`)
  from the table's `glow`; `sets/curfew_route.py` and `sets/city_life.py` read widths, windows
  and floors from the table.
Placing: `placeProp('model.city.<snake_name>', [x, y, z], { rotY })`; yaw -90 turns a facade's
front to -X, 90 to +X, 180 to -Z. The reference block (Leah's street and Main Street) is the
placement table `src/data/sets.json` set `main_street` (laid with `BaseScene.placeSet('main_street',
{ offset, rotY, filter, within, collide, emit })`; exported as `DT_SetPlacements`); 1.1b plays in it,
1.2 can see it through Okoye's window with `MAIN_STREET_TO_SHOP` (blocks/mainStreet.ts), the title
frames part of it.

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

`sets/curfew_route.py` (plain Python, no Blender, no models) writes 1.3's route, the long way round
one city block from Okoye's step to Leah's stoop (Main Street, Harlow and its alley, Cutler, her
street), into `src/data/sets.json` set `curfew_route`: it tiles the city kit's footways and roads,
fits facades to each frontage, names the chase landmarks (`scaffold_*`, `bus_burned`, `lot_fence_*`,
`checkpoint_*`) and writes the cull zones, portals and `stand` boxes (where the eye can be; faces none
can see are stripped at load). Its header documents the frame (the `main_street` world frame, metres,
+Y up, -Z north). Edit the script, never the rows, then:

```
python3 art/sets/curfew_route.py
npm run export:unreal
```

`tests/curfewRoute.test.ts` runs it on a scratch copy of sets.json and fails when the output and the
committed set differ. 2.7's chase reuses the set, marks (`route_*`) and path (`route`) as they are.

#### The lived-in layer (Phase 8: `SM_Life_*`, sets `main_street_life` / `curfew_life`)

`props/build_city_life.py` (propkit, ~6 s) builds thirty small pieces (`model.life.*`,
`public/assets/models/city/SM_Life_*.glb`, FBX twins in `export/unreal/props/city/`) on two 512 px
atlases it paints itself, `T_CityLife_D` (opaque: bag piles, relief crates, a mattress, a dumped
set, AC units, dishes, pigeons, meter cupboards, awnings, plywood, the ROOMS blade sign) and
`T_CityLifeCut_D` (alpha-tested cards: posters over posters, the shops' window displays, rust and
damp runs, litter, handbills, wet newspaper, oil, weeds, washing, bunting, steam grates). Wall
pieces pivot on the wall plane (front -Y), ground pieces at their base centre; `SM_Life_CableSpan`
and `SM_Life_Bunting` span a 13 m street along -Y; `SM_Life_SteamGrate` carries `SOCKET_Steam`;
`SM_Life_BladeSign` has two emit parts, `emit_steady` (R, O, M) and `emit_flicker` (the two
letters that stutter). `ui/build_window_watchers.py` paints `T_WindowWatchers_D` (256 px, 4 x 2
cells: people stood at their windows with their suits on, lit rooms). `ui/build_curfew_haunts.py` paints
`T_CurfewHaunts_D` (256 x 128, 4 cells: 1.3's haunts, the same man in a window from behind, facing,
head over, and a rider's lit screen).

`sets/city_life.py` (plain Python, no Blender) writes the two sets from the base sets' facade rows:
each facade's dressing comes from a random stream seeded by its asset and position, so a building
both sets share wears the same boards and posters in every scene; nothing solid goes within 1 m of
a walked line (every path, mark, spawn and trigger of 1_1b, 1_3, 2_2, 2_7). Run it after
`curfew_route.py` or after moving a path or mark in those scenes:

```
<blender python> art/props/build_city_life.py
<blender python> art/ui/build_window_watchers.py
python3 art/sets/city_life.py
npm run export:unreal
```

`tests/cityLife.test.ts` reruns it on a scratch copy and fails on any difference. The runtime side
is `src/scenes/blocks/cityLife.ts` (the sign's stutter, the steam, the watchers' screens).

`sets/depot_nine.py` (plain Python, no Blender) writes 2.6's Halcyon Depot 9 into sets.json set
`depot_nine` (just before `curfew_route`, which stays the file's last set) from the depot kit
(`props/build_depot_kit.py`): the hall shell, eight charging rows of three rails each (`rack_<a..h><1..3>`),
the scanner gates (`scanner_a..d`), the locker room (`locker_peter`, `peter_note`), the shipping office
(`office_door`, `office_desk`, `manifests`, `desk_lamp`), the loading bay (`bay_light`), cover (`cover_*`)
and the suit store beyond the north fence that carries the rows on into the fog; its header documents
the frame. When the depot GLBs are there it also checks that every goal is reachable from the side door.
`python3 art/sets/depot_nine.py`, then `npm run export:unreal`; `tests/depotNine.test.ts` reruns it.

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
  material, `A_<Name>_Idle` idle animation (more takes `A_<Name>_<Take>`; the citizens
  share `A_Citizen_*`). Mesh names the game relies on:
  `screen_front`, `screen_back` (the suited figure's screens: the runtime puts the
  animated static on them, see `prepareLoadedModel` in `src/assets/placeholderModels.ts`).
- **Budget:** PS1-era, under 3,000 triangles per character with its screens and optional
  parts (the people kit's `TRI_BUDGET` 2,990; see "People kit"); one atlas and one material
  per character (screens and optional parts add their slots). Silhouettes faceted on purpose: 16 sides round the coat, 8-10 on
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
  colour; multiply it in the Unreal material). Every shipped character texture is
  256 px. Leah and the people kit's characters paint a **512 px source** (in
  `textures/hires/`): the body at 256 px doubled with nearest sampling, the head, hair
  shell, ears and eyelids at twice that density (`paint_hi`, `paint_face`); the shipped
  256 px file is its box-filtered copy. UVs are in the 256-px region layout (normalised).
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
  shows as a dark-red mouth when the jaw turns open (`JAW_OPEN_DEG` 7; the slot faces take the lips' welded normal so an overhead light never leaves it a black crescent). Idles never key the jaw;
  the runtime drives it (`talk`, `lipFlap` in `src/assets/modelAnimation.ts`); in Unreal,
  drive the bone from a curve or Control Rig.
- **Optional parts are separate meshes with their own material slot** so a scene can hide
  them: Peter's `suit` (housings and webbing, `M_Peter_Suit`; hide the screens with it) and
  `badge` (the Depot 9 lanyard and clip, `M_Peter_Badge`), Dana's `apron` (`M_Dana_Apron`).
  All share the character's atlas.
- **Dimmed screens** (the kids' 0.45, Leah's 0.3, the citizens' 0.6) carry the custom property `screenGain` (a glTF node extra ->
  `userData.screenGain`): `prepareLoadedModel` dims their static by it and gives a dimmed
  screen no halo or glint. Stickers are painted into the atlas (stars, a dinosaur, a sun,
  hearts) and placed as small octagon decals on the housings.
- **Budgets (tris, totals with screens and optional parts; the build logs print them as
  `[<Name>] triangles: ...`):** SuitedFigure 2,916; Leah 2,992 (body 2,454, suit 490,
  screens 48); Peter 2,969 (body 2,244, suit 548, badge 129, screens 48); Dana 2,977 (apron
  416); Milo 2,977; June 2,966; Okoye 2,974; OkoyeYoung 2,969; Father 2,972; Mother 2,720;
  LeahYoung 2,657; Citizen A 2,981, B 2,951, C 2,969. The kids keep the adults' feature
  set (split thumb, jaw, lids, stickered suit).
- **Leah's hair** is a dark, low-saturation brown (`#362e2b` family) so it stays brown under
  the warm sodium rim and reads dark ash in cold light (it shifted orange before).
- **Idle:** `A_SuitedFigure_Idle` (12 s loop: a 6 s breath of a fraction of a degree,
  the head held cocked, one slow extra tilt from the neck; the `head` bone is not keyed:
  the game turns it) and `A_Leah_Idle` (8 s loop: a 4 s breath through chest and
  shoulders, weight drifting foot to foot over 8 s with the feet planted, the head bowed
  and settling, two blinks at 1.6 s and 5.3 s: shut in 0.1 s, held 0.05 s, open over
  0.17 s; the elbows are authored soft, ~14 degrees, so the arms never hang dead
  straight). 30 fps keys (Leah every frame, for the blinks).

## Generated models (the soul eater)

SK_SoulEater's body is generated: an open text-to-image model drew four concepts, the scariest
(pale, ribbed, arms past the knees) was matted and turned into a raw mesh by an open
image-to-3D model on CPU, and `build_soul_eater.py` fits that mesh to the eater's existing rig
(`lib/meshfit.py`: landmark joints in `source/ai/soul_eater_body.json`, skinned and posed onto the
rest bones, cut flat across the neck and at the wrists, capped, symmetrised, decimated to the
budget, unwrapped, the concept projected onto it for colour, then darkened and mottled: its relief
pushed, the joints and the gaps between the ribs sunk near-black, bruise-grey with nicotine and
violet mottling from one 3D noise shared with the head, wet glints painted on the crests, since the
game's material is diffuse only). The head is not generated: `build_soul_eater.py` sculpts it
(`build_head`, a 500-triangle loft displaced by `head_disp`: a gaunt, lopsided, eyeless skull,
sunken cheeks, lumps; the seam down the face a fanged mouth with a cold light deep in it) and paints
it from the same function at texel scale (`paint_head`: creases, veins, pores, the mouth's teeth;
the seam's strip gets ~5x the texels, `HEAD_U_AT`). `fit_maw_under` keeps the closed maw under the
sunken face and fails the build if any of it breaks the skin. Models, revisions, licences
(all allow commercial use), prompts, seeds and settings are in `source/ai/README.md`; the
generation scripts as run are in `source/ai/tools/` (not part of any build). The raw scan is
committed and never edited by hand; to change the body's fit edit the JSON, to change the
body regenerate and re-pick the joints. The export is deterministic like every other one.

## Placeholder audio

Every sound without a real file is a seeded procedural synth (`src/audio/foley.ts` for the
foley and beds, built on `src/audio/dsp.ts`: modal resonators struck by contact pulses,
stick-slip friction for creaks and hinges, Minnaert bubbles for drops, FM chirps for
birds, a glottal source through child formants for the giggle; seamless loops with a
correlation-matched crossfade, every bed a different length so none realign). Each is
levelled to the K-weighted loudness of the placeholder it replaced (`FOLEY_LEVELS`), so
the mix did not move. One-shots carry `vary` in `assets.json` (per-play rate and gain).

```
npm run audio:placeholders            # the redesigned set -> art/audio/placeholders/<asset id>.wav
npm run audio:placeholders -- --all   # every synth-backed asset
npm run audio:placeholders -- --list  # only list.json (id, synth, loop, seconds, LUFS M/S, peak, sha1)
npm run audio:placeholders -- --check # re-render and compare with list.json
```

The WAVs are 48 kHz mono 16-bit (about 33 MB for the full set, so gitignored; `list.json`
is committed). They are stand-ins for Unreal (`SW_<asset id>`) and a reference for the
sound designer: a real recording replaces one by setting the asset's `src`, levelled to
the same LUFS (see the loudness table in CLAUDE.md, Audio).

## Recorded sounds and music

```
npm run audio:placeholders -- --all      # the synths, for length and loudness (then: git checkout art/audio/placeholders/list.json)
python tools/sfx/build.py [asset id ...] # recipes.py -> public/assets/audio/sfx/<asset id>.ogg, tools/sfx/sources.json
python tools/sfx/music.py                # the four music loops
```

Needs numpy, scipy, pyloudnorm and ffmpeg; `$SFX_CACHE` keeps the downloaded clips. Every source is a CC0 1.0 recording of
FSD50K (Freesound): no fee and no credit owed, but `sources.json` lists each one and who recorded it. For Unreal, import the
.ogg files as Sound Waves (DT_Sounds names them); re-render WAVs from the scripts if 48 kHz WAV sources are wanted.

## Voices (generated)

Every spoken line of `src/data/dialogue.json` is voiced by an open-source, emotive text-to-speech
model run offline: **Chatterbox TTS** (Resemble AI, `ResembleAI/chatterbox` at the revision pinned in
`tools/voices/voices.json`, package `chatterbox-tts` 0.1.7; MIT licence for code and weights, so
the audio may ship in a commercial game; every take carries Resemble's inaudible Perth watermark).
It replaced Kokoro-82M in Phase 8 (the owner: "the AI voices have no emotion"): Chatterbox clones a
character from a short reference clip and takes an emotion intensity per line. They stand in for
recorded performances. The cast is data, `tools/voices/voices.json`:

- `speakers`: each character's reference clip (`tools/voices/ref/<ref>.flac`) and resting emotion:
  `exaggeration` (0.25 flat .. 2 theatrical; 0.5 neutral), `cfg` (guidance: lower is slower and
  freer), `temperature`, `pitch` (semitones, resampled with the pace given back: young Leah), `tempo`,
  `gainDb`, `seed`.
- `styles`: matched on a line's `direction` (whispered lines are cloned from Leah's whispered clip).
- `lines`: one line's performance note (the father's barked "Closet. Now.", the mother's goodbye),
  any speaker key, and `say`: the same words with other punctuation to steer the delivery (the
  generator and `tests/voiceFiles.test.ts` refuse a `say` whose words differ from the script).

The reference clips are each character's old Kokoro takes (so everyone keeps the voice they had),
joined to about 12 s by `tools/voices/refs.py` from the commit that still had them.

```
python3.11 -m venv .venv-voices && .venv-voices/bin/pip install -r tools/voices/requirements.txt
.venv-voices/bin/python tools/voices/generate.py              # every missing or stale line
.venv-voices/bin/python tools/voices/generate.py --list       # the plan: line, clip, emotion, words
.venv-voices/bin/python tools/voices/generate.py --check      # exit 1 on a missing or stale line
.venv-voices/bin/python tools/voices/generate.py --prefix p1_ --force   # one scene again
.venv-voices/bin/python tools/voices/measure.py --prefix p1_  # the delivery in numbers, new vs Kokoro
```

It needs `ffmpeg` on the PATH and, the first time, Chatterbox's weights (~3 GB) and Whisper
medium.en (~1.5 GB, MIT) from huggingface.co at the pinned revisions. On a 4-core CPU a line takes
about six seconds per second of speech (`threads` in voices.json, `VOICES_THREADS` to override; a
different thread count can change a take). The model samples, so a take is fixed by its seed.
Generative speech can drop, repeat or invent words: every take is transcribed by Whisper and
compared with the script word for word (names folded through `verify.aliases`); a take with any
word error is made again with the next seed (up to `verify.tries`), and list.json keeps what was
heard and the errors; `tests/voiceFiles.test.ts` fails on a shipped take with a word error. A line
with an authored `duration` is played faster (ffmpeg atempo, at most `fit.maxSpeedUp`) when it would
overrun it. Per line it writes `public/assets/audio/voice/<line id>.ogg` (mono Vorbis, ~50 kbps; the
build picks it up by name), `art/audio/voice/<line id>.wav` (48 kHz 16-bit mono, the Unreal source:
`SW_<line id>`, planned by `tools/unreal-import/dl_plan.py` when present) and a row in
`art/audio/voice/list.json` (clip, emotion, seed, tries, tempo, what Whisper heard, word errors,
length, LUFS, peak, a hash of the words). `tests/voiceFiles.test.ts` also fails when a spoken line
has no file, a file has no line, or a line's words changed since its file was made. The WAVs are
gitignored, like the placeholder WAVs: the Ogg files and list.json are committed, and a run of the
generator makes any missing WAV again (a different take unless the seed and threads match). Files
are levelled to -15 LUFS integrated under a -3 dBFS look-ahead limiter: the dialogue anchor
(-17 LUFS) at the output through the default voice bus and master. A line said quietly keeps its
`volume` in dialogue.json. A recorded line replaces a generated one by taking its file names.

`measure.py` puts the delivery into numbers, since nobody on the pipeline can listen: pitch median
and range (semitones, 10th-90th percentile), loudness movement, words per second, a speech-emotion
recogniser's verdict (superb/wav2vec2-base-superb-er, Apache-2.0; rough) and the identity: the voice
encoder's cosine similarity of the take to the character's clip.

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
nothing embedded (textures are imported separately from `art/textures/`; the FBX references each
atlas by a path relative to the FBX into `art/textures/`, `charkit.fbx_texture_paths`, so it resolves in
any checkout and its bytes do not depend on where it was exported).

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
