"""
DISTORTED LIGHT -> Unreal Engine 5: one-shot importer. Run INSIDE the Unreal Editor.

    py "<repo>/tools/unreal-import/import_all.py" --repo "<repo>"
    (Output Log, Python console; or Tools > Execute Python Script and edit REPO below)

Options: --only textures,materials,static,skeletal,sounds,tables,levels   (default: everything)
         --rebuild-materials   rebuild the master materials even if they exist

Needs: the Python Editor Script Plugin (and Editor Scripting Utilities on UE < 5.1) enabled,
and, for the DataTables, the DistortedLightData plugin compiled into the project
(copy tools/unreal-import/DistortedLightData into <Project>/Plugins, then build).
Everything lands under /Game/DistortedLight. Safe to re-run: imports replace, material
instances and tables are updated in place, generated level actors are rebuilt.

What it does, in order (the plan comes from dl_plan.py, which the web repo tests):
 1 textures   art/textures/T_*_D.png -> Textures/, Nearest, no mips, UI2D compression, sRGB
 2 materials  M_DL_PS1 / M_DL_PS1_Masked (BaseColor = texture x tint x vertex colour, emissive),
              M_DL_ScreenStatic (the suits' 15 Hz static), M_DL_PS1Post (a placeholder post
              pass: it still builds the pre-Phase 8 320x240 / 15-bit dither picture, which the
              demo no longer has; replace it with the pass in docs/UNREAL_HANDOFF.md, "The look
              (Phase 8: late-PS2 / early-PS3)"); one MI_ per GLB material slot
 3 static     SM_*.fbx -> Props/, Props/City/, Sets/<Set>/; UCX_ collision kept; MIs assigned
 4 skeletal   SK_*.fbx -> Characters/<Name>/ with their A_<Name>_<Take> animations
 5 sounds     DT_Sounds -> Audio/<Bus>/SW_*, Sound Classes SC_*; loops flagged
 6 tables     DT_*.json -> Data/DT_* (row structs /Script/DistortedLightData.DL<Table>Row)
 7 levels     Maps/Sets/L_Set_<set>: every DT_SetPlacements row as a StaticMeshActor,
              the set's DT_Lights, an unbound PostProcessVolume with that post pass
A report is written to <Project>/Saved/DistortedLightImport/report.json.
"""

import argparse
import json
import os
import sys
import traceback

import unreal

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import dl_plan  # noqa: E402

REPO = ""  # set here if you cannot pass --repo

AT = unreal.AssetToolsHelpers.get_asset_tools()
EAL = unreal.EditorAssetLibrary
MEL = unreal.MaterialEditingLibrary
MAT_FOLDER = dl_plan.GAME_ROOT + "/Materials"
REPORT = {"imported": {}, "errors": [], "warnings": []}


def log(msg):
    unreal.log("[DistortedLight] " + msg)


def warn(msg):
    REPORT["warnings"].append(msg)
    unreal.log_warning("[DistortedLight] " + msg)


def error(msg):
    REPORT["errors"].append(msg)
    unreal.log_error("[DistortedLight] " + msg)


def count(kind, n=1):
    REPORT["imported"][kind] = REPORT["imported"].get(kind, 0) + n


def step(fn):
    """Each item is its own try: one bad file never stops the rest."""

    def wrapped(*a, **k):
        try:
            return fn(*a, **k)
        except Exception as e:  # noqa: BLE001
            error(f"{fn.__name__}{a[:1]}: {e}\n{traceback.format_exc()}")
            return None

    return wrapped


def console(cmd):
    unreal.SystemLibrary.execute_console_command(None, cmd)


def set_props(obj, **props):
    for k, v in props.items():
        try:
            obj.set_editor_property(k, v)
        except Exception as e:  # noqa: BLE001
            warn(f"{obj.get_name()}: could not set {k}: {e}")


def enum(owner, *names):
    """First enum value that exists in this engine version (names moved between releases)."""
    for n in names:
        if hasattr(owner, n):
            return getattr(owner, n)
    return None


def load(path):
    return EAL.load_asset(path) if EAL.does_asset_exist(path) else None


