"""
SK_Citizen_A / _B / _C: the city's people, out on the street in their distortion suits
(asset ids model.citizen.a, model.citizen.b, model.citizen.c; 1.1b's pedestrians and
every crowd after it).

    <blender python> art/build_citizens.py -- [variant=a|b|c|d|e|f|rep|guard] [no-previews]

One kit, three people, built from peoplekit's BodySpec bodies and its Halcyon suit (the
same housing, screen and harness the eater, Peter and the kids wear): ordinary, tired,
going home before curfew. Each is shorter than the eater (SK_SuitedFigure, 1.85 m, about
10 % taller than the street), their screens run dimmer than its screen (`screenGain`
0.6: the runtime shows the static at that level and drops the halo), and their suits are
consumer units with the maker's HALCYON roundel and an inspection label on the housing.

  A  1.74 m, heavy-set, a long charcoal wool overcoat to the knee with its collar up, a
     flat cap, dark trousers, black shoes; a well-kept suit (clean grey housing).
  B  1.63 m, slight, a belted olive rain mac to mid-thigh, her hair in a low bun, an
     oxblood shoulder bag on her left hip; a suit repaired with grey tape.
  C  1.70 m, thin, young, a short navy work jacket, jeans, worn sneakers, a mustard knit
     beanie; a battered suit (dull green housing, scuffed, the label half gone).

  D, E, F  the crowd (Phase 8, model.citizen.d / .e / .f): three more people at CROWD_BUDGET
     (1,990) triangles for the middle distance. D 1.58 m, an old woman, stooped, a long grey
     coat, grey hair in a bun; E 1.81 m, a gaunt older man, a belted tan mac, bare-headed;
     F 1.66 m, stocky, an oxblood work jacket, a flat cap, a shoulder bag.

  rep  SK_HalcyonRep (model.halcyon_rep, 2.1 "The Visit"): the Halcyon Rep, 1.78 m, a
     spotless mid-grey two-piece suit (the jacket to the hip, white shirt, a charcoal tie),
     black shoes, short neat hair; his distortion suit the clean light-grey consumer unit,
     no grime, its label intact. The runtime gives his screen a soft, even white (no static).
     Takes A_HalcyonRep_Idle (very still: he stands too still) and A_HalcyonRep_SitStep
     (actingtakes.sit_step at a dining chair's height: sat upright, hands clasped), no walk.

  guard  SK_DepotGuard (model.depot_guard, 2.6 Depot Nine): Halcyon's night guard, 1.82 m, a
     navy-black security blouson to the hip over uniform trousers, black boots, a dark cap; his
     Halcyon card clipped to the chest unit's top-left corner, a long rubber torch in his right
     hand (weighted to hand_r, lens forward: the scene hangs its spotlight on hand_r). Takes
     A_DepotGuard_Idle and A_DepotGuard_Walk (the citizens' walk, the same WALK_SPEED).

Takes (each citizen variant keys both on its own skeleton; the names are shared so one clip
name drives every citizen): A_Citizen_Idle (8 s: a breath, the weight settling, blinks)
A_Citizen_Wait (12 s: stood in a queue, the weight from foot to foot, a long look down the
road and a glance back), A_Citizen_SitStep (actingtakes.sit_step at a bench's height: forearms on the
thighs, head down)
and A_Citizen_Walk (1.1 s loop, in place: the root stays at the origin, the scene moves
it). Walk speed: the planted foot slides back at WALK_SPEED (0.86 m/s) while it is on
the ground (WALK_STRIDE 0.58 m stride in WALK_STANCE 0.61 of the cycle), so moving the
root forward (-Y in Blender, -Z in three.js / the model's facing) at 0.86 m/s keeps the
feet from sliding; play the clip at speed / 0.86 for another pace (0.75..1.1 m/s reads right).

Meshes: SK_Citizen_<V> (M_Citizen_<V>; suit, hat and bag are part of the body),
screen_front, screen_back (M_Screen_Front / M_Screen_Back, `screenGain` 0.6).

Writes: art/source/SK_Citizen_<V>.blend, art/textures/T_Citizen_<V>_D.png (+ hires/),
art/export/unreal/SK_Citizen_<V>.fbx, public/assets/models/SK_Citizen_<V>.glb,
art/previews/SK_Citizen_<V>_*.png.
"""

import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'lib'))

import bpy  # noqa: E402,F401
import numpy as np  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402
import charkit as ck  # noqa: E402
import peoplekit as pk  # noqa: E402
import actingtakes as at  # noqa: E402
from charkit import Ring, prof  # noqa: E402
from peoplekit import (R_TOP, R_SLEEVE, R_A, R_STRAP, R_LANYARD, R_BADGE, R_SKIN, R_PANTS, R_BOOT, R_SOLE, R_CAP, R_COLLAR, R2, hexa)  # noqa: E402

FLAGS, KV = ck.parse_args(sys.argv)
smooth, sided, wsum = ck.smooth, ck.sided, ck.wsum

A_POSE = 30.0
ARM_IN = 3.0
SCREEN_GAIN = 0.6
SHIP = 512           # the atlas ships at its painted size (Phase 8: rendered sharp, no 256 px rule)
WALK_T = 1.1          # seconds per cycle (two steps)
WALK_STANCE = 0.61    # share of the cycle a foot is on the ground
WALK_STRIDE = 0.58    # metres the planted foot travels back under the hip
WALK_SPEED = WALK_STRIDE / (WALK_STANCE * WALK_T)

