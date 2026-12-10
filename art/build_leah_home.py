"""
SK_LeahHome: Leah at home in the small hours (asset id model.leah.home), the body the cutscenes of
1.5-1.8 show (the nights in her apartment; her coat and scarf are on the hook by the door).

    <blender python> art/build_leah_home.py -- [no-previews]

The same woman as SK_Leah (build_leah.py: her head, hair, face, hands, jeans and rig are imported
from it, so the two never drift apart) in what she wears indoors: a long oatmeal rib-knit jumper,
tunic length to mid-thigh, its roll neck loose round her throat, the sleeves ending in the ribbed
cuff her first-person arms show in 1.7 and 1.8 (SK_LeahArms' jumper cuff, the same oatmeal), dark
jeans, grey felt slippers. No suit (it is on its charger).

Takes (30 fps; A_LeahHome_Idle first):
  A_LeahHome_Idle      her standing idle (build_leah.idle_pose: breath, weight, the bowed head)
  A_LeahHome_HoldSelf  stood, arms folded tight across her middle, each hand on the other arm
                       above the elbow, shoulders drawn in, the head down: holding herself
                       together (1.5's opening, at the window's side of the room)
  A_LeahHome_SitCouch  on the edge of the couch: the sit of actingtakes.sit_step at a seat's
                       height (hips 5 cm over the origin, feet flat 0.42 m below it), forearms on
                       her thighs, hands clasped between the knees (1.6's opening). The origin is
                       on the seat; the runtime puts it on the cushion (scenes.json mark).

Writes (paths from the repository root):
  art/source/SK_LeahHome.blend
  art/textures/T_LeahHome_D.png (512 source in art/textures/hires/)
  art/export/unreal/SK_LeahHome.fbx (same skeleton as SK_Leah: one Skeleton asset in Unreal)
  public/assets/models/SK_LeahHome.glb
  art/previews/SK_LeahHome_{front,threequarter,side,back}.png, SK_LeahHome_{HoldSelf,SitCouch}_*.png
"""

import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'lib'))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402
import charkit as ck  # noqa: E402
import peoplekit as pk  # noqa: E402
import actingtakes as at  # noqa: E402
from charkit import Ring, prof, frame_for, FRONT  # noqa: E402
import build_leah as L  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NAME = 'LeahHome'
FLAGS, KV = ck.parse_args(sys.argv)
smooth = ck.smooth

# the atlas keeps build_leah's layout: the jumper's body in R_COAT, its sleeves in R_SLEEVE, the
# roll neck in R_SCARF, the slippers in R_BOOT / R_SOLE, the head and hands untouched
R_COAT, R_SLEEVE, R_SCARF, R_CAP = L.R_COAT, L.R_SLEEVE, L.R_SCARF, L.R_CAP
R_JEANS, R_BOOT, R_SOLE = L.R_JEANS, L.R_BOOT, L.R_SOLE
OATMEAL = '#8a7f6a'   # SK_LeahArms' jumper cuff (build_fp_arms.py R_KNIT): the same wool