def must_load(path):
    obj = EAL.load_asset(path)
    if obj is None:
        raise RuntimeError(f"{path} is not there after its import")
    return obj


def run_import(filename, folder, name, options=None):
    task = unreal.AssetImportTask()
    set_props(
        task,
        filename=filename,
        destination_path=folder,
        destination_name=name,
        automated=True,
        replace_existing=True,
        save=True,
    )
    if options is not None:
        task.set_editor_property("options", options)
    AT.import_asset_tasks([task])
    paths = list(task.get_editor_property("imported_object_paths") or [])
    if not paths:
        raise RuntimeError(f"nothing imported from {filename}")
    return paths


# ---------------------------------------------------------------- 1 textures
@step
def import_texture(repo, t):
    run_import(os.path.join(repo, t["png"]), t["folder"], t["name"])
    tex = must_load(f"{t['folder']}/{t['name']}")
    set_props(
        tex,
        filter=unreal.TextureFilter.TF_NEAREST,
        mip_gen_settings=unreal.TextureMipGenSettings.TMGS_NO_MIPMAPS,
        compression_settings=unreal.TextureCompressionSettings.TC_EDITOR_ICON,
        lod_group=unreal.TextureGroup.TEXTUREGROUP_PIXELS2D,
        srgb=True,
    )
    EAL.save_loaded_asset(tex)
    count("textures")


# ---------------------------------------------------------------- 2 materials
def expr(mat, cls, x, y):
    return MEL.create_material_expression(mat, cls, x, y)


def scalar(mat, name, value, x, y):
    e = expr(mat, unreal.MaterialExpressionScalarParameter, x, y)
    set_props(e, parameter_name=name, default_value=value)
    return e


def vector(mat, name, rgb, x, y):
    e = expr(mat, unreal.MaterialExpressionVectorParameter, x, y)
    set_props(e, parameter_name=name, default_value=unreal.LinearColor(rgb[0], rgb[1], rgb[2], 1.0))
    return e


def custom(mat, code, inputs, out_type, x, y, desc):
    e = expr(mat, unreal.MaterialExpressionCustom, x, y)
    ins = []
    for n in inputs:
        ci = unreal.CustomInput()
        ci.set_editor_property("input_name", n)
        ins.append(ci)
    set_props(e, code=code, inputs=ins, output_type=out_type, description=desc)
    return e


def new_material(name, rebuild):
    path = f"{MAT_FOLDER}/{name}"
    if EAL.does_asset_exist(path):
        if not rebuild:
            return None
        EAL.delete_asset(path)
    return AT.create_asset(name, MAT_FOLDER, unreal.Material, unreal.MaterialFactoryNew())


def white_texture():
    return unreal.load_asset("/Engine/EngineResources/WhiteSquareTexture")


