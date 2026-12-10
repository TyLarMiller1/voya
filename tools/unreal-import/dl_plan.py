"""
DISTORTED LIGHT -> Unreal: the import plan, computed from the repository alone.

Pure Python (no `unreal` module), so it runs anywhere and is tested by the web repo's
`npm test` (tests/unrealImport.test.ts runs `python3 tools/unreal-import/dl_plan.py --check`).
`import_all.py` (inside the Unreal Editor) executes the plan this builds.

What it lists, all paths relative to the repo:
- textures: art/textures/T_*_D.png (the shipped 64-256 px atlases; hires/ is never imported)
- static meshes: art/export/unreal/props/**, sets/** (SM_*.fbx), each with its material slots
  read from its GLB twin in public/assets/models (slot name -> texture, masked, colours)
- skeletal meshes: art/export/unreal/SK_*.fbx, the skeleton each one shares, slots as above
- sounds: DT_Sounds rows -> the WAV to import (a real .wav, else the rendered placeholder
  art/audio/placeholders/<asset id>.wav from `npm run audio:placeholders`), the SW_ name;
  and every voice line whose art/audio/voice/<line id>.wav exists (tools/voices/generate.py)
- tables: DT_*.json -> DataTable DT_* with row struct /Script/DistortedLightData.DL<Table>Row
- levels: one per set of DT_SetPlacements, each row's mesh resolved to its imported asset

Usage: python3 tools/unreal-import/dl_plan.py [--repo PATH] [--check] [--json OUT]
  --check  fail (exit 1) on anything the import could not resolve
"""

import argparse
import glob
import json
import os
import struct
import sys

GAME_ROOT = "/Game/DistortedLight"
STRUCT_MODULE = "/Script/DistortedLightData"

# Meshes that share another mesh's skeleton (same bone list; checked from the GLB skins).
SHARED_SKELETONS = {
    "SK_LeahArms_Home": "SK_LeahArms",
    "SK_LeahHome": "SK_Leah",
}


def read_glb_json(path):
    with open(path, "rb") as f:
        data = f.read()
    if data[:4] != b"glTF":
        raise ValueError(f"{path}: not a GLB")
    length = struct.unpack("<I", data[12:16])[0]
    return json.loads(data[20 : 20 + length])


def _linear(c):
    return [round(float(x), 6) for x in c[:3]]


def material_slots(glb_path):
    """Material slots of a GLB in file order: name, texture (T_ name or ''), masked, colours."""
    g = read_glb_json(glb_path)
    images = g.get("images", [])
    textures = g.get("textures", [])

    def tex_name(ref):
        if not ref:
            return ""
        src = textures[ref["index"]].get("source")
        if src is None:
            return ""
        img = images[src]
        name = img.get("name") or os.path.splitext(os.path.basename(img.get("uri", "")))[0]
        return name

    slots = []
    for m in g.get("materials", []):
        pbr = m.get("pbrMetallicRoughness", {})
        slots.append(
            {
                "slot": m.get("name", ""),
                "texture": tex_name(pbr.get("baseColorTexture")),
                "emissiveTexture": tex_name(m.get("emissiveTexture")),
                "masked": m.get("alphaMode") == "MASK",
                "cutoff": float(m.get("alphaCutoff", 0.5)),
                "tint": _linear(pbr.get("baseColorFactor", [1, 1, 1, 1])),
                "emissive": _linear(m.get("emissiveFactor", [0, 0, 0])),
                "screen": m.get("name", "") in ("M_Screen_Front", "M_Screen_Back"),
            }
        )
    joints = []
    if g.get("skins"):
        joints = [g["nodes"][i].get("name", "") for i in g["skins"][0]["joints"]]
    anims = [a.get("name", "") for a in g.get("animations", [])]
    return slots, joints, anims


def glb_for_fbx(rel_fbx):
    """art/export/unreal/<rel>.fbx -> public/assets/models/<rel>.glb (props/city ships as city)."""
    rel = rel_fbx[len("art/export/unreal/") :]
    if rel.startswith("props/city/"):
        rel = "city/" + rel[len("props/city/") :]
    return "public/assets/models/" + rel[:-4] + ".glb"


def ue_folder_for_fbx(rel_fbx):
    rel = os.path.dirname(rel_fbx[len("art/export/unreal/") :])
    if rel == "":
        return GAME_ROOT + "/Characters"
    parts = rel.split("/")
    if parts[0] == "props":
        return GAME_ROOT + "/Props" + ("/City" if parts[1:] == ["city"] else "")
    if parts[0] == "sets":
        return GAME_ROOT + "/Sets/" + "/".join(p.capitalize() for p in parts[1:])
    return GAME_ROOT + "/" + "/".join(parts)


