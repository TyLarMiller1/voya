# DISTORTED LIGHT in Unreal Engine 5: start here

This page is for the person or the Claude session working **inside the Unreal Editor**. The browser demo
in this repository is the playable prototype and the **source of truth** for the content:
the dialogue, scenes, marks, lights, cutscenes and scares are data, the models come from Blender scripts,
and everything has already been exported in Unreal's units, axes and naming. The job in Unreal is to
import that content and rebuild the systems, not to remake the content.

Read these in this order:
1. This page: how to get everything into the editor (about 15 minutes, mostly waiting on imports).
2. [`docs/UNREAL_HANDOFF.md`](docs/UNREAL_HANDOFF.md): the map from every web system and data table to the
   Unreal feature that replaces it, with the exact behaviour to keep.
3. [`CLAUDE.md`](CLAUDE.md): the creative bar (a lost 1998 PlayStation horror disc in style, AAA in craft) and
   the rules the content follows. "Look and feel" is the bar every Unreal change is judged against too.
4. `script.md`: the script. Dialogue is word for word; it is already in `DT_Dialogue`.

## 1. Get the repository on the machine with Unreal

```
git clone https://github.com/TyLarMiller1/voya.git
cd voya
git checkout claude/video-game-demo-vklx7g
```

To play the web prototype for reference: install Node 22, then `npm ci && npm run dev` and open the URL it prints.
Add `?scene=1_3` to jump to a scene, or `?debug=1` for the overlay.

## 2. Prepare the Unreal project

- **Unreal Engine 5.3 or later.** The import script uses the editor's Python API from those releases. It has
  not been run in a live editor yet. Every step logs, and a failure in one file never stops the others, so read
  the report it writes (section 4) and fix what it names.
- **A C++ project** (Games > Blank, C++), or a Blueprint project with any C++ class added once
  (Tools > New C++ Class), plus the C++ toolchain Epic asks for (Visual Studio 2022 with "Game development with C++"
  on Windows, Xcode on Mac).
- **Plugins:** enable *Python Editor Script Plugin* (and *Editor Scripting Utilities* on 5.0). Restart.
- **The data plugin:** copy `tools/unreal-import/DistortedLightData/` into `<YourProject>/Plugins/`.
  - Then rebuild: reopen the project and accept "rebuild modules", or build from your IDE.
  - It only holds the row structs (`FDL<Table>Row`) for the 38 DataTables. Unreal cannot import a table without
    a row struct, and Blueprint structs cannot be written from a script.
  - The header is generated. Never edit it by hand: `npm run export:unreal` regenerates it.
- **Placeholder audio (optional):** the sounds are procedural placeholders. To import them as WAVs, render them
  first: `npm ci && npm run audio:placeholders`. This takes about a minute and writes 48 kHz WAVs to
  `art/audio/placeholders/` (about 30 MB, gitignored). Skip this and the sounds step only warns.
- **Voices:** a spoken line's 48 kHz WAV is `art/audio/voice/<line id>.wav` (generated speech, gitignored: run
  `tools/voices/generate.py` once to make them, see art/README.md, Voices; the committed web files are
  `public/assets/audio/voice/<line id>.ogg`). The sounds step imports the WAVs that are there as
  `Audio/Voice/SW_<line id>`.

## 3. Import everything

In the editor's Output Log, switch the input from `Cmd` to `Python` and run:

```
py "C:/path/to/voya/tools/unreal-import/import_all.py" --repo "C:/path/to/voya"
```

Or run part of it: `--only textures,materials,static,skeletal,sounds,tables,levels`.
`--rebuild-materials` rebuilds the master materials. The script is safe to re-run: imports replace the old assets,
and the material instances, tables and generated level actors are updated in place.

Everything lands under `/Game/DistortedLight`:

