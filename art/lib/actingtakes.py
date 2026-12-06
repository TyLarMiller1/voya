"""
Acting takes for the cast: the authored business that scenes play over (or instead of)
a character's idle, so the people of a scene do something with intent. Built on the
people kit's take API (peoplekit.key_take): a build script passes them to peoplekit.finish
as keyers, so they are keyed before the hidden-face cull and exported with the idle:

    pk.finish(NAME, ..., takes=[lambda ao: at.stir(ao, NAME, a_pose=A_POSE)])

(build_leah.py, which has no finish(), keys them itself before its cull and exports with
`export_takes`).

    sit_step(ao, ...)    A_<Name>_SitStep   sat on a back step: thighs over the edge,
                                            feet on the step below, forearms on the
                                            thighs, the hands past the knees (under the
                                            chest unit); `hands` 'clasp' (Leah) or 'lean'
                                            (Peter: in on his left elbow, toward her)
    stir(ao, ...)        A_<Name>_Stir      at the cooker: the right hand stirs a pan in
                                            slow circles, the left on the worktop's edge,
                                            the head down to the pot (Dana)
    wave(ao, ...)        A_<Name>_Wave      at a window: the right hand up by the glass,
                                            a small slow wave, the body still (June)
    gesture(ao, ...)     A_<Name>_Talk      a talking beat: the right forearm comes up,
                                            an open hand turns out and settles; starts and
                                            ends on the idle's own pose, so the game can
                                            cross-fade in and out of it. take='Talk2',
                                            beats=2: the other hand, a point made twice;
                                            over stir_pose: A_Dana_StirTalk

Conventions (charkit.key_idle): rotations are (bone, armature-space axis, degrees), in
order, parents first, through each bone's head; the character faces -Y, +X is their
left, +Z up. A positive turn about +X tips a bone's tip toward -Y (forward) when it
points up and toward +Y when it points down. Every take keys every deform bone but the
jaw (the game drives the jaw: talk()). The sit take is authored in place: the origin
stays under the hips at the tread's height (the runtime places the character there),
the pelvis dropped so the hips sit `seat` m above it and the feet rest `drop` m lower.

Unreal: each take exports as its own AnimStack in SK_<Name>.fbx (peoplekit.export_fbx_takes,
read back by peoplekit.assert_takes); in Sequencer they are animation tracks on the actor.
"""

import math
import os

import bpy  # noqa: F401
import charkit as ck
import peoplekit as pk

UP = (0, 0, 1)


def _bone(ao, name):
    return ao.data.bones[name]


def _len(ao, name):
    b = _bone(ao, name)
    return (b.tail_local - b.head_local).length


def breathing(t, a_pose, arm_in, period=4.0, amp=1.0, blink=None, lid_open=0.18):
    """A quiet base for a held pose: breath through the chest and shoulders, arms brought
    down from the A-pose rest (the takes add their own arm work on top), blinks."""
    br = (0.5 - 0.5 * math.cos(2 * math.pi * t / period)) * amp
    rots = [
        ('spine_02', (1, 0, 0), -pk.BREATH_CHEST[0] * br),
        ('spine_03', (1, 0, 0), -pk.BREATH_CHEST[1] * br),
        ('clavicle_l', (0, 1, 0), -pk.BREATH_SHOULDER * br),
        ('clavicle_r', (0, 1, 0), pk.BREATH_SHOULDER * br),
        ('clavicle_l', (0, 0, 1), -4.0),
        ('clavicle_r', (0, 0, 1), 4.0),
        ('upperarm_l', (0, 1, 0), a_pose + arm_in),
        ('upperarm_r', (0, 1, 0), -a_pose - arm_in),
    ]
    lid = blink(t) if blink else lid_open
    return rots, br, {'eyelid_upper_l': (1, lid, 1), 'eyelid_upper_r': (1, lid, 1)}


def blinker(times, lid_open):
    """Blinks at `times` (s into the loop): shut in 0.1 s, held 0.05 s, open over 0.17 s."""
    def f(t):
        k = 0.0
        for t0 in times:
            d = t - t0
            if 0.0 <= d < 0.10:
                k = max(k, ck.smooth(0.0, 0.10, d))
            elif 0.10 <= d < 0.15:
                k = 1.0
            elif 0.15 <= d < 0.32:
                k = max(k, 1.0 - ck.smooth(0.15, 0.32, d))
        return lid_open + (1.0 - lid_open) * k
    return f


# ---------------------------------------------------------------------------
# sit on a step
# ---------------------------------------------------------------------------