VARIANTS = {
    'a': dict(
        height=1.74, body=dict(sw=0.180, neck_r=0.056, chest=(1.300, 0.168, 0.112, 0.100), waist=(1.115, 0.152, 0.104, 0.090),
                              hip=(0.960, 0.160, 0.096, 0.104), seat=(0.870, 0.158, 0.094, 0.108), belly=0.012, arm_r=0.046, fore_r=0.040,
                              wrist_r=0.031, thigh_r=0.072, knee_r=0.056, calf_r=0.053, ankle_r=0.042, hip_x=0.090, foot_x=0.100, stoop=0.006),
        head=dict(s=1.03, jaw_w=1.10, cheek_w=1.04, neck_w=1.2, jaw_sq=0.25, nose=1.15, nose_w=1.15, ear=1.05, lid_open=0.26,
                  feat=dict(brow=1.5, glabella=1.3, sockets=1.15, cheekbones=0.9, chin=1.2, jawangle=1.5, hollows=1.2, upperlip=0.9, lowerlip=1.0)),
        coat=dict(hem=0.50, flare=0.20, collar=(0.052, 0.014), col='#3a3430', sleeve_puff=1.06),
        hat='cap', hair=dict(style='crop', thick=0.8),
        trousers='#2c2a28', shoe='black', skin='#94705a', hair_col='#3a3632', grey=0.35,
        face=dict(stubble=('#4e463e', 0.35), age=0.55, under_eye=('#5a4250', 0.36), brow='#3c3631', brow_w=1.25, lip_up='#80564c',
                  lip_lo='#8a5e54', iris='#3a3024', smile_lines=0.1, forehead_lines=0.12),
        housing='#4c4a44', grime=0.25, tape=False, suit=dict(front=(0.38, 0.28, 0.13), back=(0.33, 0.25, 0.11)),
        idle=dict(breath=4.6, sway=0.6, head_bow=3.0, neck=6.0, elbow=6.0, clav_drop=5.0, blinks=(1.7, 5.2)),
    ),
    'b': dict(
        height=1.63, body=dict(sw=0.150, neck_r=0.046, chest=(1.215, 0.140, 0.094, 0.084), waist=(1.050, 0.118, 0.080, 0.076),
                              hip=(0.900, 0.146, 0.088, 0.100), seat=(0.820, 0.148, 0.088, 0.104), arm_r=0.037, fore_r=0.033,
                              wrist_r=0.026, thigh_r=0.064, knee_r=0.047, calf_r=0.045, ankle_r=0.036, hip_x=0.080, foot_x=0.086, hand_s=0.92),
        head=dict(s=0.97, jaw_w=0.96, cheek_w=1.02, neck_w=0.95, nose=0.95, nose_w=1.0, ear=0.95, lid_open=0.22, eye_w=11.8,
                  feat=dict(brow=0.8, cheekbones=1.2, hollows=1.0, chin=0.9, jawangle=0.8, upperlip=1.2, lowerlip=1.3)),
        coat=dict(hem=0.645, flare=0.12, collar=(0.034, 0.010), col='#5e5a40', belt=True, sleeve_puff=1.02),
        hat=None, hair=dict(style='short', thick=1.15, part=-12, locks=0.6), bun=True, bag=True,
        trousers='#2a2a30', shoe='black', skin='#a8826c', hair_col='#3c2418', grey=0.0,
        face=dict(under_eye=('#6a4c54', 0.34), brow='#2e1e16', brow_w=0.9, brow_lift=1.2, lip_up='#8a5050', lip_lo='#965a56',
                  iris='#3a3024', blush=('#a46458', 0.08), age=0.2),
        housing='#6a665a', grime=0.35, tape=True, suit=dict(front=(0.34, 0.255, 0.12), back=(0.30, 0.225, 0.10)),
        idle=dict(breath=3.8, sway=0.9, head_bow=1.5, neck=4.0, elbow=9.0, clav_drop=3.0, blinks=(0.8, 3.9, 6.6)),
    ),
    'c': dict(
        height=1.70, body=dict(sw=0.160, neck_r=0.048, chest=(1.265, 0.142, 0.090, 0.082), waist=(1.095, 0.124, 0.078, 0.074),
                              hip=(0.945, 0.136, 0.082, 0.090), seat=(0.855, 0.138, 0.082, 0.094), arm_r=0.041, fore_r=0.036,
                              wrist_r=0.028, thigh_r=0.062, knee_r=0.049, calf_r=0.046, ankle_r=0.038, hip_x=0.084, foot_x=0.094, stoop=0.012),
        head=dict(s=1.0, jaw_w=1.02, cheek_w=0.98, neck_w=1.05, jaw_sq=0.15, nose=1.05, nose_w=1.25, ear=1.02, lid_open=0.2,
                  feat=dict(brow=1.2, glabella=1.1, cheekbones=1.1, hollows=1.3, chin=1.0, jawangle=1.2, upperlip=1.25, lowerlip=1.4, nostrils=1.2)),
        coat=dict(hem=None, jacket=0.915, flare=0.06, collar=(0.030, 0.012), col='#2a313c', sleeve_puff=1.12),
        hat='beanie', hair=dict(style='crop', thick=0.9),
        trousers='denim', shoe='sneaker', skin='#6c4c3a', hair_col='#1a1412', grey=0.0,
        face=dict(under_eye=('#3e2a2a', 0.38), brow='#1a1210', brow_w=1.1, lip_up='#5e3a34', lip_lo='#6a443c', lip_k=0.6,
                  iris='#22170f', stubble=('#241a16', 0.25), nostril='#2a1a14', rim=('#6a443c', 0.3)),
        housing='#47504a', grime=0.75, tape=False, worn=True, suit=dict(front=(0.36, 0.27, 0.125), back=(0.32, 0.24, 0.105)),
        idle=dict(breath=3.4, sway=1.2, head_bow=4.0, neck=7.0, elbow=4.0, clav_drop=2.0, blinks=(2.3, 4.8, 7.4), hunch=3.0),
    ),
}


def _variant(base, **kw):
    """A citizen built on another's numbers: nested dicts (body, head, coat, face, idle, suit) are merged, the rest replaced."""
    V = {k: (dict(v) if isinstance(v, dict) else v) for k, v in VARIANTS[base].items()}
    for k, v in kw.items():
        if isinstance(v, dict) and isinstance(V.get(k), dict):
            V[k].update(v)
        else:
            V[k] = v
    return V


