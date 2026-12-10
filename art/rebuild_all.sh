#!/usr/bin/env bash
# Rebuild every model from its Blender script (characters, props, sets), as CI's `art-rebuild`
# job does, then check the tree: with unchanged sources every GLB, FBX and shared texture comes
# out byte for byte the committed one (the exports are deterministic) and
# art/export/sources.json is unchanged (art/lib/sourcestamp.py restamps each output).
#
#   BLENDER_PY=<python with the bpy module> art/rebuild_all.sh        # default: python3
#
# The bpy module: `pip install bpy==5.3.0 numpy zstandard` on Python 3.13 (the version the
# committed exports were made with). `blender -b -P <script> -- <args>` works the same per script.
# Node too: every export's last step packs the GLB (art/lib/glbkit.py -> tools/glb-pack/pack.mjs,
# meshopt compression with the pinned encoder), so run `npm ci` first.
# The .blend files under art/source are rewritten too; Blender's save is not byte-stable, so the
# check ignores them (restore them with `git checkout -- art/source` if nothing changed).
set -euo pipefail
cd "$(dirname "$0")/.."
PY="${BLENDER_PY:-python3}"
run() {
  echo "== $*"
  "$PY" "$@" > /tmp/art-rebuild.log 2>&1 || { tail -40 /tmp/art-rebuild.log; echo "FAILED: $*"; exit 1; }
  grep '\[sourcestamp\]' /tmp/art-rebuild.log || true
}
run art/build_suited_figure.py -- no-previews
run art/build_soul_eater.py -- no-previews
run art/build_leah.py -- no-previews
run art/build_leah_home.py -- no-previews
run art/build_peter.py -- no-previews
run art/build_dana.py -- no-previews
run art/build_milo.py -- no-previews
run art/build_june.py -- no-previews
run art/build_citizens.py -- no-previews
run art/build_okoye.py -- no-previews
run art/build_okoye.py -- young no-previews
run art/build_parents.py -- father no-previews
run art/build_parents.py -- mother no-previews
run art/build_leah_young.py -- no-previews
run art/build_fp_arms.py -- rig=adult no-previews
run art/build_fp_arms.py -- rig=home no-previews
run art/build_fp_arms.py -- rig=young no-previews
for f in art/props/build_*.py; do run "$f"; done
run art/sets/build_flat.py
echo "rebuilt; checking the exports against the committed ones"
node tools/art-sources/index.mjs