def build_body(b):
    # --- the jumper: shoulders to mid-thigh, 16 sides, softer and closer than the coat ---
    knit = [
        (1.414, 0.062, 0.052, 0.056, 1.9),
        (1.400, 0.100, 0.064, 0.069, 1.9),
        (1.380, 0.134, 0.077, 0.081, 1.9),
        (1.354, 0.153, 0.086, 0.088, 2.0),
        (1.322, 0.160, 0.091, 0.089, 2.1),
        (1.262, 0.155, 0.097, 0.087, 2.2),
        (1.170, 0.140, 0.088, 0.082, 2.2),
        (1.080, 0.133, 0.081, 0.079, 2.2),
        (0.990, 0.148, 0.087, 0.091, 2.2),
        (0.890, 0.160, 0.092, 0.097, 2.2),
        (0.800, 0.165, 0.095, 0.100, 2.2),
        (0.742, 0.164, 0.094, 0.099, 2.2),  # the ribbed hem at mid-thigh
    ]

    def knit_mod(z):
        def m(j, t, x, y):
            if 1.30 <= z <= 1.40 and y < 0:
                y -= 0.004  # shoulders rounded forward a little: she carries herself in
            if z < 0.95:
                # the long body hangs in soft folds below the waist
                f = 1.0 + 0.025 * math.sin(j * 2.1 + z * 9.0)
                x, y = x * f, y * f
            return x, y
        return m
    rings = [Ring((0, 0, z), prof(16, rx, rf, rb, sq, knit_mod(z)), L.torso_w(z)) for z, rx, rf, rb, sq in knit]
    z, rx, rf, rb, sq = knit[-1]
    rings.append(Ring((0, 0, z + 0.012), prof(16, rx * 0.93, rf * 0.93, rb * 0.93, sq), L.torso_w(0.75)))
    # the cap inside the hem rises between the thighs (dark): no gap between the legs shows
    b.loft(rings, R_COAT, cap_end=True, cap_point=Vector((0, 0, 0.86)), cap_rect=R_CAP, v_range=(1.0, 0.0))

    # --- the roll neck: the scarf's wrap rings, closer and without its lumps or ends ---
    sw = lambda z, k=0.6: (lambda p: {'spine_03': 1 - smooth(1.36, 1.47, z) * k, 'neck_01': smooth(1.36, 1.47, z) * k})
    roll = [
        (1.364, 0.002, 0.096, 0.090, 0.094, 0.6),
        (1.388, 0.002, 0.098, 0.093, 0.097, 0.6),
        (1.412, 0.002, 0.086, 0.084, 0.088, 0.6),
        (1.436, 0.002, 0.076, 0.078, 0.080, 0.6),
        (1.458, 0.000, 0.068, 0.072, 0.072, 0.65),
        (1.474, -0.002, 0.058, 0.064, 0.060, 0.7),
        (1.471, -0.004, 0.0445, 0.052, 0.049, 0.9),
        (1.440, -0.001, 0.0465, 0.047, 0.050, 0.9),
    ]
    b.loft([Ring((0, cy, z), prof(12, rx, rf, rb, 2.0), sw(z, nk)) for (z, cy, rx, rf, rb, nk) in roll],
           R_SCARF, v_list=[0.0, 0.16, 0.34, 0.5, 0.66, 0.84, 0.9, 1.0])

    L.build_head(b)

    # --- left arm (mirrored): the knit sleeve, closer than the coat's, the rib cuff at the wrist ---
    m0 = b.mark()
    arm = [
        ((0.128, 0.000, 1.350), 0.034, 0.037, 0.037, {'clavicle_l': 0.5, 'upperarm_l': 0.5}),
        ((0.164, -0.002, 1.332), 0.044, 0.047, 0.048, {'upperarm_l': 0.85, 'clavicle_l': 0.15}),
        ((0.184, 0.002, 1.262), 0.043, 0.045, 0.046, {'upperarm_l': 1.0}),
        ((0.198, 0.004, 1.150), 0.040, 0.042, 0.043, {'upperarm_l': 1.0}),
        ((0.206, 0.003, 1.090), 0.039, 0.041, 0.042, {'upperarm_l': 0.5, 'lowerarm_l': 0.5}),
        ((0.212, -0.020, 0.978), 0.036, 0.038, 0.037, {'lowerarm_l': 1.0}),
        ((0.217, -0.040, 0.905), 0.033, 0.035, 0.034, {'lowerarm_l': 0.9, 'hand_l': 0.1}),
        ((0.219, -0.046, 0.874), 0.035, 0.037, 0.036, {'lowerarm_l': 0.8, 'hand_l': 0.2}),
        ((0.219, -0.045, 0.882), 0.029, 0.031, 0.029, {'lowerarm_l': 0.8, 'hand_l': 0.2}),
    ]
    rs = []
    for i, (c, ra, rf, rb, w) in enumerate(arm):
        d = Vector(arm[min(i + 1, len(arm) - 2)][0]) - Vector(arm[max(i - 1, 0)][0]) if i < len(arm) - 1 else Vector(arm[-2][0]) - Vector(arm[-3][0])
        a, bb = frame_for(d, FRONT)
        rs.append(Ring(c, prof(8, ra, rf, rb, 2.2), w, a, bb))
    b.loft(rs, R_SLEEVE, v_range=(1.0, 0.04))
    ck.hand(b, L.WRIST, L.HAND_DOWN, 40,
            palm=[(0.000, 0.0095, 0.019), (0.030, 0.0110, 0.033), (0.064, 0.0105, 0.036), (0.084, 0.0090, 0.033)],
            fingers=[(-0.023, 0.056, 0.0082, 0.55), (-0.008, 0.062, 0.0086, 0.6), (0.007, 0.058, 0.0083, 0.66), (0.021, 0.046, 0.0072, 0.72)],
            thumb=[(0.020, 0.026, 0.006, 0.0105), (0.040, 0.037, 0.013, 0.0088), (0.060, 0.040, 0.018, 0.0072), (0.075, 0.038, 0.020, 0.0055)],
            w={'hand_l': 1.0}, uv_palm=L.R_SKIN, uv_finger=lambda k: (80 + 4 * k, 128, 83 + 4 * k, 142), uv_thumb=(80, 144, 88, 152))

    # --- left leg (mirrored): the jeans from the hip (inside the jumper) to the ankle ---
    leg = [
        ((0.080, 0.000, 0.860), 0.076, 0.072, 0.080, {'pelvis': 0.5, 'thigh_l': 0.5}),
        ((0.082, 0.000, 0.760), 0.072, 0.070, 0.077, {'thigh_l': 1.0}),
        ((0.083, 0.000, 0.640), 0.066, 0.066, 0.072, {'thigh_l': 1.0}),
        ((0.086, -0.004, 0.540), 0.057, 0.057, 0.061, {'thigh_l': 1.0}),
        ((0.087, -0.006, 0.470), 0.051, 0.054, 0.052, {'thigh_l': 0.5, 'calf_l': 0.5}),
        ((0.089, -0.001, 0.405), 0.052, 0.049, 0.062, {'calf_l': 1.0}),
        ((0.090, 0.004, 0.335), 0.051, 0.046, 0.065, {'calf_l': 1.0}),
        ((0.092, 0.008, 0.255), 0.045, 0.043, 0.052, {'calf_l': 1.0}),
        ((0.093, 0.010, 0.195), 0.041, 0.042, 0.044, {'calf_l': 1.0}),
        ((0.094, 0.011, 0.150), 0.047, 0.050, 0.049, {'calf_l': 0.6, 'foot_l': 0.4}),
        ((0.094, 0.011, 0.157), 0.040, 0.043, 0.042, {'calf_l': 0.6, 'foot_l': 0.4}),
    ]
    b.loft([Ring(c, prof(10, ra, rf, rb, 2.0), w) for c, ra, rf, rb, w in leg], R_JEANS, v_range=(1.0, 0.0))
    # a felt slipper on the boot's last: low, the heel counter trodden down
    ck.boot(b, (0.094, 0.012), 8,
            upper=[(-0.068, 0.029, 0.060), (-0.050, 0.036, 0.074), (0.000, 0.039, 0.072), (0.050, 0.041, 0.056), (0.092, 0.040, 0.044), (0.128, 0.033, 0.036), (0.150, 0.021, 0.026)],
            shaft=[(0.035, 0.040, 0.047, 0.045), (0.066, 0.037, 0.041, 0.041), (0.100, 0.036, 0.040, 0.040), (0.150, 0.040, 0.043, 0.043)],
            uv_upper=(64, 160, 96, 184), uv_shaft=(64, 184, 96, 192), uv_sole=R_SOLE, uv_cap=(64, 160, 72, 168),
            w_foot={'foot_l': 1.0}, w_ball={'ball_l': 1.0},
            w_shaft=lambda z: {'foot_l': 0.7, 'calf_l': 0.3} if z < 0.09 else {'calf_l': 0.6, 'foot_l': 0.4})
    b.mirror_from(*m0)