def build_plan(repo):
    problems = []
    j = lambda *p: os.path.join(repo, *p)  # noqa: E731

    # Textures used by any slot must exist in art/textures.
    textures = sorted(
        os.path.relpath(p, repo).replace(os.sep, "/") for p in glob.glob(j("art/textures/T_*.png"))
    )
    tex_names = {os.path.splitext(os.path.basename(t))[0] for t in textures}

    def check_slots(owner, slots):
        for s in slots:
            for key in ("texture", "emissiveTexture"):
                if s[key] and s[key] not in tex_names:
                    problems.append(f"{owner}: slot {s['slot']} uses {s[key]}, not in art/textures")

    static_meshes = []
    for p in sorted(glob.glob(j("art/export/unreal/props/**/*.fbx"), recursive=True)) + sorted(
        glob.glob(j("art/export/unreal/sets/**/*.fbx"), recursive=True)
    ):
        rel = os.path.relpath(p, repo).replace(os.sep, "/")
        name = os.path.splitext(os.path.basename(rel))[0]
        glb = glb_for_fbx(rel)
        if not os.path.exists(j(glb)):
            problems.append(f"{rel}: no GLB twin at {glb}")
            slots = []
        else:
            slots, _, _ = material_slots(j(glb))
            check_slots(rel, slots)
        folder = ue_folder_for_fbx(rel)
        static_meshes.append(
            {"fbx": rel, "glb": glb, "name": name, "folder": folder, "path": f"{folder}/{name}", "slots": slots}
        )

    skeletal_meshes = []
    joints_of = {}
    for p in sorted(glob.glob(j("art/export/unreal/SK_*.fbx"))):
        rel = os.path.relpath(p, repo).replace(os.sep, "/")
        name = os.path.splitext(os.path.basename(rel))[0]
        glb = glb_for_fbx(rel)
        slots, joints, anims = material_slots(j(glb)) if os.path.exists(j(glb)) else ([], [], [])
        if not os.path.exists(j(glb)):
            problems.append(f"{rel}: no GLB twin at {glb}")
        check_slots(rel, slots)
        joints_of[name] = joints
        folder = f"{GAME_ROOT}/Characters/{name[3:]}"
        skeletal_meshes.append(
            {
                "fbx": rel,
                "glb": glb,
                "name": name,
                "folder": folder,
                "path": f"{folder}/{name}",
                "slots": slots,
                "animations": anims,
                "skeletonOf": SHARED_SKELETONS.get(name, ""),
            }
        )
    for a, b in SHARED_SKELETONS.items():
        if a in joints_of and b in joints_of and joints_of[a] != joints_of[b]:
            problems.append(f"{a} is set to share {b}'s skeleton but their bone lists differ")
    # A mesh that lends its skeleton is imported first.
    skeletal_meshes.sort(key=lambda m: (1 if m["skeletonOf"] else 0, m["name"]))

    # Sounds.
    sounds_rows = json.load(open(j("art/export/unreal/data/DT_Sounds.json"), encoding="utf8"))
    sounds = []
    for r in sounds_rows:
        src = r.get("Src") or ""
        wav = ""
        if src.lower().endswith(".wav") and os.path.exists(j("public", src)):
            wav = "public/" + src
        else:
            # A real recording sitting next to the web file as the 48 kHz WAV source.
            if src:
                cand = "public/" + os.path.splitext(src)[0] + ".wav"
                if os.path.exists(j(cand)):
                    wav = cand
            if not wav:
                wav = f"art/audio/placeholders/{r['Name']}.wav"
        bus = (r.get("Bus") or "sfx").capitalize()
        sounds.append(
            {
                "id": r["Name"],
                "wav": wav,
                "present": os.path.exists(j(wav)),
                "name": r["Wave"],
                "folder": f"{GAME_ROOT}/Audio/{bus}",
                "loop": bool(r.get("Loop")),
                "soundClass": r.get("SoundClass", ""),
            }
        )
    # Voice lines: art/audio/voice/<line id>.wav (tools/voices/generate.py, or a recording under the
    # same name) -> Audio/Voice/SW_<line id>; DT_Dialogue.Voice names its cue S_<line id>. Only the
    # lines whose WAV is there are planned: a line without one has no wave yet, which is no error.
    have = {r["Name"] for r in sounds_rows}
    for r in json.load(open(j("art/export/unreal/data/DT_Dialogue.json"), encoding="utf8")):
        wav = f"art/audio/voice/{r['Name']}.wav"
        if r.get("Type") == "sound" or f"voice.{r['Name']}" in have or not os.path.exists(j(wav)):
            continue
        sounds.append(
            {
                "id": f"voice.{r['Name']}",
                "wav": wav,
                "present": True,
                "name": f"SW_{r['Name']}",
                "folder": f"{GAME_ROOT}/Audio/Voice",
                "loop": False,
                "soundClass": "SC_Voice",
            }
        )

    # DataTables.
    tables = []
    for p in sorted(glob.glob(j("art/export/unreal/data/DT_*.json"))):
        base = os.path.splitext(os.path.basename(p))[0]
        tables.append(
            {
                "json": os.path.relpath(p, repo).replace(os.sep, "/"),
                "name": base,
                "folder": f"{GAME_ROOT}/Data",
                "struct": f"{STRUCT_MODULE}.DL{base[3:]}Row",
            }
        )

    # Levels: one per set, from DT_SetPlacements; mesh asset id -> imported static mesh.
    assets = json.load(open(j("src/data/assets.json"), encoding="utf8"))["assets"]
    by_web_path = {}
    for m in static_meshes:
        by_web_path[m["glb"][len("public/assets/") :]] = m["path"]
    placements = json.load(open(j("art/export/unreal/data/DT_SetPlacements.json"), encoding="utf8"))
    levels = {}
    for r in placements:
        a = assets.get(r["Asset"])
        src = (a or {}).get("src") or ""
        mesh = by_web_path.get(src, "")
        if not mesh:
            problems.append(f"DT_SetPlacements {r['Name']}: asset {r['Asset']} ({src or 'no src'}) has no imported mesh")
            continue
        lv = levels.setdefault(
            r["Set"],
            {"set": r["Set"], "level": f"{GAME_ROOT}/Maps/Sets/L_Set_{r['Set']}", "frame": r["SetFrame"], "actors": [], "lights": []},
        )
        lv["actors"].append(
            {
                "row": r["Name"],
                "mesh": mesh,
                "location": [r["Location"]["X"], r["Location"]["Y"], r["Location"]["Z"]],
                "rotation": [r["Rotation"]["Pitch"], r["Rotation"]["Yaw"], r["Rotation"]["Roll"]],
                "scale": [r["Scale"]["X"], r["Scale"]["Y"], r["Scale"]["Z"]],
                "variant": r.get("Variant", ""),
                "tag": r.get("Tag", ""),
                "collide": bool(r.get("Collide", True)),
                "castShadow": bool(r.get("CastShadow", True)),
            }
        )
    lights = json.load(open(j("art/export/unreal/data/DT_Lights.json"), encoding="utf8"))
    for r in lights:
        if r["OwnerKind"] == "set" and r["Owner"] in levels:
            levels[r["Owner"]]["lights"].append(r)

    return {
        "gameRoot": GAME_ROOT,
        "textures": [
            {"png": t, "name": os.path.splitext(os.path.basename(t))[0], "folder": GAME_ROOT + "/Textures"}
            for t in textures
        ],
        "staticMeshes": static_meshes,
        "skeletalMeshes": skeletal_meshes,
        "sounds": sounds,
        "tables": tables,
        "levels": sorted(levels.values(), key=lambda l: l["set"]),
        "problems": problems,
    }


def summary(plan):
    missing_audio = sum(1 for s in plan["sounds"] if not s["present"])
    return (
        f"textures {len(plan['textures'])}, static meshes {len(plan['staticMeshes'])}, "
        f"skeletal meshes {len(plan['skeletalMeshes'])}, sounds {len(plan['sounds'])} "
        f"({missing_audio} WAVs not rendered yet: npm run audio:placeholders), "
        f"tables {len(plan['tables'])}, set levels {len(plan['levels'])} "
        f"({sum(len(l['actors']) for l in plan['levels'])} actors), problems {len(plan['problems'])}"
    )


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--repo", default=os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
    ap.add_argument("--check", action="store_true")
    ap.add_argument("--json")
    a = ap.parse_args()
    plan = build_plan(os.path.abspath(a.repo))
    if a.json:
        with open(a.json, "w", encoding="utf8") as f:
            json.dump(plan, f, indent=1)
    print(summary(plan))
    for p in plan["problems"]:
        print("PROBLEM:", p)
    if a.check and plan["problems"]:
        sys.exit(1)


if __name__ == "__main__":
    main()