# the street's crowd (Phase 8): three more people for the middle distance (bus queues, stoops, the far
# footway), built by the same kit at CROWD_BUDGET triangles so a street can afford them
CROWD_BUDGET = 1990
CROWD_LADDER = [
    (('hand_',), 0.4),
    (('foot_', 'ball_'), 0.4),
    (('calf_', 'lowerarm_'), 0.5),
    (('thigh_', 'upperarm_', 'pelvis', 'spine_01'), 0.55),
    (('spine_02', 'spine_03'), 0.7),
    (('head', 'neck_'), 0.55),
]
VARIANTS['d'] = _variant(
    'b', style='b', budget=CROWD_BUDGET, height=1.58, bag=False,
    body=dict(sw=0.148, chest=(1.180, 0.146, 0.100, 0.090), waist=(1.030, 0.132, 0.092, 0.084), hip=(0.890, 0.152, 0.094, 0.104),
              seat=(0.815, 0.152, 0.092, 0.106), stoop=0.02),
    head=dict(s=0.98, jaw_w=1.0, cheek_w=1.06, nose=1.05, lid_open=0.18,
              feat=dict(brow=0.9, cheekbones=0.9, hollows=1.4, chin=1.0, jawangle=0.9, upperlip=0.9, lowerlip=0.9)),
    coat=dict(hem=0.47, flare=0.16, collar=(0.040, 0.012), col='#4a4744', belt=False, sleeve_puff=1.04),
    hair=dict(style='short', thick=1.05, part=8, locks=0.3), trousers='#35302c', skin='#b0907c', hair_col='#8a8680', grey=0.85,
    face=dict(under_eye=('#6a5058', 0.42), brow='#6c6862', brow_w=0.8, brow_lift=1.0, lip_up='#86605c', lip_lo='#8c6660',
              iris='#4a4a44', age=0.85, smile_lines=0.3, forehead_lines=0.3),
    housing='#5a584e', grime=0.5, tape=False,
    idle=dict(breath=4.4, sway=0.5, head_bow=6.0, neck=9.0, elbow=7.0, clav_drop=5.0, blinks=(1.2, 4.4, 6.9), hunch=5.0),
)
VARIANTS['e'] = _variant(
    'a', style='a', budget=CROWD_BUDGET, height=1.81,
    body=dict(sw=0.170, neck_r=0.050, chest=(1.300, 0.150, 0.096, 0.086), waist=(1.115, 0.130, 0.086, 0.078), hip=(0.960, 0.140, 0.086, 0.092),
              seat=(0.870, 0.140, 0.084, 0.096), belly=0.0, arm_r=0.040, fore_r=0.035, wrist_r=0.028, thigh_r=0.062, knee_r=0.049,
              calf_r=0.045, ankle_r=0.038, stoop=0.014),
    head=dict(s=1.0, jaw_w=0.98, cheek_w=0.96, neck_w=1.0, jaw_sq=0.1, nose=1.2, nose_w=1.0,
              feat=dict(brow=1.2, glabella=1.0, sockets=1.3, cheekbones=1.3, chin=1.1, jawangle=1.0, hollows=1.6, upperlip=0.9, lowerlip=0.9)),
    coat=dict(hem=0.56, flare=0.14, collar=(0.044, 0.012), col='#6a5c48', belt=True, sleeve_puff=1.03),
    hat=None, hair=dict(style='crop', thick=0.6), trousers='#3a3834', skin='#a88670', hair_col='#77736c', grey=0.7,
    face=dict(stubble=('#6a645c', 0.3), age=0.7, under_eye=('#62485a', 0.4), brow='#5a5650', brow_w=1.1, smile_lines=0.2, forehead_lines=0.25),
    housing='#55524a', grime=0.45,
    idle=dict(breath=5.0, sway=0.4, head_bow=4.5, neck=8.0, elbow=5.0, clav_drop=6.0, blinks=(2.0, 5.9), hunch=4.0),
)
VARIANTS['f'] = _variant(
    'c', style='c', budget=CROWD_BUDGET, height=1.66, bag=True, worn=False,
    body=dict(sw=0.166, chest=(1.240, 0.160, 0.106, 0.096), waist=(1.075, 0.148, 0.100, 0.090), hip=(0.925, 0.158, 0.096, 0.104),
              seat=(0.840, 0.158, 0.094, 0.108), belly=0.010, arm_r=0.045, fore_r=0.039, thigh_r=0.070, knee_r=0.054, calf_r=0.050, stoop=0.008),
    head=dict(s=1.0, jaw_w=1.08, cheek_w=1.08, neck_w=1.1, jaw_sq=0.1, nose=1.0, nose_w=1.1,
              feat=dict(brow=0.9, glabella=1.0, cheekbones=0.9, hollows=0.8, chin=0.9, jawangle=1.0, upperlip=1.1, lowerlip=1.2, nostrils=1.0)),
    coat=dict(hem=None, jacket=0.90, flare=0.07, collar=(0.034, 0.012), col='#4c2f2b', sleeve_puff=1.14),
    hat='cap', hair=dict(style='crop', thick=0.9), trousers='#33302c', shoe='black', skin='#9a7460', hair_col='#2a201a', grey=0.15,
    face=dict(under_eye=('#5a4048', 0.36), brow='#2a201a', brow_w=1.0, lip_up='#7c5048', lip_lo='#865a50', iris='#32281e', age=0.4,
              stubble=('#3a2e28', 0.0), nostril='#3a2620', rim=('#7a5248', 0.2)),
    housing='#4e4c46', grime=0.4,
    idle=dict(breath=4.0, sway=0.8, head_bow=3.0, neck=5.0, elbow=8.0, clav_drop=4.0, blinks=(1.5, 4.1, 7.0), hunch=2.0),
)
# what the street's people do besides walk: A_Citizen_Wait (stood in a queue: the weight goes from foot to
# foot, a long look down the road for the bus, back to the ground) and A_Citizen_SitStep (sat on a bench
# or a stoop, forearms on the thighs, head down)
WAIT_T = 12.0
SIT = dict(seat=0.04, drop=0.44, shin=4.0, splay=9.0, lean=7.0, hands='clasp', head_up=9.0)
for _k in 'abcdef':
    VARIANTS[_k]['wait'] = True
    VARIANTS[_k]['sit'] = dict(SIT, blinks=VARIANTS[_k]['idle']['blinks'][:2])


# the Halcyon Rep (2.1): built by the citizens' kit, named for himself, sat on a dining chair
VARIANTS['rep'] = dict(
    name='HalcyonRep', anim='HalcyonRep', walk=False,
    sit=dict(seat=0.04, drop=0.46, shin=5.0, splay=8.0, lean=5.0, hands='clasp', head_up=-3.0, blinks=(2.6, 6.8)),
    height=1.78, body=dict(sw=0.172, neck_r=0.050, chest=(1.300, 0.160, 0.104, 0.092), waist=(1.115, 0.140, 0.094, 0.084),
                          hip=(0.960, 0.148, 0.090, 0.098), seat=(0.870, 0.150, 0.090, 0.102), arm_r=0.043, fore_r=0.037,
                          wrist_r=0.029, thigh_r=0.066, knee_r=0.050, calf_r=0.048, ankle_r=0.039, hip_x=0.086, foot_x=0.095),
    head=dict(s=1.0, jaw_w=1.04, cheek_w=1.0, neck_w=1.05, jaw_sq=0.3, nose=1.0, nose_w=1.0, ear=1.0, lid_open=0.24,
              feat=dict(brow=1.0, cheekbones=1.0, hollows=0.8, chin=1.1, jawangle=1.2, upperlip=1.0, lowerlip=1.0)),
    coat=dict(hem=None, jacket=0.86, flare=0.04, collar=(0.040, 0.012), col='#6c7074', sleeve_puff=1.0),
    hat=None, hair=dict(style='crop', thick=0.85),
    trousers='#5c6064', shoe='black', skin='#b08a72', hair_col='#2c2824', grey=0.1,
    face=dict(age=0.3, under_eye=('#7a5e60', 0.18), brow='#2c2824', brow_w=1.0, lip_up='#8c5a52', lip_lo='#94625a',
              iris='#4a5a64', smile_lines=0.25),
    housing='#c4c6c0', grime=0.0, tape=False, suit=dict(front=(0.36, 0.27, 0.125), back=(0.32, 0.24, 0.105)),
    idle=dict(breath=5.2, sway=0.2, head_bow=0.0, neck=2.0, elbow=5.0, clav_drop=2.0, blinks=(2.6, 6.8)),
)


# the Depot 9 night guard (2.6): a citizen's body in Halcyon's security uniform, a torch in his right hand
VARIANTS['guard'] = dict(
    name='DepotGuard', anim='DepotGuard', walk=True, guard=True,
    height=1.82, body=dict(sw=0.184, neck_r=0.056, chest=(1.300, 0.170, 0.110, 0.098), waist=(1.115, 0.154, 0.104, 0.090),
                          hip=(0.960, 0.156, 0.094, 0.102), seat=(0.870, 0.156, 0.092, 0.106), belly=0.008, arm_r=0.047, fore_r=0.041,
                          wrist_r=0.031, thigh_r=0.072, knee_r=0.055, calf_r=0.052, ankle_r=0.041, hip_x=0.090, foot_x=0.100, stoop=0.004),
    head=dict(s=1.02, jaw_w=1.08, cheek_w=1.0, neck_w=1.2, jaw_sq=0.35, nose=1.08, nose_w=1.1, ear=1.02, lid_open=0.22,
              feat=dict(brow=1.4, glabella=1.2, sockets=1.2, cheekbones=1.0, chin=1.2, jawangle=1.4, hollows=1.0, upperlip=0.9, lowerlip=0.9)),
    coat=dict(hem=None, jacket=0.90, flare=0.05, collar=(0.046, 0.012), col='#23272e', sleeve_puff=1.05),
    hat='cap', hair=dict(style='crop', thick=0.7),
    trousers='#1f2125', shoe='black', skin='#8c6a56', hair_col='#2a2624', grey=0.2,
    face=dict(stubble=('#3e3630', 0.3), age=0.45, under_eye=('#4e3a44', 0.4), brow='#2c2622', brow_w=1.3, lip_up='#7a5248',
              lip_lo='#80584e', iris='#2e2a24', forehead_lines=0.1),
    housing='#3e4246', grime=0.3, tape=False, suit=dict(front=(0.37, 0.275, 0.128), back=(0.33, 0.245, 0.108)),
    idle=dict(breath=5.0, sway=0.4, head_bow=1.0, neck=3.0, elbow=10.0, clav_drop=3.0, blinks=(2.1, 6.0)),
)