def sit_step(ao, name, a_pose=30.0, arm_in=3.0, seconds=8.0, seat=0.10, drop=0.18, shin=6.0, splay=13.0,
             lean=7.0, hands="clasp", lid_open=0.18, blinks=(1.4, 5.2), head_up=-8.0):
    """
    Key A_<name>_SitStep. Leg angles are solved from the rig's own bone lengths so the
    feet land flat on the step `drop` m below the tread: hips `seat` m over it, the shins
    `shin` degrees forward of vertical, the knees `splay` degrees apart (wide enough that
    the chest unit settles between them). `lean`: the back's forward lean (degrees, spread
    over the spine; kept small, or the deep housing digs into the thighs); head_up turns the gaze back up
    to the yard. hands: 'clasp' (forearms along the thighs, hands hanging past the
    knees, fingers touching) or 'lean' (leaning in on the left elbow toward the person on the left,
    the right forearm across the right thigh).
    """
    hip = _bone(ao, 'thigh_l').head_local
    thigh = _len(ao, 'thigh_l')
    calf = _len(ao, 'calf_l')
    ankle_h = _bone(ao, 'calf_l').tail_local.z
    c = math.radians(shin)
    s = (calf * math.cos(c) - drop + ankle_h - seat) / thigh
    a = math.degrees(math.asin(max(-0.9, min(0.95, s))))
    t_rot = -(90.0 + a)            # thigh: from hanging to forward-and-up by a
    c_rot = 90.0 + a - shin         # calf: back down, `shin` forward of vertical
    f_rot = shin                    # foot flat again
    drop_z = hip.z - seat
    blink = blinker(blinks, lid_open)
    clasp = hands == 'clasp'

    def pose(t):
        base, br, lids = breathing(t, a_pose, arm_in, period=4.6, amp=0.8, blink=blink)
        sway = math.sin(2 * math.pi * t / seconds)
        rots = [
            # the back rounds forward over the knees, the shoulders with it
            ('spine_01', (1, 0, 0), lean * 0.45),
            ('spine_02', (1, 0, 0), lean * 0.3),
            ('spine_03', (1, 0, 0), lean * 0.25 + 0.6 * sway),
        ]
        if not clasp:
            # in toward her: the trunk leans to his left (+X) and turns a little to her
            rots += [('spine_01', (0, 1, 0), 5.0), ('spine_02', (0, 1, 0), 4.0), ('spine_03', (0, 0, 1), 10.0)]
        rots += base
        rots += [
            ('thigh_l', (1, 0, 0), t_rot), ('thigh_r', (1, 0, 0), t_rot),
            ('thigh_l', (0, 0, 1), splay), ('thigh_r', (0, 0, 1), -splay),
            ('calf_l', (1, 0, 0), c_rot), ('calf_r', (1, 0, 0), c_rot),
            ('foot_l', (1, 0, 0), f_rot), ('foot_r', (1, 0, 0), f_rot),
        ]
        if clasp:
            # upper arms forward and in, forearms down along the thighs to the hands
            # meeting between the knees; the hands turned palm to palm
            # the forearms laid along the thighs to the knees, the wrists over the kneecaps and
            # the hands hanging loose past them, fingers just touching: low under the chest
            # unit, out in front of the knees, never over its glass (assert_hands_clear)
            rots += [
                ('upperarm_l', (1, 0, 0), -54.0), ('upperarm_r', (1, 0, 0), -54.0),
                ('upperarm_l', (0, 1, 0), 2.0), ('upperarm_r', (0, 1, 0), -2.0),
                ('lowerarm_l', (1, 0, 0), -10.0 - 0.6 * br), ('lowerarm_r', (1, 0, 0), -10.0 - 0.6 * br),
                ('lowerarm_l', (0, 0, 1), -20.0), ('lowerarm_r', (0, 0, 1), 20.0),
                ('hand_l', (0, 1, 0), 18.0), ('hand_r', (0, 1, 0), -18.0),
                ('hand_l', (1, 0, 0), 44.0), ('hand_r', (1, 0, 0), 40.0),
            ]
        else:
            # left elbow down on the left knee, the forearm hanging over it, the hand loose;
            # the right forearm along the right thigh, the hand hanging off the knee
            rots += [
                ('upperarm_l', (1, 0, 0), -36.0), ('upperarm_l', (0, 1, 0), 0.0),
                ('lowerarm_l', (1, 0, 0), -34.0), ('lowerarm_l', (0, 0, 1), -6.0),
                ('hand_l', (1, 0, 0), 34.0),
                ('upperarm_r', (1, 0, 0), -38.0), ('upperarm_r', (0, 1, 0), -2.0),
                ('lowerarm_r', (1, 0, 0), -26.0 - 0.6 * br), ('lowerarm_r', (0, 0, 1), 14.0),
                ('hand_r', (0, 1, 0), -14.0), ('hand_r', (1, 0, 0), 26.0),
            ]
        rots += [
            ('neck_01', (1, 0, 0), head_up * 0.5 + 0.3 * br),
            ('head', (1, 0, 0), head_up * 0.5 + 0.8 * math.sin(2 * math.pi * t / (seconds / 2))),
            ('head', (0, 0, 1), 1.2 * sway),
        ]
        return rots, {'pelvis': (0, 0, -drop_z + 0.002 * br)}, lids

    return pk.key_take(ao, f'A_{name}_SitStep', seconds, 30, pose)