# ---------------------------------------------------------------------------
# texture: build_leah's painter for everything but the clothes, then the knit over it
# ---------------------------------------------------------------------------

def rib(P, r, x_period=3, dark=0.8, light=1.14):
    reg = P.region(r)
    for x in range(reg.shape[1]):
        k = x % x_period
        P.vline(r, x, dark if k == 0 else (light if k == 1 else 1.0))


def paint(path):
    P = ck.Painter(256, seed=11)
    # jumper body: oatmeal wool, a 2x2 rib all over (vertical), a cable up each side of the front,
    # the hem's tighter rib, pilling and a tea stain low on the front; the fronts a little darker
    # with wear where her arms fold over them
    pk.cloth(P, R_COAT, OATMEAL, amp=0.07, streaks=0.0, cell=6)
    rib(P, R_COAT, 4, 0.86, 1.08)
    W = 128
    for cx in (int(W * 0.40), int(W * 0.60)):
        for y in range(14, 118, 6):
            P.rect_mul(R_COAT, cx - 2, y, cx + 2, y + 3, 1.16)
            P.rect_mul(R_COAT, cx - 2, y + 3, cx + 2, y + 6, 0.82)
    for y in range(0, 12):
        P.hline(R_COAT, y, 0.86 if y % 2 else 0.95)
    rib(P, (0, 0, 128, 12), 2, 0.7, 1.2)
    P.blob(R_COAT, int(W * 0.56), 30, 4, 3, 0.8, soft=0.8)    # the stain
    P.blob(R_COAT, int(W * 0.5), 70, 26, 18, 0.9, soft=0.9)   # worn where her arms fold
    P.speckle(R_COAT, 0.25, 0.12)
    # sleeves: the same knit, bunched pale at the elbow, the rib cuff at the wrist (v 0-0.16)
    pk.cloth(P, R_SLEEVE, OATMEAL, amp=0.07, streaks=0.0, cell=6)
    rib(P, R_SLEEVE, 4, 0.88, 1.07)
    rib(P, (128, 0, 192, 15), 2, 0.68, 1.22)
    P.hline(R_SLEEVE, 15, 0.7)
    for y in (44, 48, 52):
        P.hline(R_SLEEVE, y, 0.8, 1, 18, 46)
    # the roll neck: a looser rib, the fold's top rolled into shade, the inside a deep oatmeal
    pk.cloth(P, R_SCARF, OATMEAL, amp=0.06, streaks=0.0, cell=5)
    rib(P, R_SCARF, 3, 0.8, 1.15)
    for y in range(int(0.84 * 64), 64):
        P.rect_mul(R_SCARF, 0, y, 64, y + 1, 0.85 - 0.35 * (y - int(0.84 * 64)) / (64 - int(0.84 * 64)))
    P.rect_mul(R_SCARF, 0, int(0.5 * 64) - 1, 64, int(0.5 * 64) + 1, 0.72)
    # hands and hair: build_leah's
    skin = L.FACE['skin']
    P.fill(L.R_HAIR, '#362e2b')
    for x in range(16):
        P.vline(L.R_HAIR, x, 0.72 + 0.56 * ((x * 7) % 5) / 4)
    P.noise(L.R_HAIR, 3, 0.15)
    P.fill(L.R_SKIN, skin)
    P.noise(L.R_SKIN, 4, 0.06)
    P.hline(L.R_SKIN, 14, 0.85)
    P.hline(L.R_SKIN, 4, 1.08)
    # jeans: build_leah's indigo, faded at the knees
    P.fill(R_JEANS, '#2d3747')
    for y in range(64):
        if y % 2:
            P.hline(R_JEANS, y, 0.93)
    P.noise(R_JEANS, 6, 0.12)
    P.blob(R_JEANS, 24, 44, 7, 8, 1.35, soft=0.9)
    P.blob(R_JEANS, 8, 44, 6, 8, 1.2, soft=0.9)
    P.vline(R_JEANS, 8, 0.75)
    P.vline(R_JEANS, 24, 1.15)
    P.vline(R_JEANS, 0, 0.75)
    for y in range(0, 10):
        P.hline(R_JEANS, y, 0.78 + 0.02 * y)
    # slippers: grey felt, a darker trodden heel, a pale blanket-stitch round the opening
    pk.cloth(P, R_BOOT, '#4a4a48', amp=0.08, streaks=0.0, cell=4)
    P.rect_mul(R_BOOT, 0, 0, 32, 4, 0.75)
    P.fill((64, 184, 96, 192), '#424240')
    for x in range(0, 32, 2):
        P.rect_mul((64, 184, 96, 192), x, 5, x + 1, 8, 1.6)
    P.fill(R_SOLE, '#1d1c1b')
    P.noise(R_SOLE, 3, 0.2)
    P.fill(R_CAP, '#2a2620')
    P.posterize(64)
    return L.paint_hi(P, path, tex_name='T_LeahHome_D', expressions=None)