def guard_kit(b, C, front):
    """The guard's Halcyon badge clipped to the chest unit's top-left corner, and the torch in his right hand."""
    S = C.S
    fr = front.front.y * -1 if hasattr(front, 'front') else front
    cw = {'spine_03': 1.0}
    clip = Vector((S['wf'] / 2 + 0.004, -(fr + 0.006), S['zc_f'] + S['hf'] / 2 - 0.004))
    b.box(clip + Vector((0, -0.002, 0.0)), (0.012, 0.006, 0.022), cw, pk.R_METAL)
    c = clip + Vector((0.006, -0.004, -0.050))
    R = Matrix.Rotation(math.radians(-5), 3, 'Y')
    card = pk.sub(R_BADGE, 0.0, 0.3, 1.0, 1.0)
    plain = pk.sub(R_BADGE, 0.9, 0.95, 1.0, 1.0)
    b.box(c, (0.054, 0.0016, 0.086), cw, card, rot=R)
    # the torch: a long black rubber body along the hand, the head forward, its lens pale
    w = Vector(C.J['wrist'])
    hw = {'hand_r': 1.0}
    p0 = Vector((-w.x, w.y + 0.06, w.z - 0.075))
    p1 = Vector((-w.x - 0.004, w.y - 0.15, w.z - 0.09))
    b.loft([Ring(tuple(p0), prof(8, 0.019, 0.019, 0.019, 2.0), hw, a=Vector((1, 0, 0)), b=Vector((0, 0, 1))),
            Ring(tuple(p0.lerp(p1, 0.7)), prof(8, 0.019, 0.019, 0.019, 2.0), hw, a=Vector((1, 0, 0)), b=Vector((0, 0, 1))),
            Ring(tuple(p1), prof(8, 0.028, 0.028, 0.028, 2.0), hw, a=Vector((1, 0, 0)), b=Vector((0, 0, 1)))],
           R_CAP, cap_start=True, cap_end=True, cap_rect=plain, smooth=False)


class Citizen:
    def __init__(self, key):
        self.key = key
        self.V = V = VARIANTS[key]
        self.NAME = V.get('name', f'Citizen_{key.upper()}')
        self.style = V.get('style', key)   # whose cut and cloth the builder and the painter use (the crowd borrows a, b, c's)
        h = V['height']
        k = h / 1.68
        bk = dict(V['body'])
        self.B = B = pk.BodySpec(k=k, shoulder_z=1.37 * k, crotch=0.78 * k, knee_z=0.47 * k, ankle_z=0.085 * k,
                                 elbow_z=1.09 * k, wrist_z=0.882 * k, **bk)
        hd = dict(V['head'])
        s = hd.pop('s')
        self.H = pk.Head.scaled(s=s, eye=B.shoulder_z + 0.2105 * s, y0=-0.006 * s, **hd)
        self.J = B.joints(self.H)
        self.rows = B.torso_rows(*self._hem())
        self.S = pk.suit_spec(B, rows=self.rows, **V['suit'])

    def _hem(self):
        c = self.V['coat']
        if c.get('jacket'):
            return (c['jacket'] * self.B.k, 0.05), c['flare']
        return None, 0.0


# ---------------------------------------------------------------------------
# geometry
# ---------------------------------------------------------------------------

def skirt(b, C, z_top, z_hem, flare, uv, belt=False):
    """A coat's skirt round both legs, from the hips to its hem: 12 sides, a vent at the back; the front and back halves follow the thighs."""
    B, J = C.B, C.J
    hipz = J['hip'][2]
    zs = [z_top, (z_top + hipz) / 2, hipz - 0.06, (hipz + z_hem) / 2, z_hem + 0.004, z_hem]
    seat = B.seat

    def wf(z):
        t = smooth(hipz + 0.02, z_hem, z)

        def f(p):
            side = smooth(-0.03, 0.03, p.x)
            th = 0.75 * t
            return wsum({'pelvis': 1.0 - th}, {'thigh_l': th * side, 'thigh_r': th * (1 - side)})
        return f
    rings = []
    vl = []
    for i, z in enumerate(zs):
        t = smooth(z_top, z_hem, z)
        g = 1.0 + flare * t
        rx, rf, rb = seat[1] * 1.04 * g, seat[2] * 1.08 * g, seat[3] * 1.04 * g
        if i == len(zs) - 1:
            rx, rf, rb = rx * 0.94, rf * 0.94, rb * 0.94  # the hem turns in
        rings.append(Ring((0, 0.004, z), prof(12, rx, rf, rb, 2.1), wf(z)))
        vl.append(1.0 - (z_top - z) / (z_top - z_hem) * 0.98)
    b.loft(rings, uv, v_list=vl)
    if belt:
        z = B.waist[0]
        zz = [r[0] for r in C.rows]
        rx, rf, rb = (pk._interp(z, zz, [r[i] for r in C.rows]) for i in (1, 2, 3))
        bw = lambda p: {'spine_01': 0.6, 'spine_02': 0.4}  # noqa: E731
        o = prof(16, rx + 0.008, rf + 0.008, rb + 0.008, 2.2)
        i_ = prof(16, rx, rf, rb, 2.2)
        b.loft([Ring((0, 0, z - 0.018), o, bw), Ring((0, 0, z + 0.018), o, bw), Ring((0, 0, z + 0.018), i_, bw), Ring((0, 0, z - 0.018), i_, bw),
                Ring((0, 0, z - 0.018), o, bw)], R_LANYARD, v_list=[0.1, 0.9, 1.0, 1.0, 0.0], smooth=False)
        # the buckle, a little off centre, and the belt's tail hanging
        b.box((0.03, -(rf + 0.012), z), (0.04, 0.008, 0.04), bw, pk.R_METAL)
        b.ribbon([(0.055, -(rf + 0.012), z - 0.004), (0.07, -(rf + 0.006), z - 0.05), (0.072, -(rf + 0.002), z - 0.11)], [(0, -1, 0)] * 3, 0.03, 0.005,
                 lambda p: {'spine_01': 0.5, 'pelvis': 0.5}, R_LANYARD)


def flat_cap(b, H, uv):
    """A wool flat cap: a band round the head over the hairline, a flattened crown pulled forward, a short stiff brim."""
    hw = lambda p: {'head': 1.0}  # noqa: E731
    u_list = [j / pk.NCOL for j in range(pk.NCOL + 1)]
    rings = []
    for zl, out, fwd in ((1.618, 0.007, 0.0), (1.640, 0.010, 0.004), (1.662, 0.012, 0.012), (1.680, 0.008, 0.018)):
        pts = []
        for a in pk.COLS:
            z = H.Z(zl - (0.012 if abs(a) > 120 else 0.0) * (1 - (zl - 1.618) / 0.07))
            p = H.pt(a, z, out * H.sx)
            pts.append((p.x, -(p.y - fwd * H.sx * (0.5 + 0.5 * math.cos(math.radians(a)))), p.z))
        rings.append(Ring((0, 0, 0), pts, hw))
    top = H.W((0, pk.L_CY - 0.022, 1.689))
    b.loft(rings, uv, cap_end=True, cap_point=top, u_list=u_list, v_list=[0.0, 0.35, 0.7, 0.92])
    # the brim: a stiff curved strip forward of the band
    path = []
    for a in (-62, -40, -20, 0, 20, 40, 62):
        p = H.pt(a, H.Z(1.622), (0.030 - 0.012 * abs(a) / 62) * H.sx)
        path.append(tuple(p + Vector((0, 0, -0.004 * (1 - abs(a) / 62)))))
    b.ribbon(path, [(0, 0.25, 1)] * len(path), 0.034 * H.sx, 0.004, hw, pk.sub(uv, 0.0, 0.0, 0.5, 0.25))