| Folder | What | From |
| --- | --- | --- |
| `Textures/` | 69 `T_*_D` atlases: Nearest filter, no mips, UI2D compression | `art/textures` |
| `Materials/` | `M_DL_PS1`, `M_DL_PS1_Masked`: BaseColor = texture x tint x vertex colour (baked AO), rough, no specular, emissive; `M_DL_ScreenStatic`: the suits' 15 Hz static; `M_DL_PS1Post`: the post pass | generated |
| `Materials/Instances/` | one `MI_` per material slot, parameters read from each model's GLB twin | `public/assets/models` |
| `Props/`, `Props/City/`, `Sets/Flat/` | 200 `SM_` static meshes, with their `UCX_` collision | `art/export/unreal/props`, `sets` |
| `Characters/<Name>/` | 18 `SK_` characters, skeletons, physics assets and 69 `A_<Name>_<Take>` animations (`SK_LeahHome` shares Leah's skeleton; `SK_LeahArms_Home` shares the arms') | `art/export/unreal/SK_*.fbx` |
| `Audio/<Bus>/`, `Audio/Classes/` | `SW_` waves, looping flagged, `SC_` Sound Classes | DT_Sounds + rendered WAVs |
| `Data/` | 38 DataTables `DT_*` | `art/export/unreal/data` |
| `Maps/Sets/L_Set_<set>` | 9 levels, one per set (apartment, flat, peter_home, okoye_shop, main_street, curfew_route ...): every placement as a StaticMeshActor (label = row name, tags `DL_Row:`/`DL_Variant:`), the set's lights, a PostProcessVolume with the PS1 pass | DT_SetPlacements, DT_Lights |

Inside the set levels:
- Rows that belong to one time of day or scene variant are in their own outliner folder, hidden in the editor.
- For lights, the `night` variant shows (or the first variant).

The FBX files are imported with the settings `docs/UNREAL_HANDOFF.md` gives:
- Uniform Scale 1.0, Convert Scene on, Force Front XAxis off.
- Import Normals; Vertex Color Replace; no material or texture creation.
- Characters import 168.8 cm tall (Leah), facing +Y like the Mannequin.

For this run only, the script switches the FBX path from Interchange back to the classic importer, then
switches it back.

## 4. Check the result

- The last log lines and `<YourProject>/Saved/DistortedLightImport/report.json` list counts, warnings and errors.
  - A clean run reports 69 textures, 200 static meshes, 18 skeletal meshes, 38 tables, 948 placed actors and 9 levels.
  - It also reports about 140 material instances and, if rendered, 157 sounds.
- **Tables error with "row struct not loaded":** the DistortedLightData plugin is not built. Build it, restart,
  then `--only tables`.
- Open `L_Set_apartment`. Leah's apartment should stand at the origin, with the street 8 m below the window.
- Open `Characters/Leah/SK_Leah`. She should be 168.8 cm tall, facing +Y.

## 5. What to build next (in this order)

Each line names the section of `docs/UNREAL_HANDOFF.md` that has the numbers.