@step
def build_master(name, masked, rebuild):
    mat = new_material(name, rebuild)
    if mat is None:
        return
    white = white_texture()
    tex = expr(mat, unreal.MaterialExpressionTextureSampleParameter2D, -900, -200)
    set_props(tex, parameter_name="BaseTexture", texture=white)
    tint = vector(mat, "Tint", (1, 1, 1), -900, 60)
    vc = expr(mat, unreal.MaterialExpressionVertexColor, -900, 260)
    one = expr(mat, unreal.MaterialExpressionConstant3Vector, -900, 420)
    set_props(one, constant=unreal.LinearColor(1, 1, 1, 1))
    vca = scalar(mat, "VertexColorAmount", 1.0, -900, 520)
    lerp = expr(mat, unreal.MaterialExpressionLinearInterpolate, -600, 300)
    MEL.connect_material_expressions(one, "", lerp, "A")
    MEL.connect_material_expressions(vc, "", lerp, "B")
    MEL.connect_material_expressions(vca, "", lerp, "Alpha")
    m1 = expr(mat, unreal.MaterialExpressionMultiply, -500, -100)
    MEL.connect_material_expressions(tex, "RGB", m1, "A")
    MEL.connect_material_expressions(tint, "", m1, "B")
    m2 = expr(mat, unreal.MaterialExpressionMultiply, -300, 0)
    MEL.connect_material_expressions(m1, "", m2, "A")
    MEL.connect_material_expressions(lerp, "", m2, "B")
    MEL.connect_material_property(m2, "", unreal.MaterialProperty.MP_BASE_COLOR)
    rough = expr(mat, unreal.MaterialExpressionConstant, -300, 200)
    set_props(rough, r=1.0)
    MEL.connect_material_property(rough, "", unreal.MaterialProperty.MP_ROUGHNESS)
    spec = expr(mat, unreal.MaterialExpressionConstant, -300, 280)
    set_props(spec, r=0.0)
    MEL.connect_material_property(spec, "", unreal.MaterialProperty.MP_SPECULAR)
    etex = expr(mat, unreal.MaterialExpressionTextureSampleParameter2D, -900, 700)
    set_props(etex, parameter_name="EmissiveTexture", texture=white)
    ecol = vector(mat, "EmissiveColor", (0, 0, 0), -900, 950)
    em = expr(mat, unreal.MaterialExpressionMultiply, -500, 750)
    MEL.connect_material_expressions(etex, "RGB", em, "A")
    MEL.connect_material_expressions(ecol, "", em, "B")
    MEL.connect_material_property(em, "", unreal.MaterialProperty.MP_EMISSIVE_COLOR)
    if masked:
        set_props(mat, blend_mode=unreal.BlendMode.BLEND_MASKED, two_sided=True, opacity_mask_clip_value=0.5)
        MEL.connect_material_property(tex, "A", unreal.MaterialProperty.MP_OPACITY_MASK)
    MEL.recompile_material(mat)
    EAL.save_loaded_asset(mat)
    count("master materials")


SCREEN_HLSL = """
float2 c = floor(UV * Cells);
float t = floor(Time * Rate);
float n = frac(sin(dot(c + t * float2(17.13, 3.71), float2(12.9898, 78.233))) * 43758.5453);
return (n * 0.85 + 0.15) * Gain * Tint;
"""


@step
def build_screen(rebuild):
    """The suits' screens: blocky TV static refreshed 15 times a second (web: 15 Hz cells)."""
    mat = new_material("M_DL_ScreenStatic", rebuild)
    if mat is None:
        return
    set_props(mat, shading_model=unreal.MaterialShadingModel.MSM_UNLIT)
    uv = expr(mat, unreal.MaterialExpressionTextureCoordinate, -900, 0)
    tm = expr(mat, unreal.MaterialExpressionTime, -900, 100)
    cells = scalar(mat, "Cells", 24.0, -900, 200)
    rate = scalar(mat, "Rate", 15.0, -900, 300)
    gain = scalar(mat, "Gain", 1.2, -900, 400)
    tint = vector(mat, "Tint", (0.85, 0.9, 1.0), -900, 500)
    c = custom(
        mat, SCREEN_HLSL, ["UV", "Time", "Cells", "Rate", "Gain", "Tint"],
        unreal.CustomMaterialOutputType.CMOT_FLOAT3, -500, 200, "TV static",
    )
    for src, name in ((uv, "UV"), (tm, "Time"), (cells, "Cells"), (rate, "Rate"), (gain, "Gain"), (tint, "Tint")):
        MEL.connect_material_expressions(src, "", c, name)
    MEL.connect_material_property(c, "", unreal.MaterialProperty.MP_EMISSIVE_COLOR)
    MEL.recompile_material(mat)
    EAL.save_loaded_asset(mat)
    count("master materials")


POST_HLSL = """
float2 res = float2(Width, Height);
float2 cell = floor(UV * res);
float2 suv = (cell + 0.5) / res;
float3 c = SceneTextureLookup(ViewportUVToSceneTextureUV(suv, 14), 14, false).rgb;
const float bayer[16] = { 0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5 };
int2 p = int2(fmod(cell, 4.0));
float d = (bayer[p.y * 4 + p.x] + 0.5) / 16.0 - 0.5;
c = floor(saturate(c) * 31.0 + d * Dither + 0.5) / 31.0;
float scan = 1.0 - Scanlines * fmod(cell.y, 2.0);
float g = frac(sin(dot(cell + floor(Time * 24.0) * float2(7.0, 13.0), float2(12.9898, 78.233))) * 43758.5453) - 0.5;
return c * scan + g * Grain + Unused.rgb * 0.0;
"""