def beanie(b, H, uv):
    """A knit beanie pulled down over the ears' tops: a folded cuff and a soft crown."""
    def edge(a):
        return H.Z(1.602 - 0.022 * smooth(60, 120, abs(a)))

    def off(a, s):
        return (0.011 if s < 0.2 else 0.0085 - 0.002 * s) * H.sx
    pk.hair_shell(b, H, edge, H.crown + 0.006, off, s_list=(0.0, 0.16, 0.22, 0.5, 0.8, 0.97), uv=uv, cap_uv=pk.sub(uv, 0, 0.9, 1, 1),
                  crown_lift=0.012 * H.vs)


def shoulder_bag(b, C):
    """A leather shoulder bag on her left hip, its strap over her left shoulder (across the suit's strap)."""
    B, J = C.B, C.J
    bw = lambda p: {'pelvis': 0.6, 'spine_01': 0.4}  # noqa: E731
    c = Vector((B.seat[1] + 0.045, 0.045, J['hip'][2] + 0.02))
    R = Matrix.Rotation(math.radians(-8), 3, 'Z') @ Matrix.Rotation(math.radians(4), 3, 'Y')
    b.box(c, (0.06, 0.24, 0.18), bw, R_BADGE, rot=R)
    b.box(c + Vector((0.032, 0.0, 0.055)), (0.012, 0.235, 0.08), bw, pk.sub(R_BADGE, 0, 0.6, 1, 1), rot=R)  # the flap
    sx = 0.62 * B.sw + 0.025
    top = max(r[0] for r in C.rows if r[1] >= sx * 1.02) + 0.012
    path = [(c.x - 0.005, c.y - 0.11, c.z + 0.09), (B.chest[1] + 0.012, -0.03, B.chest[0] - 0.02), (sx + 0.03, -0.035, B.shoulder_z),
            (sx, 0.0, top), (sx + 0.02, 0.04, B.shoulder_z - 0.01), (B.chest[1] + 0.014, 0.05, B.chest[0] - 0.03), (c.x - 0.005, c.y + 0.11, c.z + 0.09)]

    def sw(p):
        if p.z > B.chest[0]:
            return wsum({'spine_03': 0.6}, sided('clavicle', 0.4, p))
        return {'spine_02': 0.5, 'spine_01': 0.5} if p.z > B.waist[0] else bw(p)
    nrm = [tuple((Vector(p) - Vector((0, 0, p[2] - 0.05))).normalized()) for p in path]
    b.ribbon(path, nrm, 0.026, 0.005, sw, R_LANYARD)


def bun(b, H, uv):
    c = H.W((0, pk.L_CY + 0.098, 1.548))
    pk.lock(b, [c + Vector((0, -0.012, 0.008)), c + Vector((0, 0.010, -0.002)), c + Vector((0, 0.022, -0.014))], [0.026 * H.sx, 0.03 * H.sx, 0.016 * H.sx],
            uv=uv, sides=6, flat=0.85)


def build(b, C):
    V, B, J, H = C.V, C.B, C.J, C.H
    coat = V['coat']
    hem, flare = C._hem()
    rows = C.rows
    z0, z1 = rows[0][0], rows[-1][0]
    pk.torso(b, rows, R_TOP, J, mod=B.torso_mod(), cap_start=True, cap_point=(Vector((0, 0.0, z0 + 0.02)), None),
             v_list=[(r[0] - z0) / (z1 - z0) for r in rows])
    pk.collar_band(b, B, h=coat['collar'][0], out=coat['collar'][1], uv=R_COLLAR, open_front=True)
    if coat.get('hem'):
        skirt(b, C, B.hip[0] + 0.02, coat['hem'] * B.k, coat['flare'], R_A, belt=coat.get('belt', False))
    m0 = b.mark()
    pk.body_arm(b, B, J, uv=R_SLEEVE, puff=coat.get('sleeve_puff', 1.0))
    pk.hand(b, J, s=B.hand_s, fat=1.08 if C.style == 'a' else 1.0, turn=36, curl=1.05)
    pk.body_leg(b, B, J, uv=R_PANTS, hem_bunch=1.1 if V['trousers'] == 'denim' else 1.0)
    if V['shoe'] == 'sneaker':
        pk.boot(b, J, s=1.0 * B.k, w=1.02, shaft_top=0.085, sole=0.022, heel=0.022, toe=1.04)
    else:
        pk.boot(b, J, s=0.98 * B.k, w=0.95, shaft_top=0.090, sole=0.014, heel=0.026, toe=1.06)
    b.mirror_from(*m0)
    pk.build_head(b, H)
    pk.hair_style(b, H, V['hair'])
    if V.get('bun'):
        bun(b, H, pk.R_HAIR)
    if V['hat'] == 'cap':
        flat_cap(b, H, R_LANYARD)
    elif V['hat'] == 'beanie':
        beanie(b, H, R_LANYARD)
    if V.get('bag'):
        shoulder_bag(b, C)
    front, back = pk.suit(b, C.S)
    if V.get('guard'):
        guard_kit(b, C, front)
    spots = pk.housing_sticker_spots(C.S, front, back)
    # 2017: the maker's wordmark is moulded on each panel's chin (peoplekit.paint_panel); the
    # roundel and the depot's inspection label are stickers on the chin's ends
    cs = pk.chin_size(C.S)
    pk.sticker(b, *spots['chin_l'], cs, 'halcyon', 0)
    if not V.get('worn'):
        pk.sticker(b, *spots['b_chin_r'], cs * C.S['hb'] / C.S['hf'], 'label', 0)
    if V.get('tape'):
        # grey tape over a cracked corner of the chest unit, two strips crossed
        c, n = spots['chin_r']
        c = c + Vector((0.012, 0, 0.012))
        for rot in (35, -40):
            R = Matrix.Rotation(math.radians(rot), 3, Vector(n))
            b.box(c + Vector(n) * 0.002, tuple(R @ Vector((0.075, 0.001, 0.022))), {'spine_03': 1.0}, pk.sub(pk.R_METAL, 0.3, 0, 1, 1),
                  rot=R)
    return front, back


# ---------------------------------------------------------------------------
# paint
# ---------------------------------------------------------------------------

def zrow(rows, z, n=128):
    z0, z1 = rows[0][0], rows[-1][0]
    return int(np.clip((z - z0) / (z1 - z0), 0, 1) * (n - 1))


