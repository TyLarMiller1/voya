"""
Preview renders of a built character (.blend under art/source/):

    <blender python> art/render_previews.py -- blend=art/source/SK_SuitedFigure.blend out=art/previews/SK_SuitedFigure [z=1.0] [dist=3.6] [res=320x240]

Writes <out>_{front,threequarter,side,back}.png (flat studio light, frame 0 of the idle).
"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'lib'))

import bpy  # noqa: E402
import charkit as ck  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
flags, kv = ck.parse_args(sys.argv)
bpy.ops.wm.open_mainfile(filepath=os.path.join(ROOT, kv['blend']))
bpy.context.scene.frame_set(int(kv.get('frame', 0)))
w, h = (int(v) for v in kv.get('res', '320x240').split('x'))
views = None
if 'views' in kv:
    views = [(f'v{a}', float(a)) for a in kv['views'].split(',')]
ck.render_turnaround(float(kv.get('z', 1.0)), 1.9, os.path.join(ROOT, kv['out']), dist=float(kv.get('dist', 3.6)), res=(w, h), views=views)