@step
def build_post(rebuild):
    """A placeholder post pass, still the pre-Phase 8 picture: 320x240 cells, 15-bit colour with
    4x4 ordered dither, faint scanlines, grain at 24 Hz. The demo's look is no longer that
    (docs/UNREAL_HANDOFF.md, "The look (Phase 8: late-PS2 / early-PS3)": native resolution, no
    cells, snap, affine warp or dither; exposure -> ACES -> gamma, grade, desaturate, tape damage,
    chroma bleed, 24 Hz film grain, the suit band and static, vignette, the fade). Until it is
    rewritten, set Dither and Scanlines to 0 and Width / Height to the viewport's."""
    mat = new_material("M_DL_PS1Post", rebuild)
    if mat is None:
        return
    set_props(mat, material_domain=unreal.MaterialDomain.MD_POST_PROCESS)
    loc = enum(unreal.BlendableLocation, "BL_SCENE_COLOR_AFTER_TONEMAPPING", "BL_AFTER_TONEMAPPING")
    if loc is not None:
        set_props(mat, blendable_location=loc)
    sp = expr(mat, unreal.MaterialExpressionScreenPosition, -900, 0)
    st = expr(mat, unreal.MaterialExpressionSceneTexture, -900, 150)
    set_props(st, scene_texture_id=unreal.SceneTextureId.PPI_POST_PROCESS_INPUT0)
    tm = expr(mat, unreal.MaterialExpressionTime, -900, 300)
    params = [
        scalar(mat, "Width", 320.0, -900, 400),
        scalar(mat, "Height", 240.0, -900, 500),
        scalar(mat, "Dither", 1.0, -900, 600),
        scalar(mat, "Scanlines", 0.08, -900, 700),
        scalar(mat, "Grain", 0.035, -900, 800),
    ]
    c = custom(
        mat, POST_HLSL, ["UV", "Unused", "Time", "Width", "Height", "Dither", "Scanlines", "Grain"],
        unreal.CustomMaterialOutputType.CMOT_FLOAT3, -400, 300, "PS1 pass",
    )
    MEL.connect_material_expressions(sp, "ViewportUV", c, "UV")
    MEL.connect_material_expressions(st, "Color", c, "Unused")
    MEL.connect_material_expressions(tm, "", c, "Time")
    for e, n in zip(params, ["Width", "Height", "Dither", "Scanlines", "Grain"]):
        MEL.connect_material_expressions(e, "", c, n)
    MEL.connect_material_property(c, "", unreal.MaterialProperty.MP_EMISSIVE_COLOR)
    MEL.recompile_material(mat)
    EAL.save_loaded_asset(mat)
    count("master materials")


MI_CACHE = {}


def slot_key(s):
    return json.dumps([s["texture"], s["emissiveTexture"], s["masked"], s["tint"], s["emissive"], s["screen"]])


def mi_for_slot(owner, s):
    """One MI per material slot name; a slot name reused with other parameters gets its owner's name."""
    base = "MI_" + (s["slot"][2:] if s["slot"].startswith("M_") else s["slot"] or "Default")
    key = slot_key(s)
    taken = MI_CACHE.get(base)
    name = base if taken is None or taken[0] == key else f"{base}_{owner}"
    if name in MI_CACHE and MI_CACHE[name][0] == key:
        return MI_CACHE[name][1]
    mi = make_mi(name, s)
    MI_CACHE[name] = (key, mi)
    return mi