def paint(C, path):
    V, B = C.V, C.B
    P = ck.Painter(256, seed={'a': 11, 'b': 23, 'c': 37, 'rep': 53, 'guard': 71, 'd': 89, 'e': 97, 'f': 113}[C.key])
    coat = V['coat']
    col = coat['col']
    # the coat / jacket round the torso
    if C.style == 'a':
        pk.cloth(P, R_TOP, col, amp=0.07, streaks=0.1, cell=6)
        pk.cloth(P, R_A, col, amp=0.07, streaks=0.12, cell=6)
        pk.cloth(P, R_SLEEVE, col, amp=0.07, streaks=0.08, cell=6)
        pk.cloth(P, R_COLLAR, col, amp=0.08, streaks=0.0)
    elif C.style == 'b':
        pk.cloth(P, R_TOP, col, amp=0.06, streaks=0.18, cell=8)
        pk.cloth(P, R_A, col, amp=0.06, streaks=0.2, cell=8)
        pk.cloth(P, R_SLEEVE, col, amp=0.06, streaks=0.12, cell=8)
        pk.cloth(P, R_COLLAR, col, amp=0.06, streaks=0.0)
    elif C.style == 'guard':
        # Halcyon's security blouson: a heavy navy-black twill, worn at the cuffs
        pk.cloth(P, R_TOP, col, amp=0.05, streaks=0.06, cell=5)
        pk.cloth(P, R_SLEEVE, col, amp=0.05, streaks=0.04, cell=5)
        pk.cloth(P, R_COLLAR, col, amp=0.05, streaks=0.0)
    elif C.style == 'rep':
        # a fine worsted, pressed: barely any texture, no wear
        pk.cloth(P, R_TOP, col, amp=0.03, streaks=0.0, cell=4)
        pk.cloth(P, R_SLEEVE, col, amp=0.03, streaks=0.0, cell=4)
        pk.cloth(P, R_COLLAR, col, amp=0.03, streaks=0.0)
    else:
        pk.cloth(P, R_TOP, col, amp=0.08, streaks=0.1, cell=5)
        pk.cloth(P, R_SLEEVE, col, amp=0.08, streaks=0.06, cell=5)
        pk.knit(P, R_COLLAR, '#262b33', rib=2)
    W = 128
    reg = P.region(R_TOP)
    if C.style == 'rep':
        # the trousers below the jacket's hem (the trunk under it), the jacket's two buttons,
        # the white shirt's V at the neck and a charcoal tie down it, the breast pocket's welt
        hz = zrow(C.rows, coat['jacket'] * B.k)
        tr = ck.Painter(256, seed=59)
        pk.cloth(tr, R_TOP, V['trousers'], amp=0.03, streaks=0.0, cell=4)
        reg[:hz] = tr.region(R_TOP)[:hz]
        P.hline(R_TOP, hz, 0.7)
        P.rect_mul(R_TOP, 63, hz + 1, 65, 104, 0.8)          # the jacket's front edges
        for y in (hz + 18, hz + 34):
            P.rect_set(R_TOP, 66, y, 68, y + 2, '#26282a')
        for y in range(104, 128):                            # the V: shirt and tie
            w = 1 + (y - 104) // 3
            P.rect_set(R_TOP, 64 - w, y, 64 + w, y + 1, '#e4e2dc')
            P.rect_set(R_TOP, 63, y, 65, y + 1, '#2e3034')
        P.rect_mul(R_TOP, 40, 96, 52, 97, 0.7)               # breast pocket
    elif C.style == 'guard':
        # his uniform trousers below the blouson's ribbed hem, the zip, two chest pocket flaps, a
        # pale-grey HALCYON tab on the left breast (the unit covers most of it), epaulettes' seams
        hz = zrow(C.rows, coat['jacket'] * B.k)
        tr = ck.Painter(256, seed=73)
        pk.cloth(tr, R_TOP, V['trousers'], amp=0.04, streaks=0.05, cell=5)
        reg[:hz] = tr.region(R_TOP)[:hz]
        for y in range(hz, hz + 4):
            P.hline(R_TOP, y, 0.8 if y % 2 else 1.02)
        P.rect_set(R_TOP, 63, hz + 4, 65, 124, '#3a3e44')
        P.rect_mul(R_TOP, 42, 98, 56, 101, 0.7)
        P.rect_mul(R_TOP, 72, 98, 86, 101, 0.7)
        P.rect_set(R_TOP, 74, 104, 84, 106, '#8a8c88')
    elif C.style == 'c':
        # jeans below the jacket's hem (the trunk under it), a ribbed hem band
        hz = zrow(C.rows, coat['jacket'] * B.k)
        jn = ck.Painter(256, seed=5)
        pk.denim(jn, R_TOP, '#3a4456')
        reg[:hz] = jn.region(R_TOP)[:hz]
        for y in range(hz, hz + 5):
            P.hline(R_TOP, y, 0.82 if y % 2 else 1.04)
        P.rect_mul(R_TOP, 62, hz + 5, 66, 124, 0.7)          # the zip
        P.rect_set(R_TOP, 63, hz + 5, 65, 124, '#5a5a58')
        P.rect_mul(R_TOP, 40, hz + 10, 54, hz + 26, 0.85)    # patch pockets
        P.rect_mul(R_TOP, 74, hz + 10, 88, hz + 26, 0.85)
    else:
        # the placket and buttons down the front (u 0.5), pockets, a sagging hem
        P.rect_mul(R_TOP, 63, 0, 65, 128, 0.72)
        for y in range(18, 120, 16):
            P.rect_set(R_TOP, 66, y, 68, y + 2, '#1c1a18' if C.style == 'a' else '#2a2618')
        rA = P.region(R_A)
        rA[:, 31:33] *= 0.7
        for y in range(40, 64, 12):
            P.rect_set(R_A, 34, y, 36, y + 2, '#1c1a18')
        P.rect_mul(R_A, 12, 30, 24, 33, 0.7)   # pocket flaps
        P.rect_mul(R_A, 40, 30, 52, 33, 0.7)
        for y in range(0, 4):
            P.hline(R_A, y, 0.75 + 0.06 * y)
    if C.key != 'rep':  # spotless: no rain, no wear
        # rain: darker wet shoulders and a dark wet hem
        reg[100:] *= np.linspace(1.0, 0.82, 28)[:, None, None]
        for _ in range(30):
            P.blob(R_TOP, P.rng.integers(0, W), P.rng.integers(80, 128), P.rng.uniform(0.6, 2.0), P.rng.uniform(0.6, 2.6), P.rng.uniform(0.75, 0.92))
        P.speckle(R_TOP, 0.12, 0.18)
        sl = P.region(R_SLEEVE)
        sl[:6] *= 0.8                     # cuffs grubby
        sl[44:52] *= 0.9                  # the elbows worn
    # trousers
    if V['trousers'] == 'denim':
        pk.denim(P, R_PANTS, '#3a4456')
        P.blob(R_PANTS, 8, 34, 5, 6, 1.2, soft=0.9)
        P.blob(R_PANTS, 24, 34, 5, 6, 1.18, soft=0.9)
    else:
        pk.cloth(P, R_PANTS, V['trousers'], amp=0.06, streaks=0.1)
        P.vline(R_PANTS, 8, 0.8)
        P.vline(R_PANTS, 24, 0.82)
    for y in range(0, 10 if C.key != 'rep' else 0):
        P.hline(R_PANTS, y, 0.7 + 0.03 * y)   # wet hems
    # shoes
    if V['shoe'] == 'sneaker':
        P.fill(R_BOOT, '#5a5852')
        P.noise(R_BOOT, 3, 0.16)
        P.rect_set(R_BOOT, 0, 8, 32, 9, '#8a8478')
        P.fill(pk.R_SHAFT, '#54524c')
        P.fill(R_SOLE, '#9a9484')
        P.noise(R_SOLE, 2, 0.25)
        P.rect_mul(R_SOLE, 0, 0, 32, 3, 0.55)
    else:
        P.fill(R_BOOT, '#1c1a19')
        P.noise(R_BOOT, 4, 0.14)
        P.rect_mul(R_BOOT, 0, 16, 32, 24, 1.3)
        P.fill(pk.R_SHAFT, '#1a1817')
        P.fill(R_SOLE, '#121110')
    P.speckle(R_BOOT, 0.25, 0.18)
    P.fill(R_CAP, '#121110')
    # hat / belt / bag strap region (R_LANYARD) and the bag (R_BADGE, 2x below)
    if V.get('guard'):
        pk.cloth(P, R_LANYARD, '#1c2026', amp=0.05, streaks=0.0)
    elif V['hat'] == 'cap':
        pk.plaid(P, R_LANYARD, '#3e3a34', '#4e4840', '#2a2622', period=4, amp=0.35)
    elif V['hat'] == 'beanie':
        pk.knit(P, R_LANYARD, '#7a6230', rib=2, amp=0.1)
    else:
        pk.leather(P, R_LANYARD, '#4a2622')
    pk.paint_webbing(P, '#3e3c34' if C.key != 'c' else '#3a3a2e')
    skin = V['skin']
    P.fill(R_SKIN, skin)
    P.noise(R_SKIN, 4, 0.05)
    P.hline(R_SKIN, 14, 0.88)
    P.fill(pk.R_HAIR, V['hair_col'])
    P.noise(pk.R_HAIR, 3, 0.15)
    P.posterize(64)

    Q = pk.to_512(P)
    pal = dict(skin=skin, hair=V['hair_col'])
    pal.update(V['face'])
    pal.update(planes=1.0, bands=0.5, catch='#ece6dc', catch_k=0.9, catch_size=1.5, hairline_fuzz=0.004)
    pk.paint_face(Q, C.H, pal)
    pk.paint_hair_shell(Q, V['hair_col'], skin=skin, style=('crop' if V['hair']['style'] == 'crop' else 'strands'), part=V['hair'].get('part'),
                        grey=V.get('grey', 0.0), sheen=0.2, clumps=(0 if V['hair']['style'] == 'crop' else 8), edge=0.1)
    pk.paint_ears_lids(Q, ear=skin, lid=skin)
    Q.region(R2(pk.R_EAR))[:] *= 0.9
    Q.region(R2(pk.R_LID))[:] *= 0.88
    pk.paint_housing(Q, V['housing'], grime=V['grime'], label=not V.get('worn'))
    if V.get('worn'):
        hr = Q.region(R2(pk.R_HOUSING))
        for _ in range(40):  # scuffs and chips through to pale plastic
            Q.blob(R2(pk.R_HOUSING), Q.rng.integers(0, hr.shape[1]), Q.rng.integers(30, 96), Q.rng.uniform(0.5, 2.0), Q.rng.uniform(0.5, 1.5), 1.35)
    pk.paint_halcyon_decals(Q, wear=0.6 if V.get('worn') else 0.25)
    if V.get('bag'):
        r = R2(R_BADGE)
        pk.leather(Q, r, '#4a2622')
        Q.region(r)[-6:] *= 0.7
    if V.get('guard'):
        # his Halcyon card (2x, like Peter's): pale card, the teal band, a photo block, SECURITY's
        # red stripe, a barcode; the lens of his torch takes the card's plain corner
        reg = Q.region(R2(R_BADGE))
        Hh, Ww = reg.shape[:2]
        card = reg[int(Hh * 0.3):]
        ch = card.shape[0]
        card[:] = hexa('#c4c0b2')
        card[int(ch * 0.78):] = hexa('#2f6466')
        card[int(ch * 0.82):int(ch * 0.9), 6:Ww - 6] = hexa('#c4c0b2')
        card[int(ch * 0.4):int(ch * 0.72), 6:22] = hexa('#6e5a4c')
        card[int(ch * 0.3):int(ch * 0.36), :] = hexa('#8a2a22')
        for k, yy in enumerate((0.66, 0.58, 0.5)):
            card[int(ch * yy):int(ch * yy) + 2, 26:Ww - 6 - 6 * k] = hexa('#3a3a36')
        for x in range(6, Ww - 6):
            if (x * 7) % 5 < 3:
                card[int(ch * 0.08):int(ch * 0.24), x] = hexa('#1e1e1c')
        card *= (1 - 0.1 * Q.value_noise(Ww, ch, 4))[..., None]
        reg[-int(Hh * 0.05):, -int(Ww * 0.1):] = hexa('#e8e4d0')
    Q.posterize(64)
    return Q.save(path, f'T_{C.NAME}_D', ship=SHIP)


