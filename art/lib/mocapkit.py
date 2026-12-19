"""
mocapkit: motion capture as the base of a take's weight and timing (CMU BVH files under
art/mocap/cmu/; credit in art/mocap/cmu/README.md).

No rotation retarget: the CMU skeleton's rest pose and proportions are not the charkit rig's. A
clip is read with forward kinematics into joint positions (metres, the character's frame: +X its
left, -Y forward, +Z up, as Blender's characters), one cycle is cut out between two contacts of a
foot, its mean travel taken off (so a planted foot slides back at exactly the clip's own speed:
in place, and played at speed / stride in the game, no skate), its seam closed, and the result
sampled at any phase. A build script then puts the rig's limbs on those positions with its own
IK (art/lib/nightkit.py place_leg / place_arm), scaled to its proportions and exaggerated.

Pure Python + numpy: deterministic (no bpy), so a rebuild stays byte-identical.
"""

import math
import os

import numpy as np

#: CMU's length unit (the ASF's 0.45: 1/0.45 in) in metres
CMU_UNIT = 0.0254 / 0.45


class Bvh:
    """A BVH file: joints (name, parent, offset, channels) and frames."""

    def __init__(self, path):
        with open(path, 'r', encoding='ascii') as f:
            tok = f.read().split()
        self.names, self.parent, self.offset, self.chans = [], [], [], []
        i = 0
        stack = []
        last = -1
        while tok[i] != 'MOTION':
            t = tok[i]
            if t in ('ROOT', 'JOINT'):
                self.names.append(tok[i + 1])
                self.parent.append(stack[-1] if stack else -1)
                self.offset.append((0.0, 0.0, 0.0))
                self.chans.append([])
                last = len(self.names) - 1
                i += 2
            elif t == 'End':
                # an end site: a joint with no channels
                self.names.append(self.names[stack[-1]] + '_end')
                self.parent.append(stack[-1])
                self.offset.append((0.0, 0.0, 0.0))
                self.chans.append([])
                last = len(self.names) - 1
                i += 2
            elif t == '{':
                stack.append(last)
                i += 1
            elif t == '}':
                stack.pop()
                i += 1
            elif t == 'OFFSET':
                self.offset[last] = (float(tok[i + 1]), float(tok[i + 2]), float(tok[i + 3]))
                i += 4
            elif t == 'CHANNELS':
                n = int(tok[i + 1])
                self.chans[last] = tok[i + 2:i + 2 + n]
                i += 2 + n
            else:
                i += 1
        n_frames = int(tok[i + 2])
        self.dt = float(tok[i + 5])
        vals = np.array([float(v) for v in tok[i + 6:]], dtype=np.float64)
        width = sum(len(c) for c in self.chans)
        self.frames = vals.reshape(n_frames, width)
        self.index = {n: k for k, n in enumerate(self.names)}

    def positions(self):
        """World joint positions per frame (frames, joints, 3) in metres, in the CMU frame (Y up)."""
        F = self.frames.shape[0]
        J = len(self.names)
        out = np.zeros((F, J, 3))
        R = np.zeros((F, J, 3, 3))
        col = 0
        cols = []
        for c in self.chans:
            cols.append(col)
            col += len(c)
        for j in range(J):
            p = self.parent[j]
            off = np.array(self.offset[j]) * CMU_UNIT
            loc = np.zeros((F, 3))
            rot = np.tile(np.eye(3), (F, 1, 1))
            for k, ch in enumerate(self.chans[j]):
                v = self.frames[:, cols[j] + k]
                if ch.endswith('position'):
                    loc[:, 'XYZ'.index(ch[0])] = v * CMU_UNIT
                else:
                    rot = rot @ _axis_rot(ch[0], np.radians(v))
            if p < 0:
                out[:, j] = loc + off
                R[:, j] = rot
            else:
                out[:, j] = out[:, p] + np.einsum('fij,j->fi', R[:, p], off)
                R[:, j] = R[:, p] @ rot
        return out


def _axis_rot(axis, a):
    c, s = np.cos(a), np.sin(a)
    o, z = np.ones_like(a), np.zeros_like(a)
    if axis == 'X':
        m = [[o, z, z], [z, c, -s], [z, s, c]]
    elif axis == 'Y':
        m = [[c, z, s], [z, o, z], [-s, z, c]]
    else:
        m = [[c, -s, z], [s, c, z], [z, z, o]]
    return np.moveaxis(np.array(m), (0, 1), (-2, -1))


class Cycle:
    """
    One gait cycle of a clip in the character's frame (+X left, -Y forward, +Z up), in place.
    `joints`: {name: array (n, 3)} over the cycle's frames [0, n) (frame n is frame 0 again);
    `speed`: the clip's mean ground speed over it (m/s); `seconds`; `stride`: speed * seconds.
    """

    def __init__(self, joints, speed, seconds):
        self.joints = joints
        self.speed = speed
        self.seconds = seconds
        self.stride = speed * seconds
        self.n = next(iter(joints.values())).shape[0]

    def at(self, name, u):
        """Joint `name` at phase u (0..1, wrapping), linearly between frames."""
        a = self.joints[name]
        x = (u % 1.0) * self.n
        i = int(math.floor(x)) % self.n
        f = x - math.floor(x)
        return a[i] * (1 - f) + a[(i + 1) % self.n] * f