@step
def make_mi(name, s):
    path = f"{MAT_FOLDER}/Instances/{name}"
    mi = load(path) or AT.create_asset(
        name, f"{MAT_FOLDER}/Instances", unreal.MaterialInstanceConstant, unreal.MaterialInstanceConstantFactoryNew()
    )
    parent = "M_DL_ScreenStatic" if s["screen"] else ("M_DL_PS1_Masked" if s["masked"] else "M_DL_PS1")
    MEL.set_material_instance_parent(mi, unreal.load_asset(f"{MAT_FOLDER}/{parent}"))
    if not s["screen"]:
        if s["texture"]:
            MEL.set_material_instance_texture_parameter_value(
                mi, "BaseTexture", unreal.load_asset(f"{dl_plan.GAME_ROOT}/Textures/{s['texture']}")
            )
        t = s["tint"]
        MEL.set_material_instance_vector_parameter_value(mi, "Tint", unreal.LinearColor(t[0], t[1], t[2], 1))
        e = s["emissive"]
        if any(e):
            MEL.set_material_instance_vector_parameter_value(mi, "EmissiveColor", unreal.LinearColor(e[0], e[1], e[2], 1))
        if s["emissiveTexture"]:
            MEL.set_material_instance_texture_parameter_value(
                mi, "EmissiveTexture", unreal.load_asset(f"{dl_plan.GAME_ROOT}/Textures/{s['emissiveTexture']}")
            )
    EAL.save_loaded_asset(mi)
    count("material instances")
    return mi


# ---------------------------------------------------------------- 3/4 meshes
def fbx_options(skeletal, skeleton=None, animations=False):
    ui = unreal.FbxImportUI()
    set_props(
        ui,
        import_mesh=True,
        import_as_skeletal=skeletal,
        import_animations=animations,
        import_materials=False,
        import_textures=False,
        automated_import_should_detect_type=False,
        create_physics_asset=skeletal,
        mesh_type_to_import=unreal.FBXImportType.FBXIT_SKELETAL_MESH if skeletal else unreal.FBXImportType.FBXIT_STATIC_MESH,
    )
    if skeleton is not None:
        set_props(ui, skeleton=skeleton)
    common = dict(
        import_uniform_scale=1.0,
        convert_scene=True,
        force_front_x_axis=False,
        normal_import_method=unreal.FBXNormalImportMethod.FBXNIM_IMPORT_NORMALS,
    )
    if skeletal:
        data = ui.get_editor_property("skeletal_mesh_import_data")
        set_props(data, use_t0_as_ref_pose=False, import_morph_targets=False, **common)
        set_props(data, vertex_color_import_option=unreal.VertexColorImportOption.REPLACE)
        anim = ui.get_editor_property("anim_sequence_import_data")
        set_props(anim, convert_scene=True, force_front_x_axis=False, import_uniform_scale=1.0)
    else:
        data = ui.get_editor_property("static_mesh_import_data")
        set_props(
            data,
            combine_meshes=True,
            auto_generate_collision=False,
            generate_lightmap_u_vs=True,
            vertex_color_import_option=unreal.VertexColorImportOption.REPLACE,
            **common,
        )
    return ui


def assign_materials(asset, slots, owner, prop, mat_field):
    by_name = {s["slot"]: s for s in slots}
    mats = list(asset.get_editor_property(prop))
    for i, m in enumerate(mats):
        slot = str(m.get_editor_property("material_slot_name"))
        s = by_name.get(slot)
        if s is None and len(slots) == len(mats):
            s = slots[i]
        if s is None:
            warn(f"{owner}: slot {slot} has no material in the GLB twin")
            continue
        mi = mi_for_slot(owner, s)
        if mi is not None:
            m.set_editor_property(mat_field, mi)
    asset.set_editor_property(prop, mats)


@step
def import_static(repo, m):
    run_import(os.path.join(repo, m["fbx"]), m["folder"], m["name"], fbx_options(False))
    sm = must_load(m["path"])
    assign_materials(sm, m["slots"], m["name"], "static_materials", "material_interface")
    EAL.save_loaded_asset(sm)
    count("static meshes")