# ---------------------------------------------------------------------------
# takes
# ---------------------------------------------------------------------------

def leg_ik(hip, ankle, l1, l2):
    """Sagittal two-bone IK: thigh and calf angles (about +X, + = toward +Y, back) reaching ankle from hip; Vectors (y, z)."""
    dy, dz = ankle[0] - hip[0], ankle[1] - hip[1]
    d = min(math.hypot(dy, dz), (l1 + l2) * 0.9995)
    phi = math.atan2(dy, -dz)
    a = math.acos(max(-1.0, min(1.0, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))))
    beta = math.acos(max(-1.0, min(1.0, (l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2))))
    return phi - a, math.pi - beta


def walk_fn(C):
    """A_Citizen_Walk: a tired, even walk in place (see WALK_*), the feet planted while on the ground."""
    J, H = C.J, C.H
    blink = pk.blink_fn((0.35,), H.lid_open, None)
    hip = {s: Vector(J['hip']) for s in 'lr'}
    knee, ank = Vector(J['knee']), Vector(J['ankle'])
    l1 = (knee - hip['l']).length
    l2 = (ank - knee).length
    rest_hip = Vector((hip['l'].y, hip['l'].z))
    rest_ank = Vector((ank.y, ank.z))
    t0, k0 = leg_ik(rest_hip, rest_ank, l1, l2)
    foot_len = (Vector(J['ball']) - ank).length
    S = WALK_STRIDE

    def foot(p):
        """Ankle (y, z) relative to its rest and the foot's pitch (deg, + = toe down) at phase p (0 = heel strike, front)."""
        if p < WALK_STANCE:
            s = p / WALK_STANCE
            y = -S / 2 + S * s
            heel = 0.06 * smooth(0.55, 1.0, s) ** 1.4          # the heel lifts late in stance
            strike = 0.012 * (1 - smooth(0.0, 0.12, s))          # the heel's contact, toe still up
            pitch = math.degrees(math.asin(min(0.9, heel / foot_len))) - 14.0 * (1 - smooth(0.0, 0.14, s))
            return y, heel + strike, pitch
        s = (p - WALK_STANCE) / (1 - WALK_STANCE)
        e = s * s * (3 - 2 * s)
        y = S / 2 - S * e
        lift = 0.075 * math.sin(math.pi * min(1.0, s * 1.15)) + 0.06 * (1 - smooth(0.0, 0.3, s))
        pitch = 30.0 * (1 - smooth(0.0, 0.45, s)) - 12.0 * smooth(0.6, 1.0, s)
        return y, lift, pitch

    def pose(t):
        p = (t / WALK_T) % 1.0
        ph = {'l': p, 'r': (p + 0.5) % 1.0}
        ft = {s: foot(ph[s]) for s in 'lr'}
        # the hips ride as high as both legs allow (the bob comes from the legs), a little low
        reach = (l1 + l2) * 0.985
        hz = min(rest_hip.y - 0.006,
                 *[rest_ank.y + ft[s][1] + math.sqrt(max(0.0, reach * reach - (rest_ank.x + ft[s][0] - rest_hip.x) ** 2)) for s in 'lr'])
        bob = hz - rest_hip.y
        c = math.cos(2 * math.pi * p)
        sn = math.sin(2 * math.pi * p)
        rots, locs = pk.stand_rots(t, A_POSE, ARM_IN, breath=WALK_T, loop=WALK_T * 3, sway=0.0, br_amp=0.4, neck=6.0, head_bow=3.0, nod=0.0,
                                   head_turn=0.0, elbow=10.0, clav_drop=4.0, pelvis_shift=0.0)
        rots = [r for r in rots if r[0] not in ('pelvis', 'spine_01')]
        walk = [
            ('pelvis', (0, 0, 1), 4.0 * c),               # the hips turn with the leading leg
            ('pelvis', (0, 1, 0), 2.5 * sn),               # and drop on the swing side
            ('spine_01', (1, 0, 0), 3.0),                  # leaning into the walk
            ('spine_02', (0, 0, 1), -2.5 * c),
            ('spine_03', (0, 0, 1), -3.0 * c),             # the shoulders counter-turn
        ]
        arm_amp = 15.0 if C.key != 'b' else 11.0
        walk += [
            ('upperarm_l', (1, 0, 0), arm_amp * c * (0.5 if C.style == 'b' else 1.0)),
            ('upperarm_r', (1, 0, 0), -arm_amp * c),
            ('lowerarm_l', (1, 0, 0), -6.0 - 8.0 * max(0.0, -c)),
            ('lowerarm_r', (1, 0, 0), -6.0 - 8.0 * max(0.0, c)),
        ]
        for s in 'lr':
            y, z, pitch = ft[s]
            th, kn = leg_ik(Vector((rest_hip.x, hz)), Vector((rest_ank.x + y, rest_ank.y + z)), l1, l2)
            dth, dkn = math.degrees(th - t0), math.degrees(kn - k0)
            walk += [(f'thigh_{s}', (1, 0, 0), dth), (f'calf_{s}', (1, 0, 0), dkn), (f'foot_{s}', (1, 0, 0), -(dth + dkn) + pitch)]
        walk += [('neck_01', (1, 0, 0), -1.5 * math.cos(4 * math.pi * p)), ('head', (0, 0, 1), 2.0 * c)]
        return rots + walk, {'pelvis': (0.0, 0.0, bob)}, pk.lids(blink, t)
    return pose