# ---------------------------------------------------------------------------
# stir a pan
# ---------------------------------------------------------------------------

def stir_pose(a_pose=30.0, arm_in=2.5, lid_open=0.2, blinks=(0.9, 3.1)):
    """The stir's pose function (t -> rots, locs, lids): stir() keys it, and gesture() can lay a
    talking hand over it (A_Dana_StirTalk: she talks without leaving the pan)."""
    blink = blinker(blinks, lid_open)

    def pose(t):
        base, br, lids = breathing(t, a_pose, arm_in, period=4.0, amp=0.9, blink=blink)
        ph = 2 * math.pi * t / 1.0
        cx, cz = math.cos(ph), math.sin(ph)
        rots = [
            ('spine_01', (1, 0, 0), 5.0), ('spine_02', (1, 0, 0), 4.0), ('spine_03', (1, 0, 0), 3.0 + 0.6 * cz),
            ('spine_03', (0, 0, 1), -4.0 + 1.5 * cx),
        ] + base + [
            # right: the upper arm forward, the forearm out over the pan; the circle comes
            # from the shoulder (swing) and the elbow (reach)
            ('upperarm_r', (1, 0, 0), -38.0 + 6.0 * cz), ('upperarm_r', (0, 0, 1), -4.0 + 9.0 * cx),
            ('lowerarm_r', (1, 0, 0), -52.0 - 8.0 * cz), ('lowerarm_r', (0, 0, 1), 18.0),
            ('hand_r', (1, 0, 0), 25.0), ('hand_r', (0, 1, 0), -15.0),
            # left: forward and down, the hand flat on the worktop's edge
            ('upperarm_l', (1, 0, 0), -24.0), ('upperarm_l', (0, 1, 0), -6.0),
            ('lowerarm_l', (1, 0, 0), -40.0), ('lowerarm_l', (0, 0, 1), -10.0),
            ('hand_l', (1, 0, 0), 50.0),
            ('neck_01', (1, 0, 0), 9.0), ('head', (1, 0, 0), 10.0 + 1.5 * cz), ('head', (0, 0, 1), -6.0),
        ]
        return rots, {'pelvis': (0.0, -0.012, 0.002 * br)}, lids

    return pose


def stir(ao, name, a_pose=30.0, arm_in=2.5, seconds=4.0, lid_open=0.2, blinks=(0.9, 3.1)):
    """Key A_<name>_Stir: four slow circles of the right hand over a pan 0.35-0.45 m in front
    at hob height (the loop is one circle per second), the left hand on the worktop's edge,
    weight forward, the head bowed to the pot."""
    return pk.key_take(ao, f'A_{name}_Stir', seconds, 30, stir_pose(a_pose, arm_in, lid_open, blinks))


# ---------------------------------------------------------------------------
# a small wave at a window
# ---------------------------------------------------------------------------

