# guns3d.py name [scale]: the parts of a soaker, built and lit in Blender (Cycles) through the same camera as the owner's photograph
# of the red gun (found by fit.py), written with see-through surroundings to g3/<name>.png. guns.py puts them on the photograph.
import bpy, sys, math, random, glob; from mathutils import Vector, Matrix
name = sys.argv[1]; sc = float(sys.argv[2]) if len(sys.argv) > 2 else 1; random.seed(4)
bpy.ops.wm.read_factory_settings(use_empty=True); S = bpy.context.scene; S.render.engine = 'CYCLES'; S.cycles.samples = 96; S.cycles.use_denoising = True; S.render.film_transparent = True; S.render.resolution_x = 1008; S.render.resolution_y = 512; S.render.resolution_percentage = int(100 * sc); S.view_settings.view_transform = 'AgX' if name in () else 'Standard'; S.render.threads_mode = 'FIXED'; S.render.threads = 4; S.cycles.max_bounces = 10; S.cycles.transparent_max_bounces = 12
F, D, H, A, CY = 984.486, 4.817, 2.381, .3, 222.756
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); S.collection.objects.link(cam); S.camera = cam; cam.data.sensor_width = 36; cam.data.lens = F / 1008 * 36; cam.data.shift_y = -(256 - CY) / 1008; cam.location = (0, -D, H); cam.rotation_euler = (math.pi / 2 - A, 0, 0)
G = bpy.data.objects.new('gun', None); S.collection.objects.link(G); G.location = (0, -.246, 1.15); G.rotation_euler = (.033, 0, 0) # x right, y away, z up; the photographed body is x +-.2545, y 0..1.88, z -.392..0
W = bpy.data.worlds.new('w'); S.world = W; W.use_nodes = True; N = W.node_tree; e = N.nodes.new('ShaderNodeTexEnvironment'); hd = [f for f in glob.glob(bpy.utils.resource_path('LOCAL') + '/datafiles/studiolights/world/*.exr')]; e.image = bpy.data.images.load(next(f for f in hd if 'interior' in f)); N.links.new(e.outputs[0], N.nodes['Background'].inputs[0]); N.nodes['Background'].inputs[1].default_value = .75
def area(loc, size, power, col=(1, 1, 1)): L = bpy.data.lights.new('a', 'AREA'); L.size = size; L.energy = power; L.color = col; o = bpy.data.objects.new('a', L); S.collection.objects.link(o); o.location = loc; o.rotation_euler = (Vector((0, .5, .9)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
area((-2.2, -1.2, 4.2), 1.6, 130); area((2.6, 2.4, 3.4), 1.2, 60, (1, .95, .88))
def mat(n, col, rough=.35, metal=0, coat=0, bump=0, scale=40, wear=None, trans=0, ior=1.45, dirt=0):
    m = bpy.data.materials.new(n); m.use_nodes = True; t = m.node_tree; b = t.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*col, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal; b.inputs['Coat Weight'].default_value = coat; b.inputs['Transmission Weight'].default_value = trans; b.inputs['IOR'].default_value = ior
    co = t.nodes.new('ShaderNodeTexCoord')
    def noise(s, d=6): x = t.nodes.new('ShaderNodeTexNoise'); x.inputs['Scale'].default_value = s; x.inputs['Detail'].default_value = d; t.links.new(co.outputs['Object'], x.inputs['Vector']); return x
    if not trans: r = t.nodes.new('ShaderNodeMapRange'); r.inputs['To Min'].default_value = rough * .65; r.inputs['To Max'].default_value = min(1, rough * 1.5); t.links.new(noise(7).outputs['Fac'], r.inputs['Value']); t.links.new(r.outputs[0], b.inputs['Roughness'])
    if bump: q = t.nodes.new('ShaderNodeBump'); q.inputs['Strength'].default_value = bump; q.inputs['Distance'].default_value = .01; t.links.new(noise(scale).outputs['Fac'], q.inputs['Height']); t.links.new(q.outputs[0], b.inputs['Normal'])
    if wear: # bare metal where the edges have rubbed: the bevel node finds them
        v = t.nodes.new('ShaderNodeBevel'); v.samples = 6; v.inputs['Radius'].default_value = .03; g = t.nodes.new('ShaderNodeNewGeometry'); d = t.nodes.new('ShaderNodeVectorMath'); d.operation = 'DOT_PRODUCT'; t.links.new(v.outputs[0], d.inputs[0]); t.links.new(g.outputs['Normal'], d.inputs[1])
        r = t.nodes.new('ShaderNodeMapRange'); r.inputs['From Min'].default_value = .985; r.inputs['From Max'].default_value = .9; t.links.new(d.outputs['Value'], r.inputs['Value']); k = t.nodes.new('ShaderNodeMath'); k.operation = 'MULTIPLY'; t.links.new(r.outputs[0], k.inputs[0]); c = t.nodes.new('ShaderNodeMapRange'); c.inputs['From Min'].default_value = .42; c.inputs['From Max'].default_value = .5; t.links.new(noise(11).outputs['Fac'], c.inputs['Value']); t.links.new(c.outputs[0], k.inputs[1])
        x = t.nodes.new('ShaderNodeMix'); x.data_type = 'RGBA'; x.inputs[6].default_value = (*col, 1); x.inputs[7].default_value = (*wear, 1); t.links.new(k.outputs[0], x.inputs[0]); t.links.new(x.outputs[2], b.inputs['Base Color']); t.links.new(k.outputs[0], b.inputs['Metallic'])
    if dirt: # grime and fading, in blotches and fine scratches
        src = b.inputs['Base Color'].links[0].from_socket if b.inputs['Base Color'].links else None; mu = t.nodes.new('ShaderNodeVectorMath'); mu.operation = 'MULTIPLY'; mp = t.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (22, 2, 22); n2 = noise(6, 9); t.links.new(co.outputs['Object'], mp.inputs[0]); t.links.new(mp.outputs[0], n2.inputs['Vector']); ad = t.nodes.new('ShaderNodeMath'); ad.operation = 'ADD'; t.links.new(noise(4, 10).outputs['Fac'], ad.inputs[0]); t.links.new(n2.outputs['Fac'], ad.inputs[1]); r = t.nodes.new('ShaderNodeMapRange'); r.inputs['From Min'].default_value = .75; r.inputs['From Max'].default_value = 1.2; r.inputs['To Min'].default_value = 1 - dirt; r.inputs['To Max'].default_value = 1.12; t.links.new(ad.outputs[0], r.inputs['Value'])
        if src: t.links.new(src, mu.inputs[0])
        else: mu.inputs[0].default_value = col
        t.links.new(r.outputs[0], mu.inputs[1]); t.links.new(mu.outputs[0], b.inputs['Base Color'])
    return m
def add(o, m, smooth=True, bevel=0): 
    o.data.materials.clear(); o.data.materials.append(m); o.parent = G; o.matrix_parent_inverse = Matrix()
    if bevel: b = o.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = 4; b.limit_method = 'ANGLE'; b.angle_limit = .6
    if smooth: o.data.polygons.foreach_set('use_smooth', [True] * len(o.data.polygons)); w = o.modifiers.new('w', 'WEIGHTED_NORMAL'); w.keep_sharp = True
    return o
def lathe(prof, m, at=(0, 0, 0), turn=(0, 0), seg=96, bump=None): # profile [(y along the barrel, radius)], turned about y; turn = (left/right, up)
    v, f = [], []
    for y, r in prof: v += [(max(r, 1e-4) * (bump(i / seg, y) if bump else 1) * math.cos(i / seg * math.tau), y, max(r, 1e-4) * (bump(i / seg, y) if bump else 1) * math.sin(i / seg * math.tau)) for i in range(seg)]
    for j in range(len(prof) - 1): f += [(j * seg + i, j * seg + (i + 1) % seg, (j + 1) * seg + (i + 1) % seg, (j + 1) * seg + i) for i in range(seg)]
    d = bpy.data.meshes.new('l'); d.from_pydata(v, [], f); d.update(); o = bpy.data.objects.new('l', d); S.collection.objects.link(o); o.location = at; o.rotation_euler = (turn[1], 0, turn[0]); add(o, m); x = o.modifiers.new('e', 'EDGE_SPLIT'); x.split_angle = .7; return o
def box(x, y, z, sx, sy, sz, m, bevel=.03): bpy.ops.mesh.primitive_cube_add(size=1); o = bpy.context.object; o.scale = (sx, sy, sz); bpy.ops.object.transform_apply(location=False, rotation=False); o.location = (x, y, z); return add(o, m, bevel=bevel)
def ball(x, y, z, r, m, sq=(1, 1, 1)): bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, radius=r); o = bpy.context.object; o.location = (x, y, z); o.scale = sq; return add(o, m)
def tube(pts, r, m, res=24): c = bpy.data.curves.new('c', 'CURVE'); c.dimensions = '3D'; c.bevel_depth = r; c.bevel_resolution = 12; c.resolution_u = res; s = c.splines.new('BEZIER'); s.bezier_points.add(len(pts) - 1); [(setattr(b, 'co', p), setattr(b, 'handle_left_type', 'AUTO'), setattr(b, 'handle_right_type', 'AUTO')) for b, p in zip(s.bezier_points, pts)]; o = bpy.data.objects.new('t', c); S.collection.objects.link(o); c.materials.append(m); o.parent = G; return o
def catcher(): # the photographed body, there only to take the new parts' shadows
    o = box(0, .94, -.196, .509, 1.88, .392, mat('c', (.5, .5, .5)), .03); o.is_shadow_catcher = True; return o
def ring(y, r, w, t=.02): return [(y - w / 2, r), (y - w / 2, r + t * .7), (y - w / 2 + t * .5, r + t), (y + w / 2 - t * .5, r + t), (y + w / 2, r + t * .7), (y + w / 2, r)]
chrome = mat('chrome', (.82, .83, .85), .12, 1); steel = mat('steel', (.42, .42, .42), .36, 1, bump=.15, dirt=.6); brass = mat('brass', (.78, .5, .17), .22, 1, bump=.08, scale=25, dirt=.5); rubber = mat('rubber', (.02, .02, .022), .6, bump=.1)
def nozzle(at, turn, m, k=1, tip=None): # collar, ribbed grip, taper, rolled lip
    P = [(0, .0), (0, .1), (.02, .108), (.1, .108), (.12, .1), (.12, .078)] + [q for i in range(4) for q in ring(.16 + i * .045, .076, .028, .014)] + [(.36, .076), (.52, .056), (.6, .054), (.6, .066), (.615, .072), (.64, .072), (.655, .066), (.655, .04), (.5, .036)]
    return lathe([(y * k, r * k) for y, r in P], m, at, turn)
if name == 'triple':
    catcher(); y = mat('y', (.86, .52, .012), .3, coat=.2, wear=(.4, .4, .4), bump=.1, dirt=.45); box(0, 1.8, -.06, .86, .3, .3, y, .06)
    for x in (-.29, 0, .29): nozzle((x, 1.9, .05), (-x * .42, .09), chrome, 1.12)
    for x in (-.36, .36): lathe([(-.02, 0), (-.02, .035), (0, .04), (.03, .04)], steel, (x, 1.65, -.03), seg=6)
if name == 'pump':
    catcher(); o = mat('o', (.95, .2, .012), .32, coat=.3, bump=.05, dirt=.4); teal = mat('t', (.01, .34, .36), .3, coat=.4, bump=.02); white = mat('wh', (.85, .85, .82), .3, coat=.4)
    shell = mat('shell', (.55, .85, 1), .03, trans=1, ior=1.05); water = mat('water', (.03, .3, .85), .1, trans=.45, ior=1.33); R, z = .265, .262
    cap = lambda r, a, b, n=14: [(a + r * .55 * (1 - math.cos(i / n * math.pi / 2)), r * math.sin(i / n * math.pi / 2)) for i in range(n + 1)] + [(b - r * .55 * (1 - math.cos(i / n * math.pi / 2)), r * math.sin(i / n * math.pi / 2)) for i in range(n, -1, -1)]
    lathe(cap(R, .22, 1.25), shell, (0, 0, z)); w = lathe(cap(R * .955, .24, 1.23), water, (0, 0, z)); c = box(0, .75, z + .3, 1.2, 2, .5, water, 0); c.modifiers.clear(); c.hide_render = True; q = w.modifiers.new('cut', 'BOOLEAN'); q.object = c; q.operation = 'DIFFERENCE'; q.solver = 'EXACT'; w.modifiers.move(len(w.modifiers) - 1, 0)
    for y in (.5, .98): lathe(ring(y, R - .004, .07, .02), teal, (0, 0, z)); box(0, y, .02, .3, .09, .1, teal, .02)
    lathe([(.08, 0), (.08, .12), (.095, .135), (.2, .135), (.215, .125), (.25, .125)], teal, (0, 0, z), bump=lambda u, y: 1 + (.03 * (math.sin(u * math.tau * 22) > 0) if .09 < y < .21 else 0), seg=264) # screw cap, facing us
    box(0, 1.6, .08, .32, .5, .34, o, .09); lathe([(0, .17), (.02, .2), (.16, .2), (.18, .17)], teal, (0, 1.85, .2), (0, .1)); nozzle((0, 1.98, .215), (0, .1), white, 1.5)
if name == 'frost':
    catcher(); ice = mat('ice', (.86, .95, 1), .12, trans=.72, ior=1.2, bump=0); silver = mat('silver', (.78, .84, .9), .2, 1, bump=.12); snow = mat('snow', (.9, .95, 1), .75, bump=.7, scale=30)
    lathe([(0, .0), (0, .15), (.03, .17)] + [q for i in range(6) for q in ring(.06 + i * .055, .12, .02, .055)] + [(.4, .12), (.62, .075), (.72, .072), (.72, .09), (.74, .1), (.79, .1), (.81, .09), (.81, .05), (.7, .045)], silver, (0, 1.72, .04), (0, .07))
    def icicle(x, y, z, l, r): p = [(0, 0), (.0, r * 1.5), (l * .06, r * 1.1)] + [(l * t, r * (1 - t) ** .8 * (1 + .05 * math.sin(t * 9 + x * 40))) for t in [i / 12 for i in range(1, 12)]] + [(l, 0)]; o = lathe(p, ice, (x, y, z)); o.rotation_euler = (-math.pi / 2, 0, 0); return o
    for i in range(9): x = -.225 + i * .056 + random.uniform(-.012, .012); icicle(x, .015, -.385, random.choice([.09, .13, .19, .26]), random.uniform(.02, .03)); ball(x, .015, -.388, .03, snow, (1.4, .5, .4))
    for s in (-1, 1): # and along the arms of the handles
        for i in range(5): f = i / 4; icicle(s * (.3 + .2 * f), .04, -.27 - .035 * f, random.choice([.08, .12, .17]), .02)
if name == 'hose':
    red = mat('red', (.03, .03, .032), .5, bump=.08); z = -.17
    lathe([(0, .0), (0, .2), (.02, .235), (.1, .235), (.12, .225), (.12, .205), (.3, .205), (.36, .19), (.7, .175), (.74, .175)] + [q for i in range(3) for q in ring(.78 + i * .06, .175, .035, .02)] + [(.95, .175), (1.35, .15), (1.42, .15)], brass, (0, 0, z), (0, .05))
    lathe([(1.42, .15), (1.42, .2), (1.45, .225)] + [q for i in range(5) for q in ring(1.5 + i * .075, .222, .05, .022)] + [(1.88, .225), (1.93, .2), (1.93, .12), (1.7, .1)], red, (0, 0, z), (0, .05), bump=lambda u, y: 1 + .012 * math.sin(u * math.tau * 24), seg=240)
    for s in (-1, 1): lathe([(0, .1), (.13, .1), (.13, .125), (.15, .13), (.19, .13), (.2, .125), (.2, .0)], brass, (s * .12, .1, z + .02), (-s * math.pi / 2, 0)) # where the handles screw in
    lathe([(-.2, .19), (-.2, .215), (-.185, .225), (-.03, .225), (-.015, .215), (-.015, .19)], brass, (0, 0, z)) # the hose coupling, with its two lugs
    for a in (.5, 2.64, 4.71): ball(.235 * math.cos(a), -.11, z + .235 * math.sin(a), .035, brass, (1, 1.6, 1))
    box(0, .42, z - .26, .3, .42, .3, steel, .03)
    c = mat('canvas', (.62, .53, .37), .85); t = c.node_tree; b = t.nodes['Principled BSDF']; uv = t.nodes.new('ShaderNodeTexCoord'); mp = t.nodes.new('ShaderNodeMapping'); t.links.new(uv.outputs['UV'], mp.inputs[0]); hs = []
    for sc_, rot in (((150, 0, 0), 0), ((0, 34, 0), 0)): wv = t.nodes.new('ShaderNodeTexWave'); wv.bands_direction = 'X' if sc_[0] else 'Y'; wv.inputs['Scale'].default_value = max(sc_) / 6.28 * 2; t.links.new(uv.outputs['UV'], wv.inputs[0]); hs.append(wv)
    ad = t.nodes.new('ShaderNodeMath'); ad.operation = 'ADD'; t.links.new(hs[0].outputs['Fac'], ad.inputs[0]); t.links.new(hs[1].outputs['Fac'], ad.inputs[1]); bp = t.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = .16; bp.inputs['Distance'].default_value = .006; t.links.new(ad.outputs[0], bp.inputs['Height']); t.links.new(bp.outputs[0], b.inputs['Normal'])
    sp = t.nodes.new('ShaderNodeSeparateXYZ'); t.links.new(uv.outputs['UV'], sp.inputs[0]); pg = t.nodes.new('ShaderNodeMath'); pg.operation = 'PINGPONG'; pg.inputs[1].default_value = .5; t.links.new(sp.outputs['Y'], pg.inputs[0]); cr = t.nodes.new('ShaderNodeValToRGB'); cr.color_ramp.interpolation = 'CONSTANT'; E = cr.color_ramp.elements; E[0].color = E[1].color = (.62, .53, .37, 1)
    for a, col in ((.2, (.5, .03, .02, 1)), (.225, (.62, .53, .37, 1)), (.235, (.5, .03, .02, 1)), (.26, (.62, .53, .37, 1))): q = E.new(a); q.color = col
    t.links.new(pg.outputs[0], cr.inputs[0]); gn = t.nodes.new('ShaderNodeTexNoise'); gn.inputs['Scale'].default_value = 5; gn.inputs['Detail'].default_value = 8; t.links.new(uv.outputs['Object'], gn.inputs['Vector']); mr = t.nodes.new('ShaderNodeMapRange'); mr.inputs['To Min'].default_value = .45; mr.inputs['To Max'].default_value = 1.15; t.links.new(gn.outputs['Fac'], mr.inputs['Value']); mu = t.nodes.new('ShaderNodeVectorMath'); mu.operation = 'MULTIPLY'; t.links.new(cr.outputs[0], mu.inputs[0]); t.links.new(mr.outputs[0], mu.inputs[1]); t.links.new(mu.outputs[0], b.inputs['Base Color'])
    tube([(0, -.1, z), (0, -.4, z - .01), (.03, -.86, z - .3), (.1, -1.02, z - .95), (.2, -1.0, z - 1.8)], .175, c)
if name == 'mortar':
    ol = mat('ol', (.085, .11, .035), .5, wear=(.4, .4, .38), bump=.3, dirt=.6); z, up = -.19, .06
    lathe([(-.1, 0), (-.098, .06), (-.085, .13), (-.05, .2), (0, .25), (.06, .285), (.1, .295), (1.5, .295), (1.5, .33), (1.52, .345), (1.66, .345), (1.68, .33), (1.68, .27), (1.2, .265)], ol, (0, 0, z), (0, up))
    for y in (.2, 1.0): lathe(ring(y, .29, .09, .025), steel, (0, 0, z), (0, up)); [ball(.318 * math.cos(a), y, z + y * up + .318 * math.sin(a), .017, steel) for a in [i / 14 * math.tau for i in range(14)]]
    lathe([(-.13, 0), (-.13, .05), (-.12, .06), (-.1, .06), (-.06, .1)], steel, (0, 0, z), (0, up)); bpy.ops.mesh.primitive_torus_add(major_radius=.075, minor_radius=.014); o = bpy.context.object; o.location = (0, -.14, z - .07); o.rotation_euler = (1.45, 0, 0); add(o, steel)
    for s in (-1, 1): lathe([(0, .1), (.2, .085), (.24, .085), (.24, 0)], ol, (s * .15, .12, z + .03), (-s * math.pi / 2, 0))
    box(0, .42, z - .33, .3, .42, .26, steel, .03)
    ball(0, 1.82, z + 1.82 * up + .03, .285, mat('bal', (.75, .03, .3), .12, coat=.6, trans=.25), (1, 1.05, 1.06)) # the next balloon, waiting in the mouth
S.render.filepath = f'g3/{name}.png'; S.render.image_settings.file_format = 'PNG'; S.render.image_settings.color_mode = 'RGBA'; bpy.ops.render.render(write_still=True)