def wait_fn(C):
    """A_Citizen_Wait: the idle with a queue's business over it (WAIT_T s loop)."""
    iv = C.V['idle']

    def bump(t, t0, t1, ease=0.9):
        """0 outside t0..t1, 1 inside, eased over `ease` s at each end."""
        return smooth(t0, t0 + ease, t) * (1.0 - smooth(t1 - ease, t1, t))

    def extra(t):
        look = bump(t, 2.2, 6.4)               # down the road, to their left
        back = bump(t, 8.2, 10.4, 0.7)         # a glance the other way
        shift = math.sin(2 * math.pi * t / WAIT_T)
        return [
            ('spine_02', (0, 0, 1), 5.0 * look - 3.0 * back),
            ('neck_01', (0, 0, 1), 14.0 * look - 9.0 * back),
            ('head', (0, 0, 1), 24.0 * look - 15.0 * back),
            ('head', (1, 0, 0), -5.0 * look),
            ('spine_01', (0, 1, 0), 1.6 * shift),
        ]

    return pk.idle(WAIT_T, A_POSE, arm_in=ARM_IN, breath=iv['breath'], sway=iv['sway'] * 2.2, sway_period=WAIT_T, head_bow=iv['head_bow'],
                   neck=iv['neck'], elbow=iv['elbow'] + 4.0, clav_drop=iv['clav_drop'], blinks=iv['blinks'], lid_open=C.H.lid_open,
                   hunch=iv.get('hunch', 0.0), pelvis_shift=0.03, extra=extra)


def ankle_track(ao, act, side='l'):
    """Measured: the ankle's y over the walk (for the stated speed)."""
    sc = bpy.context.scene
    ao.animation_data.action = act
    f0, f1 = (int(x) for x in act.frame_range)
    ys = []
    for f in range(f0, f1 + 1):
        sc.frame_set(f)
        ys.append((ao.matrix_world @ ao.pose.bones[f'calf_{side}'].tail).y)
    return ys


def build_variant(key):
    C = Citizen(key)
    V = C.V
    pk.new_scene()
    b = ck.Builder()
    front, back = build(b, C)
    body = b.to_object(f'SK_{C.NAME}', sharp_angle=55)
    scr_f = pk.suit_screen('screen_front', front, gain=SCREEN_GAIN)
    scr_b = pk.suit_screen('screen_back', back, gain=SCREEN_GAIN)
    img = paint(C, os.path.join(pk.ROOT, f'art/textures/T_{C.NAME}_D.png'))
    meshes = [(body, ck.make_material(f'M_{C.NAME}', img))] + pk.screen_pair_materials([scr_f, scr_b])
    iv = V['idle']
    pose = pk.idle(8.0, A_POSE, arm_in=ARM_IN, breath=iv['breath'], sway=iv['sway'], head_bow=iv['head_bow'], neck=iv['neck'], elbow=iv['elbow'],
                   clav_drop=iv['clav_drop'], blinks=iv['blinks'], lid_open=C.H.lid_open, hunch=iv.get('hunch', 0.0))
    takes = []
    if V.get('walk', True):
        takes.append(pk.Take('Walk', WALK_T, walk_fn(C), plant=False))
    if V.get('wait'):
        takes.append(pk.Take('Wait', WAIT_T, wait_fn(C), plant=True))
    if V.get('sit'):
        sit = V['sit']
        takes.append(lambda a: at.sit_step(a, V.get('anim', 'Citizen'), a_pose=A_POSE, arm_in=ARM_IN, lid_open=C.H.lid_open, **sit))
    # the crowd goes further down the ladder than the cast may (charkit.DECIMATE_LADDER stops at ~2,450):
    # seen from the far footway, its hands, shoes, limbs and the back of its head can give more
    stock = ck.decimate_to_budget
    if V.get('budget'):
        ck.decimate_to_budget = lambda obs, budget, **kw: stock(obs, budget, ladder=CROWD_LADDER, protect=('clavicle_',))
    try:
        ao, tris, actions = pk.finish(C.NAME, f'SK_{C.NAME}.glb', meshes, C.H, C.J, A_POSE, pose, 8.0, height=V['height'],
                                      takes=takes, anim=V.get('anim', 'Citizen'), budget=V.get('budget', pk.TRI_BUDGET))
    finally:
        ck.decimate_to_budget = stock
    if V.get('walk', True):
        ys = ankle_track(ao, actions[1])
        n = len(ys) - 1
        stance = int(round(WALK_STANCE * n))
        v = (max(ys[:stance + 1]) - min(ys[:stance + 1])) / (stance / 30.0)
        print(f'[{C.NAME}] walk: stance travel {max(ys[:stance + 1]) - min(ys[:stance + 1]):.3f} m, {v:.3f} m/s (WALK_SPEED {WALK_SPEED:.3f})')
    # the .blend before the previews: it never carries the preview studio, so a no-previews rebuild writes the same file
    pk.save_blend(C.NAME, img)
    pk.previews(C.NAME, V['height'], FLAGS, C.H, ao, actions)
    return tris


def main():
    keys = [KV['variant']] if 'variant' in KV else sorted(VARIANTS)
    for key in keys:
        build_variant(key)


main()