# ---------------------------------------------------------------------------
# takes
# ---------------------------------------------------------------------------

def hold_self(ao, seconds=6.0):
    """A_LeahHome_HoldSelf: the arms folded tight across her middle (the left over the right), each
    hand gripping the other arm above the elbow, the shoulders drawn in and a little up, the head
    bowed; a slow breath that the folded arms ride, a tightening of the grip on the out-breath."""
    blink = at.blinker((1.1, 4.3), L.LID_OPEN)

    def pose(t):
        base, br, lids = at.breathing(t, L.A_POSE, L.ARM_IN, period=4.8, amp=1.0, blink=blink)
        sway = math.sin(2 * math.pi * t / seconds)
        grip = 0.5 - 0.5 * math.cos(2 * math.pi * t / 4.8 + 1.0)
        rots = [
            ('pelvis', (0, 1, 0), -1.0 * sway),
            ('spine_01', (1, 0, 0), 2.5),
            ('spine_02', (1, 0, 0), 3.0),
            ('spine_03', (1, 0, 0), 4.0 + 0.4 * sway),
        ] + base + [
            # shoulders forward, in and a touch up: cold, closed
            ('clavicle_l', (0, 0, 1), -6.0), ('clavicle_r', (0, 0, 1), 6.0),
            ('clavicle_l', (0, 1, 0), -3.0), ('clavicle_r', (0, 1, 0), 3.0),
            # elbows forward of her sides, just off the jumper
            ('upperarm_l', (1, 0, 0), -20.0), ('upperarm_r', (1, 0, 0), -16.0),
            ('upperarm_l', (0, 1, 0), 3.0), ('upperarm_r', (0, 1, 0), -3.0),
            # forearms up level and across: the left over the right
            ('lowerarm_l', (1, 0, 0), -70.0 - 1.0 * br), ('lowerarm_r', (1, 0, 0), -62.0 - 1.0 * br),
            ('lowerarm_l', (0, 0, 1), -84.0), ('lowerarm_r', (0, 0, 1), 82.0),
            # the hands round the other arm, fingers curled over it
            ('hand_l', (0, 1, 0), 40.0 + 4.0 * grip), ('hand_r', (0, 1, 0), -40.0 - 4.0 * grip),
            ('hand_l', (1, 0, 0), 10.0), ('hand_r', (1, 0, 0), 12.0),
            ('neck_01', (1, 0, 0), 9.0 + 0.4 * br),
            ('head', (1, 0, 0), 7.0 + 1.0 * math.sin(2 * math.pi * t / (seconds / 2))),
            ('head', (0, 0, 1), -4.0 + 1.0 * sway),
        ]
        return rots, {'pelvis': (0.006 * sway, 0, pk.BREATH_LIFT * br)}, lids

    return pk.key_take(ao, f'A_{NAME}_HoldSelf', seconds, 30, pose)