def wave(ao, name, a_pose=30.0, arm_in=4.0, seconds=3.0, lid_open=0.14, blinks=(2.2,)):
    """Key A_<name>_Wave: the right arm up, the hand by the glass at head height, the
    forearm rocking side to side (two small waves a loop, then a stillness), the head
    tipped up to whoever is out there; the rest of the body very still."""
    blink = blinker(blinks, lid_open)

    def pose(t):
        base, br, lids = breathing(t, a_pose, arm_in, period=2.8, amp=0.7, blink=blink)
        u = t / seconds
        # two rocks of the hand over the first 60 % of the loop, then held
        w = math.sin(2 * math.pi * 2 * min(u, 0.6) / 0.6) * (1.0 if u < 0.6 else 0.0)
        rots = base + [
            ('upperarm_r', (1, 0, 0), -70.0), ('upperarm_r', (0, 0, 1), -32.0),
            ('lowerarm_r', (1, 0, 0), -72.0), ('lowerarm_r', (0, 1, 0), -8.0 + 14.0 * w),
            ('hand_r', (1, 0, 0), -15.0), ('hand_r', (0, 1, 0), 10.0 * w),
            ('upperarm_l', (1, 0, 0), -4.0), ('lowerarm_l', (1, 0, 0), -10.0),
            ('neck_01', (1, 0, 0), -4.0), ('head', (1, 0, 0), -6.0), ('head', (0, 1, 0), 3.0),
        ]
        return rots, {'pelvis': (0.0, 0.0, 0.002 * br)}, lids

    return pk.key_take(ao, f'A_{name}_Wave', seconds, 30, pose)


# ---------------------------------------------------------------------------
# a talking gesture
# ---------------------------------------------------------------------------

def gesture(ao, name, idle_fn, seconds=2.4, side='r', size=1.0, take='Talk', beats=1, lean=0.0):
    """Key A_<name>_<take> (default A_<name>_Talk): the idle (idle_fn, the character's own
    pose_fn, or another take's, e.g. stir_pose) with `beats` beats of the `side` hand on top:
    the forearm lifts, the open hand turns palm up and out, holds, settles back (a second beat
    smaller, the hand never fully down between: a point made twice). `lean` (degrees) brings the
    chest forward a little into each beat, toward whoever they talk to. Starts and ends exactly
    on the idle's t=0 pose (a clean cross-fade).

    Variants (1.4 r4, ART #12: the family stood stiff through their lines): A_<Name>_Talk2, the
    other hand, two beats; A_Dana_StirTalk, her free left hand over the stir."""
    sg = 1.0 if side == 'l' else -1.0

    def env(u):
        if beats <= 1:
            return math.sin(math.pi * min(1.0, u / 0.85)) ** 1.5 if u < 0.85 else 0.0
        # two beats: up, half down, up again smaller, down by 0.9 of the loop
        if u >= 0.9:
            return 0.0
        k = u / 0.9
        a = math.sin(math.pi * min(1.0, k / 0.5)) ** 1.5 if k < 0.5 else 0.0
        b = 0.8 * math.sin(math.pi * max(0.0, (k - 0.35) / 0.65)) ** 1.5 if k > 0.35 else 0.0
        return max(a, b, 0.45 * min(1.0, k / 0.2) * min(1.0, (1 - k) / 0.2) if 0.2 < k < 0.8 else 0.0)

    def pose(t):
        rots, locs, *rest = idle_fn(t)
        u = t / seconds
        e = env(u)
        rots = list(rots) + [
            # the elbow out a little and the forearm kept off the body's centre line: the open
            # hand turns out beside the chest unit, never across its glass (assert_hands_clear)
            ('upperarm_' + side, (1, 0, 0), -16.0 * e * size), ('upperarm_' + side, (0, 1, 0), -8.0 * sg * e * size),
            ('lowerarm_' + side, (1, 0, 0), -58.0 * e * size), ('lowerarm_' + side, (0, 0, 1), -sg * 4.0 * e * size),
            ('hand_' + side, (0, 1, 0), sg * 55.0 * e * size), ('hand_' + side, (1, 0, 0), -10.0 * e * size),
            ('spine_03', (0, 0, 1), -sg * 3.0 * e), ('head', (1, 0, 0), -2.0 * e),
            ('spine_02', (1, 0, 0), lean * e), ('head', (0, 1, 0), sg * 2.5 * e),
        ]
        return (rots, locs, *rest)

    return pk.key_take(ao, f'A_{name}_{take}', seconds, 30, pose, post=None)


# ---------------------------------------------------------------------------
# export
# ---------------------------------------------------------------------------

def export_takes(name, glb_path, ao, meshes, takes):
    """Write the GLB (every take as an animation) and SK_<name>.fbx (one AnimStack per take,
    read back: exactly these takes), the idle first and the active action."""
    root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    ao.animation_data.action = takes[0]
    objs = [ao] + list(meshes)
    ck.export_glb(glb_path, objs)
    fbx = os.path.join(root, f'art/export/unreal/SK_{name}.fbx')
    pk.export_fbx_takes(fbx, objs, ao, takes)
    pk.assert_takes(fbx, [t.name for t in takes])
    return fbx