@step
def import_skeletal(repo, m):
    skeleton = None
    if m["skeletonOf"]:
        lender = m["skeletonOf"]
        skeleton = load(f"{dl_plan.GAME_ROOT}/Characters/{lender[3:]}/{lender}_Skeleton")
        if skeleton is None:
            warn(f"{m['name']}: {lender}'s skeleton not found; importing with its own")
    run_import(os.path.join(repo, m["fbx"]), m["folder"], m["name"], fbx_options(True, skeleton, animations=True))
    sk = must_load(m["path"])
    assign_materials(sk, m["slots"], m["name"], "materials", "material_interface")
    EAL.save_loaded_asset(sk)
    name_takes(m)
    count("skeletal meshes")
    count("animations", len(m["animations"]))


def name_takes(m):
    """Name every take exactly A_<Name>_<Take>. The classic importer calls them
    <Mesh>_Anim_<Take> (or <Mesh>_Anim for a file with one take). On a re-run the fresh
    import replaces the old take: references move to it, then it takes the old name."""
    fresh = []
    for p in EAL.list_assets(m["folder"], recursive=False):
        a = EAL.find_asset_data(p)
        cls = a.asset_class_path.asset_name if hasattr(a, "asset_class_path") else a.asset_class
        if str(cls) == "AnimSequence" and str(a.asset_name) not in m["animations"]:
            fresh.append((str(a.asset_name), p.split(".")[0]))
    for name, path in fresh:
        take = next((t for t in m["animations"] if name.endswith(t)), None)
        if take is None and len(m["animations"]) == 1 and len(fresh) == 1:
            take = m["animations"][0]
        if take is None:
            warn(f"{m['name']}: animation {name} matches no take of the GLB twin; left as is")
            continue
        target = f"{m['folder']}/{take}"
        if EAL.does_asset_exist(target):
            EAL.consolidate_assets(EAL.load_asset(path), [EAL.load_asset(target)])
        EAL.rename_asset(path, target)


# ---------------------------------------------------------------- 5 sounds
SOUND_CLASSES = {}


def sound_class(name):
    if not name:
        return None
    if name not in SOUND_CLASSES:
        folder = f"{dl_plan.GAME_ROOT}/Audio/Classes"
        SOUND_CLASSES[name] = load(f"{folder}/{name}") or AT.create_asset(
            name, folder, unreal.SoundClass, unreal.SoundClassFactory()
        )
    return SOUND_CLASSES[name]


@step
def import_sound(repo, s):
    if not s["present"]:
        warn(f"{s['id']}: {s['wav']} missing (npm run audio:placeholders renders the placeholders)")
        return
    run_import(os.path.join(repo, s["wav"]), s["folder"], s["name"])
    sw = must_load(f"{s['folder']}/{s['name']}")
    set_props(sw, looping=s["loop"])
    sc = sound_class(s["soundClass"])
    if sc is not None:
        set_props(sw, sound_class_object=sc)
    EAL.save_loaded_asset(sw)
    count("sounds")


# ---------------------------------------------------------------- 6 tables
def add_alpha(v):
    if isinstance(v, dict):
        out = {k: add_alpha(x) for k, x in v.items()}
        if set(v.keys()) == {"R", "G", "B"}:
            out["A"] = 1.0
        return out
    if isinstance(v, list):
        return [add_alpha(x) for x in v]
    return v


@step
def import_table(repo, t, tmp):
    struct = unreal.load_object(None, t["struct"])
    if struct is None:
        error(
            f"{t['name']}: row struct {t['struct']} not loaded. Copy tools/unreal-import/DistortedLightData "
            "into <Project>/Plugins, build the project, restart the editor, re-run with --only tables"
        )
        return
    rows = add_alpha(json.load(open(os.path.join(repo, t["json"]), encoding="utf8")))
    path = os.path.join(tmp, t["name"] + ".json")
    with open(path, "w", encoding="utf8") as f:
        json.dump(rows, f)
    dt = load(f"{t['folder']}/{t['name']}")
    if dt is None:
        factory = unreal.DataTableFactory()
        factory.set_editor_property("struct", struct)
        dt = AT.create_asset(t["name"], t["folder"], unreal.DataTable, factory)
    ok = unreal.DataTableFunctionLibrary.fill_data_table_from_json_file(dt, path, struct)
    if not ok:
        error(f"{t['name']}: the JSON did not import (see the Output Log above)")
        return
    EAL.save_loaded_asset(dt)
    count("tables")


