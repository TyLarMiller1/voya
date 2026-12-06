"""
Preview renders of a built static prop (its web GLB, so what the game loads is what is shown):

    <blender python> art/props/render_prop_preview.py -- glb=public/assets/models/city/SM_Bus_Burned.glb out=art/previews/SM_Bus_Burned [z=1.4] [dist=15] [res=320x240] [views=30,90,150,215]

Writes <out>_v<deg>.png (or the named turnaround: front/threequarter/side/back when `views` is
absent). Textures are sampled nearest, like the game; collision (UCX_) and sockets are hidden.
The prop's front faces -Y in Blender, as the kit authors it (the glTF import turns the file's
Y-up back to Blender's Z-up).
"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'lib'))

import bpy  # noqa: E402
import charkit as ck  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
flags, kv = ck.parse_args(sys.argv)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, kv['glb']))
for ob in list(bpy.context.scene.objects):
    if ob.name.startswith('UCX_') or ob.type == 'EMPTY':
        ob.hide_render = True
for mat in bpy.data.materials:
    if mat.use_nodes:
        for n in mat.node_tree.nodes:
            if n.type == 'TEX_IMAGE':
                n.interpolation = 'Closest'
# a soft overcast fill on top of the turnaround's key and rim, so a dark prop still reads
sun = bpy.data.objects.new('Fill', bpy.data.lights.new('Fill', 'SUN'))
sun.data.energy = float(kv.get('fill', 1.5))
sun.rotation_euler = (0.7, 0.2, 0.6)
bpy.context.scene.collection.objects.link(sun)
w, h = (int(v) for v in kv.get('res', '320x240').split('x'))
views = None
if 'views' in kv:
    views = [(f'v{a}', float(a)) for a in kv['views'].split(',')]
ck.render_turnaround(float(kv.get('z', 1.0)), 1.9, os.path.join(ROOT, kv['out']), dist=float(kv.get('dist', 6.0)), res=(w, h), views=views)