1. **The look** (*The look (Phase 8: late-PS2 / early-PS3)*, *Light calibration*):
   - The demo is no longer a PS1 picture: native resolution (dynamic resolution or TSR, MSAA or TAA), no
     320x240 cells, no vertex snap, no affine UVs, no 15-bit dither. Do not add them.
   - Replace the generated `M_DL_PS1Post` (it still builds the old 320x240 / dither pass as a placeholder; set
     its `Dither` and `Scanlines` to 0 and its `Width` / `Height` to the viewport's until then) with the
     Phase 8 pass: exposure 1.7 -> ACES filmic -> gamma, the split-tone grade, `Desaturate`, tape damage and
     `ChromaBleed`, film grain at 24 Hz (0.03, display pixels), the suit band and `Static`, `Vignette` 0.55,
     the fade to tape black. Still no bloom, no motion blur, no lens effects.
   - Materials: default lit, per-pixel, textures filtered (trilinear, mips, anisotropy 8; the importer still
     sets Nearest / no mips: switch the `T_*` textures over), a Sky Light at each scene's ambient colour for
     the sky lift, the bake as vertex colour or lightmaps, linear distance fog from `DT_Scenes`.
   - Shadows: Cast Shadows only on the lights whose `DT_Lights.CastShadows` is set (one or two a scene).
   - Lock exposure (no auto-exposure), so every scene keeps the demo's levels: readable, never pitch black.
2. **The player:**
   - A Character with walk 1.7 m/s, run 4.7, crouch 1.05, stamina, head bob and breath.
   - `SK_LeahArms` / `SK_LeahArms_Home` on the camera, chosen per level by `DT_Scenes.ArmsRig`.
   - Enhanced Input with the controls table in `CLAUDE.md` (*Systems -> Unreal features*).
3. **The scene flow:**
   - One persistent level plus one streamed level per scene id (`DT_Scenes`, in `Order`). Each scene level places
     its set level from `Maps/Sets` at the frame `DT_SetFrames` gives.
   - Spawn Leah at `DT_Spawns.CapsuleLocation`.
   - Fades, autosave, and SaveGame v2 (*SceneManager*, *Saves*).
4. **Interaction, dialogue, captions and objectives** from `DT_Interactables`, `DT_Dialogue`,
   `DT_DialogueSequences`, `DT_Captions` and `DT_Objectives`. Subtitles are always on, and there are two
   channels: main and phone.
5. **Triggers and actions:** `DT_Triggers` becomes Trigger Boxes. `DT_Actions` and `DT_Conditions` are the
   typed action and condition rows.
6. **Cutscenes:** `DT_Cutscenes` and `DT_CutsceneEvents` become Level Sequences: CineCamera keys, events and
   the glide back to first person.
7. **The suit and the scares:** `DT_Scares` and `DT_ScareTargets`. There are exactly three jump scares
   (1.3, 1.7, 2.7).
8. **Audio:** Sound Classes and Submixes for the buses, speech ducking, and the threat static curve.
   The loudness targets are in `CLAUDE.md`.

## Rules that keep the two builds in step

- **Content changes happen in this repository, then flow into Unreal.** Never edit an imported DataTable,
  mesh or texture in Unreal:
  - **Data:** edit `src/data/*.json`, run `npm run export:unreal`, re-run the importer with `--only tables`.
  - **Art:** edit the Blender script under `art/`, re-run it (art/README.md), re-run the importer with
    `--only static` or `--only skeletal`.
- **Units and axes are already converted:** cm, Z up, X forward. A mesh placed from a table uses the yaw in
  the table as it is. The conversion lives only in `tools/export-unreal`.
- **Names are stable:** `SM_`, `SK_`, `T_`, `M_`, `MI_`, `A_`, `SW_`, `UCX_`, and the row ids. Blueprints should
  find rows by id, never by index.
- **Things that stay Unreal-only** go in the Unreal project: Blueprints, Level Sequences, the AnimBP, and the
  full post-process. Describe each in `docs/UNREAL_HANDOFF.md` if the web build has a counterpart.

## Known gaps in the import kit

- Not yet run in a live editor (written against the 5.3-5.5 Python API). If an editor version renamed a
  property, the step logs it and goes on.
- Re-importing a character replaces its old takes through Consolidate. If a redirector blocks the rename, run
  *Fix Up Redirectors* on `Characters/` and re-run `--only skeletal`.
- `M_DL_PS1Post` is a starting point, not the full look.
- Glows (`DT_Glows`), candles, bake emitters, dust and sound emitters are tables only. Each becomes a small
  Blueprint placed from its table (*Lighting as data*).
- Collision: static meshes keep their `UCX_` hulls, and a row with `Collide: false` has collision off in the set
  levels. Soft props (`Soft: true`) need a custom collision profile (block the pawn, never walkable).