# ---------------------------------------------------------------- 7 levels
def hex_color(h):
    h = (h or "#ffffff").lstrip("#")
    return unreal.LinearColor(int(h[0:2], 16) / 255.0, int(h[2:4], 16) / 255.0, int(h[4:6], 16) / 255.0, 1.0)


def rot(p, y, r):
    return unreal.Rotator(roll=r, pitch=p, yaw=y)


@step
def build_level(lv):
    les = unreal.get_editor_subsystem(unreal.LevelEditorSubsystem)
    eas = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
    if EAL.does_asset_exist(lv["level"]):
        les.load_level(lv["level"])
        for a in eas.get_all_level_actors():
            if "DL_Generated" in [str(t) for t in a.tags]:
                eas.destroy_actor(a)
    else:
        les.new_level(lv["level"])
    variants = sorted({a["variant"] for a in lv["actors"] if a["variant"]})
    shown_light = "night" if any(l["Variant"] == "night" for l in lv["lights"]) else ""
    if not shown_light and lv["lights"]:
        shown_light = sorted({l["Variant"] for l in lv["lights"]})[0]
    for a in lv["actors"]:
        mesh = load(a["mesh"])
        if mesh is None:
            warn(f"{lv['set']}: {a['mesh']} not imported; row {a['row']} skipped")
            continue
        x, y, z = a["location"]
        actor = eas.spawn_actor_from_object(mesh, unreal.Vector(x, y, z), rot(*a["rotation"]))
        actor.set_actor_scale3d(unreal.Vector(*a["scale"]))
        actor.set_actor_label(a["row"])
        actor.set_folder_path(f"Set/{a['variant'] or 'base'}/{a['tag'] or 'props'}")
        actor.tags = ["DL_Generated", "DL_Row:" + a["row"], "DL_Variant:" + (a["variant"] or "")]
        if not a["collide"]:
            actor.static_mesh_component.set_collision_enabled(unreal.CollisionEnabled.NO_COLLISION)
        if not a.get("castShadow", True):
            actor.static_mesh_component.set_cast_shadow(False)
        if a["variant"]:
            actor.set_is_temporarily_hidden_in_editor(True)
        count("placed actors")
    for l in lv["lights"]:
        cls = {"point": unreal.PointLight, "spot": unreal.SpotLight}.get(l["Type"])
        if cls is None:
            warn(f"{l['Name']}: light type {l['Type']} is not placed (handle it in the level: sky/ambient)")
            continue
        loc = l["Location"]
        r = l.get("Rotation") or {"Pitch": 0, "Yaw": 0, "Roll": 0}
        actor = eas.spawn_actor_from_class(cls, unreal.Vector(loc["X"], loc["Y"], loc["Z"]), rot(r["Pitch"], r["Yaw"], r["Roll"]))
        comp = actor.get_component_by_class(unreal.LocalLightComponent)
        units = enum(unreal.LightUnits, (l.get("IntensityUnits") or "Candelas").upper())
        if units is not None:
            set_props(comp, intensity_units=units)
        comp.set_intensity(float(l["IntensityUE"]))
        comp.set_light_color(hex_color(l["Color"]))
        comp.set_attenuation_radius(float(l["AttenuationRadiusCm"]))
        if l["Type"] == "spot":
            comp.set_outer_cone_angle(float(l["OuterConeAngle"]))
            comp.set_inner_cone_angle(float(l["InnerConeAngle"]))
        actor.set_actor_label(l["Name"])
        actor.set_folder_path(f"Lights/{l['Variant'] or 'base'}")
        actor.tags = ["DL_Generated", "DL_Light:" + l["Name"]]
        if l["Variant"] and l["Variant"] != shown_light:
            actor.set_is_temporarily_hidden_in_editor(True)
        count("placed lights")
    post = load(f"{MAT_FOLDER}/M_DL_PS1Post")
    if post is not None:
        ppv = eas.spawn_actor_from_class(unreal.PostProcessVolume, unreal.Vector(0, 0, 0), rot(0, 0, 0))
        ppv.set_editor_property("unbound", True)
        settings = ppv.get_editor_property("settings")
        wb = unreal.WeightedBlendable()
        wb.set_editor_property("weight", 1.0)
        wb.set_editor_property("object", post)
        blendables = unreal.WeightedBlendables()
        blendables.set_editor_property("array", [wb])
        settings.set_editor_property("weighted_blendables", blendables)
        ppv.set_editor_property("settings", settings)
        ppv.set_actor_label("PPV_PS1")
        ppv.tags = ["DL_Generated"]
    les.save_current_level()
    log(f"level {lv['level']}: {len(lv['actors'])} props, {len(lv['lights'])} lights; variants {variants or 'none'} hidden")
    count("levels")