def cut_cycle(path, foot, names, start=0, end=None, contact_height=None, which=0):
    """
    Read `path`, cut one cycle between two consecutive strikes of joint `foot` (the frames where
    it comes down: its height falls under `contact_height`, by default 30 % of its range above its
    lowest), within frames [start, end); `which` picks the cycle (0 = the first whole one).
    The travel is taken off at the cycle's mean velocity, the heading turned onto -Y, the seam
    closed (the end's mismatch spread linearly over the cycle).
    """
    b = Bvh(path)
    P = b.positions()[start:end]
    j = b.index
    fy = P[:, j[foot], 1]
    lo, hi = np.percentile(fy, 2), np.percentile(fy, 98)
    thr = contact_height if contact_height is not None else lo + 0.3 * (hi - lo)
    down = [k for k in range(1, len(fy)) if fy[k - 1] > thr >= fy[k]]
    if len(down) < which + 2:
        raise ValueError(f'{os.path.basename(path)}: {foot} strikes at {down}: no cycle {which}')
    a, z = down[which], down[which + 1]
    seg = P[a:z + 1]
    n = z - a
    secs = n * b.dt
    hips = seg[:, j['Hips']]
    vel = (hips[-1] - hips[0]) / secs
    vel[1] = 0.0
    speed = float(np.hypot(vel[0], vel[2]))
    # the heading onto the character's -Y: CMU is Y up; its ground plane X, Z
    hx, hz = vel[0] / speed, vel[2] / speed
    t = np.arange(n + 1) * b.dt
    out = {}
    floor = float(np.min(P[:, [j[n2] for n2 in names if n2 in j], 1]))
    for nm in names:
        q = seg[:, j[nm]] - hips[0] - vel * t[:, None]
        # seam: frame n should equal frame 0
        miss = q[-1] - q[0]
        q = q - miss * (t[:, None] / secs)
        fwd = q[:, 0] * hx + q[:, 2] * hz
        side = q[:, 0] * hz - q[:, 2] * hx   # right of the heading (+), seen from above, Y up
        up = q[:, 1] + hips[0, 1] - floor
        # character frame: forward -Y, left +X, up +Z
        out[nm] = np.stack([side, -fwd, up], axis=1)[:n]
    return Cycle(out, speed, secs)


def _mirror_name(nm):
    if nm.startswith('Left'):
        return 'Right' + nm[4:]
    if nm.startswith('Right'):
        return 'Left' + nm[5:]
    return nm


def cut_half(path, names, lead='LeftFoot', start=0, end=None, which=0, contact_height=None):
    """
    A whole cycle from half of one (the short CMU runs hold one step or two): from a strike of
    `lead` to the next strike of the other foot, then the same half mirrored (left for right,
    x negated) for the second step. Symmetric by construction (a build adds its own limp).
    The travel comes off at the half's mean velocity; the seam (end of the mirrored half against
    the start) is closed as in cut_cycle.
    """
    b = Bvh(path)
    P = b.positions()[start:end]
    j = b.index
    other = _mirror_name(lead)

    def strikes(foot):
        fy = P[:, j[foot], 1]
        lo, hi = np.percentile(fy, 2), np.percentile(fy, 98)
        thr = contact_height if contact_height is not None else lo + 0.3 * (hi - lo)
        return [k for k in range(1, len(fy)) if fy[k - 1] > thr >= fy[k]]
    la = strikes(lead)
    lb = strikes(other)
    pairs = [(a, min(x for x in lb if x > a)) for a in la if any(x > a for x in lb)]
    if len(pairs) <= which:
        raise ValueError(f'{os.path.basename(path)}: no half cycle {which} ({lead} {la}, {other} {lb})')
    a, z = pairs[which]
    seg = P[a:z + 1]
    n = z - a
    secs = n * b.dt
    hips = seg[:, j['Hips']]
    vel = (hips[-1] - hips[0]) / secs
    vel[1] = 0.0
    speed = float(np.hypot(vel[0], vel[2]))
    hx, hz = vel[0] / speed, vel[2] / speed
    t = np.arange(n + 1) * b.dt
    floor = float(np.min(P[:, [j[x] for x in names if x in j], 1]))
    half = {}
    for nm in names:
        q = seg[:, j[nm]] - hips[0] - vel * t[:, None]
        fwd = q[:, 0] * hx + q[:, 2] * hz
        side = q[:, 0] * hz - q[:, 2] * hx
        up = q[:, 1] + hips[0, 1] - floor
        half[nm] = np.stack([side, -fwd, up], axis=1)
    out = {}
    for nm in names:
        m = half[_mirror_name(nm)] * np.array([-1.0, 1.0, 1.0])
        full = np.concatenate([half[nm][:n], m[:n + 1]], axis=0)
        # the side drift a half leaves (a mirrored second half doubles it back): close the seam
        tt = np.arange(2 * n + 1) / (2 * n)
        full = full - (full[-1] - full[0]) * tt[:, None]
        out[nm] = full[:2 * n]
    return Cycle(out, speed, 2 * secs)


def leg_length(path, side='Left'):
    """Hip to ankle of the clip's skeleton at rest (m): its thigh and shin offsets."""
    b = Bvh(path)
    return sum(math.sqrt(sum(c * c for c in b.offset[b.index[j]])) for j in (f'{side}Leg', f'{side}Foot')) * CMU_UNIT