def sit_couch(ao):
    """A_LeahHome_SitCouch: actingtakes.sit_step at a seat's height (renamed: the step's keyer
    is the same acting, only the seat and the floor below differ)."""
    act = at.sit_step(ao, NAME, a_pose=L.A_POSE, arm_in=L.ARM_IN, seat=0.05, drop=0.42, shin=4.0, splay=9.0,
                      lean=26.0, hands='clasp', lid_open=L.LID_OPEN, blinks=L.BLINKS, head_up=-2.0)
    act.name = f'A_{NAME}_SitCouch'
    return act


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    b = ck.Builder()
    build_body(b)
    body = b.to_object(f'SK_{NAME}', sharp_angle=60)
    # build_leah's throat and face normals (the same head)
    def throat(co, n, uv):
        if not (co.z < 1.497 and co.z > 1.40 and uv[0] >= 0.5 and uv[1] >= 0.5):
            return None
        out = Vector((co.x, co.y - L.HCY, 0.0))
        if out.length < 1e-6:
            return None
        return out.normalized() + Vector((0, 0, 0.15)), 0.85 * smooth(1.40, 1.45, co.z) * (1 - smooth(1.488, 1.497, co.z))
    ck.bend_normals(body.data, throat)
    pk.soften_face_normals(body, L.LEAH_HEAD)
    tex_path = os.path.join(ROOT, 'art/textures/T_LeahHome_D.png')
    img = paint(tex_path)
    body.data.materials.append(ck.make_material('M_LeahHome', img))
    lids = [v.index for v in body.data.vertices if any(body.vertex_groups[g.group].name.startswith('eyelid') for g in v.groups)] + L.MOUTH_INNER
    lid_co = {i: body.data.vertices[i].co.copy() for i in lids}
    for i in lids:
        body.data.vertices[i].co = L.SKULL_C
    ck.bake_ao_vertex_colors(body, samples=48, distance=0.25, strength=0.8, lift=0.15)
    for i in lids:
        body.data.vertices[i].co = lid_co[i]
    ck.multiply_vertex_colors(body, lambda co, n: 0.7 + 0.3 * min(1.0, max(0.0, co.z / 0.9)) ** 0.5)
    ck.floor_vertex_colors(body, pk.FACE_AO_FLOOR, ('head', 'jaw') + ck.FACE_BONES, uv_min=(0.5, 0.5))
    meshes = [body]

    lid = L.head_pt(L.EYE_A, 1.5868, 0.004)
    bones = [(n, p, tuple(lid) if n == 'eyelid_upper_l' else h, tuple(lid - Vector((0, 0, 0.012))) if n == 'eyelid_upper_l' else t, r) for n, p, h, t, r in L.BONES]
    jaw = ck.jaw_bone(L.JAW_HINGE, L.head_pt(0, 1.499) + Vector((0, 0.008, 0.004)))
    ao = ck.make_armature(ck.mirror_bones([bb for bb in bones if not bb[0].endswith('_r')] + [jaw]))
    ck.bind(meshes, ao)
    ck.rebind_rest(ao, meshes, [('upperarm_l', (0, 1, 0), -L.A_POSE), ('upperarm_r', (0, 1, 0), L.A_POSE)])
    rest_ankles = {sd: ao.data.bones['calf_' + sd].tail_local.copy() for sd in ('l', 'r')}
    idle = ck.key_idle(ao, f'A_{NAME}_Idle', 8.0, 30, L.idle_pose, step=1, post=lambda a, t: ck.plant_feet(a, rest_ankles), skip=(ck.JAW_BONE,))
    hold = hold_self(ao)
    takes = [idle, hold, sit_couch(ao)]
    ao.animation_data.action = takes[0]
    ck.cull_hidden_faces([body], ao, takes, keep_groups=('eyelid_upper_l', 'eyelid_upper_r'))
    ck.decimate_to_budget([body], L.CAST_BUDGET)
    print(f'[{NAME}] triangles: {ck.tri_count(body)}')
    os.makedirs(os.path.join(ROOT, 'art/source'), exist_ok=True)
    at.export_takes(NAME, os.path.join(ROOT, f'public/assets/models/SK_{NAME}.glb'), ao, meshes, takes)
    img.filepath = '//../textures/T_LeahHome_D.png'
    ck.save_blend(os.path.join(ROOT, f'art/source/SK_{NAME}.blend'))
    img.filepath = tex_path
    if 'no-previews' not in FLAGS:
        bpy.context.scene.frame_set(0)
        ck.render_turnaround(1.0, 1.68, os.path.join(ROOT, f'art/previews/SK_{NAME}'), dist=3.3)
        for i, (take, z, h, dist) in enumerate(((takes[1], 1.1, 1.0, 2.2), (takes[2], 0.6, 1.1, 2.6))):
            ao.animation_data.action = take
            bpy.context.scene.frame_set(0)
            tn = take.name.split('_')[-1]
            ck.render_turnaround(z, h, os.path.join(ROOT, f'art/previews/SK_{NAME}_{tn}'), dist=dist, views=[('front', 0), ('threequarter', 35), ('side', 90)])
        ao.animation_data.action = takes[0]
        bpy.context.scene.frame_set(0)
    print(f'[{NAME}] done')


if __name__ == '__main__':
    main()