# ---------------------------------------------------------------- main
ALL = ["textures", "materials", "static", "skeletal", "sounds", "tables", "levels"]


def main(argv):
    ap = argparse.ArgumentParser()
    ap.add_argument("--repo", default=REPO or os.path.abspath(os.path.join(HERE, "..", "..")))
    ap.add_argument("--only", default=",".join(ALL))
    ap.add_argument("--rebuild-materials", action="store_true")
    a = ap.parse_args(argv)
    repo = os.path.abspath(a.repo)
    only = [s.strip() for s in a.only.split(",") if s.strip()]
    plan = dl_plan.build_plan(repo)
    log(dl_plan.summary(plan))
    for p in plan["problems"]:
        warn("plan: " + p)
    tmp = os.path.join(unreal.Paths.project_saved_dir(), "DistortedLightImport")
    os.makedirs(tmp, exist_ok=True)

    # The classic FBX importer takes FbxImportUI options; Interchange (the default FBX path
    # in recent releases) would ignore them, so it is turned off for this run only.
    cvar = "Interchange.FeatureFlags.Import.FBX"
    try:
        was_interchange = unreal.SystemLibrary.get_console_variable_bool_value(cvar)
    except Exception:  # noqa: BLE001
        was_interchange = False
    console(f"{cvar} false")
    try:
        jobs = []
        if "textures" in only:
            jobs += [("textures", lambda t=t: import_texture(repo, t)) for t in plan["textures"]]
        if "materials" in only or "static" in only or "skeletal" in only:
            jobs += [
                ("materials", lambda: build_master("M_DL_PS1", False, a.rebuild_materials)),
                ("materials", lambda: build_master("M_DL_PS1_Masked", True, a.rebuild_materials)),
                ("materials", lambda: build_screen(a.rebuild_materials)),
                ("materials", lambda: build_post(a.rebuild_materials)),
            ]
        if "static" in only:
            jobs += [("static", lambda m=m: import_static(repo, m)) for m in plan["staticMeshes"]]
        if "skeletal" in only:
            jobs += [("skeletal", lambda m=m: import_skeletal(repo, m)) for m in plan["skeletalMeshes"]]
        if "sounds" in only:
            jobs += [("sounds", lambda s=s: import_sound(repo, s)) for s in plan["sounds"]]
        if "tables" in only:
            jobs += [("tables", lambda t=t: import_table(repo, t, tmp)) for t in plan["tables"]]
        if "levels" in only:
            jobs += [("levels", lambda lv=lv: build_level(lv)) for lv in plan["levels"]]
        with unreal.ScopedSlowTask(len(jobs), "Importing DISTORTED LIGHT") as task:
            task.make_dialog(True)
            for kind, job in jobs:
                if task.should_cancel():
                    warn("cancelled")
                    break
                task.enter_progress_frame(1, f"DISTORTED LIGHT: {kind}")
                job()
    finally:
        if was_interchange:
            console(f"{cvar} true")
    with open(os.path.join(tmp, "report.json"), "w", encoding="utf8") as f:
        json.dump(REPORT, f, indent=1)
    log(f"done: {REPORT['imported']}; {len(REPORT['warnings'])} warnings, {len(REPORT['errors'])} errors")
    log(f"report: {os.path.join(tmp, 'report.json')}")


if __name__ == "__main__":
    main(sys.argv[1:])
