#!/usr/bin/env python3
"""
Score the demo's four music loops from public-domain (CC0) recordings of real instruments: a cello
section and timpani (Versilian Studios), heavy guitar chords, a drum kit. Same cache, licence check
and credits as build.py. Every part is written into a ring (a tail past the end lands on the start),
so the loops have no seam; the lengths and tempos are the game's (CHASE_BPM 100, METAL_BPM 200: the
end card's title lands on bar 3, its buttons on the breakdown at bar 5).

    python tools/sfx/music.py
"""
import json, os, subprocess, tempfile
import numpy as np
from scipy.io import wavfile
from scipy.signal import fftconvolve
import pyloudnorm as pyln
import build as b
from build import SR, clip, env, fade, filt, norm, rate, synth

RNG = np.random.default_rng(1999)
CELLO = {}   # memo: (clip, rate) -> note


def hit(k, r=1.0, d=None, a=0.001, lead=0.004, hp=None, lp=None, cut=None):
    """A note from its attack: from where it reaches `cut` of its peak (or its onset), at rate r, d seconds long."""
    key = (k, r, d, a, lead, hp, lp, cut)
    if key not in CELLO:
        x = clip(k)
        e = env(x, 5)
        top = e.max()
        i = max(0, int(np.argmax(e > (cut or 0.12) * top) - lead * SR))
        x = rate(x[i:], r)
        if d:
            x = x[:int(d * SR)]
        CELLO[key] = fade(norm(filt(x, hp, lp)), a, min(0.4, 0.35 * len(x) / SR))
    return CELLO[key]


class Ring:
    def __init__(self, sec):
        self.n = round(sec * SR)
        self.x = np.zeros((self.n, 2))

    def add(self, t, y, db=0.0, pan=0.0):
        g = 10 ** (db / 20)
        i = np.arange(len(y)) + round(t * SR)
        th = (pan + 1) * np.pi / 4
        for c, w in ((0, np.cos(th)), (1, np.sin(th))):
            np.add.at(self.x[:, c], i % self.n, y * g * w * 1.414)


def room(x, sec, wet, lp=5000, hp=180):
    """A hall on a ring: circular convolution with a decaying stereo noise."""
    n = len(x)
    t = np.arange(int(sec * 2 * SR)) / SR
    out = x.copy()
    for c in (0, 1):
        ir = filt(RNG.standard_normal(len(t)) * np.exp(-6.9 * t / sec), hp, lp)
        ir = np.concatenate([np.zeros(int(0.018 * SR)), ir]) / np.sqrt((ir ** 2).sum())
        y = fftconvolve(np.tile(x[:, c], 3), ir)[n:2 * n] if len(ir) < n else x[:, c] * 0
        out[:, c] += wet * y
    return out


def drive(x, g):
    return np.tanh(x * g) / np.tanh(g)


def ringfilt(x, hp=None, lp=None):
    y = np.concatenate([x, x, x])
    y = np.stack([filt(y[:, c], hp, lp) for c in (0, 1)], 1)
    return y[len(x):2 * len(x)]


# ---- the end card: 8 bars at 200
E5 = 82.4


def metal():
    bpm, six = 200, 60 / 200 / 4
    bars = [
        [4, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 2, 0, 2, 0],
        [1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 1, 3, 0, 3, 3],
        [1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 2, 0, 2, 0],
        [1, 1, 1, 1, 3, 3, 3, 3, 2, 2, 2, 2, 5, 0, 0, 0],
        # the breakdown: half the speed, twice the weight
        [4, 0, 0, 0, 0, 0, 1, 1, 0, 0, 1, 0, 1, 1, 0, 0],
        [6, 0, 0, 0, 0, 0, 2, 2, 0, 0, 2, 0, 1, 1, 0, 0],
        [4, 0, 0, 0, 0, 0, 1, 1, 0, 0, 1, 0, 1, 1, 0, 0],
        [7, 0, 0, 0, 3, 3, 0, 3, 3, 0, 2, 2, 1, 1, 1, 1],
    ]
    root = {1: 55, 2: 58.27, 3: 77.78, 4: 55, 5: 55, 6: 58.27, 7: 77.78}
    g = Ring(9.6)
    dr = Ring(9.6)
    takes = (11970, 11978, 11971, 11983)
    f = {11970: E5, 11978: 84.7, 11971: E5, 11983: 82.9}
    for bar, row in enumerate(bars):
        slow = bar >= 4
        for s, v in enumerate(row):
            t = (bar * 16 + s) * six
            if v:
                nxt = next((j for j in range(s + 1, 17) if j == 16 or row[j]), 16)
                ring = (nxt - s) * six if v >= 4 else min(nxt - s, 2) * six * 0.86
                for side, pan in ((0, -0.85), (1, 0.85)):     # double-tracked, hard left and right
                    k = takes[(side + 2 * ((bar + s) % 2)) % 4]
                    y = hit(k, root[v] / f[k] * (1.004 if side else 0.997), max(ring, 0.05) + 0.02, 0.0015, 0.0, cut=0.6)
                    g.add(t + side * 0.006 + RNG.uniform(0, 0.003), y, 0 if v >= 4 else -1.5 + RNG.uniform(-0.8, 0.5), pan)
                    g.add(t, filt(hit(k, root[v] / f[k] / 2, max(ring, 0.05) + 0.02, 0.002, 0.0, cut=0.6), None, 160), -7)   # the bass under it
                dr.add(t, hit(209904, 0.96, 0.3), -1.5)
                dr.add(t, hit(90623, 1.1, 0.16, lp=120), -8)
            elif s % 2 == 0 and not slow:
                dr.add(t, hit(209904, 0.96, 0.2), -7)
            if (s == 8) if slow else (s % 4 == 2):
                dr.add(t, hit(81652, 0.94 if slow else 1.02, 0.5), 1 if slow else -3 + RNG.uniform(-1, 0.5), 0.06)
                if slow:
                    dr.add(t, hit(83593, 0.85, 0.7), -4)
            if s % 4 == 0 and not (slow and s == 0):
                dr.add(t, hit(209865, 1.0, 0.5 if not slow else 0.9), -15 if not slow else -12, 0.45)
        if bar in (0, 2, 4, 5, 6, 7):
            dr.add(bar * 16 * six, hit(375496 if bar % 2 == 0 else 375497, 0.94, 3.0), -5 if bar in (0, 4) else -8, -0.35 if bar % 4 else 0.3)
        if bar == 3:                                           # the fill into it
            for j, (r, p) in enumerate(((1.0, 0.3), (1.0, 0.2), (0.85, 0), (0.85, -0.1), (0.7, -0.3), (0.7, -0.4))):
                dr.add((bar * 16 + 13 + j * 0.5) * six, hit(100940, r, 0.3), -5, p)
        if slow and bar % 2 == 0:
            dr.add(bar * 16 * six, filt(hit(430977, 0.8, 2.2), None, 110), -3)
    gx = np.stack([filt(drive(np.tile(g.x[:, c], 3), 1.6), 62, 5200)[g.n:2 * g.n] for c in (0, 1)], 1)
    mix = gx * 0.62 + drive(room(dr.x, 0.5, 0.16, 7000, 250), 1.1) * 0.9
    return drive(mix * 0.8, 1.2)


# ---- the chase: 4 bars at 100, sixteenths in the low cellos
LOW = {'E2': (372782, 372808, 83.0), 'C2': (372778, 372791, 65.5), 'G2': (372773, 372799, 98.0), 'B2': (372776, 372802, 124.3), 'D3': (372806, 372793, 147.0), 'A3': (372775, 372801, 219.9), 'E4': (372783, 372796, 329.8)}


def cello(ring, t, f, db, n, pan=-0.25, d=0.5):
    key = min(LOW, key=lambda k: abs(np.log(LOW[k][2] / f)))
    a, c, f0 = LOW[key]
    ring.add(t + RNG.uniform(-0.004, 0.006), hit(a if n % 2 else c, f / f0, d, 0.001, 0.01), db + RNG.uniform(-1.2, 0.8), pan)


def chase():
    beat, R = 0.6, Ring(9.6)
    E, F, G, Bb, B = 82.41, 87.31, 98.0, 116.54, 123.47
    figs = [[E, 0, E, F, E, 0, Bb, E, 0, E, F, E, 0, E, G, F], [E, 0, E, F, E, 0, B, Bb, 0, E, F, E, G, F, E, F]]
    for bar in range(4):
        for s, f in enumerate(figs[bar % 2]):
            t = bar * 4 * beat + s * beat / 4
            if f:
                acc = s % 4 == 0 or f > 110
                cello(R, t, f, 0 if acc else -5, s, -0.3)
                cello(R, t + 0.008, f / 2, -3 if acc else -8, s + 1, 0.25, 0.6)
            elif s % 8 == 1:
                R.add(t, hit(372773, 0.5, 0.2, hp=600), -17, 0.5)
        for q in range(4):
            t = (bar * 4 + q) * beat
            R.add(t, hit(369394, 1.0, 1.2), -1 if q == 0 else -6)
            R.add(t, hit(90623, 1.0, 0.3, lp=100), -4)
            if q == 3:
                R.add(t + 0.3, hit(369394, 1.12, 0.8), -7)
                R.add(t + 0.45, hit(369394, 1.12, 0.8), -5)
        R.add(bar * 4 * beat, hit(373914, 0.94, 2.4), -4, 0.1)
    # the held bass under it, leaning a semitone up over the second half
    for t, f in ((0, E / 2), (4.8, F / 2)):
        R.add(t - 0.05, fade(hit(372817, f / 65.4, 5.2, 0.25, cut=0.5), 0.3, 0.5), -8)
        R.add(t - 0.05, fade(hit(372860, f * 2 / 83, 5.2, 0.25, cut=0.5), 0.3, 0.5), -13, 0.4)
    return drive(ringfilt(room(R.x, 1.4, 0.35, 4200, 160), 34, 9000) * 0.55, 1.5)


def peak():
    R = Ring(19.2)
    notes = ((372863, 659.3 / 697, -3, -0.5), (372855, 698.5 / 490, -4, 0.4), (372855, 493.9 / 490, -4, 0.1), (372857, 1.0, -7, -0.2))
    for i in range(8):                                         # eight bows, each leaning in over the last
        t, lean = i * 2.4, (i % 8) / 8
        for k, r, db, pan in notes:
            up = 1.0595 if i % 4 == 3 else 1.0                 # every fourth climbs a semitone
            y = hit(k, r * up, 3.0, cut=0.4)
            R.add(t, fade(y * np.linspace(0.45, 1, len(y)), 0.35, 0.6), db + 5 * lean - 2, pan)
        R.add(t, hit(373919, 1.0, 2.2), -4 + 2 * lean, -0.1)
        R.add(t, hit(372754, 0.56, 1.0), -8)
        if i % 2:
            R.add(t + 1.2, hit(373920, 1.14, 1.6), -7, 0.2)
        if i in (3, 7):                                        # a roll swelling into the next phrase
            y = hit(373945, 1.0, 2.4, 0.4)
            R.add(t, y * np.linspace(0.05, 1, len(y)) ** 1.5, 0)
    return drive(ringfilt(room(R.x, 1.8, 0.45, 6000, 220), 60, 11000) * 0.6, 1.3)


def bed():
    """The cutscenes' bed: the section bowed at half speed, a semitone rubbing, dark air round it."""
    R = Ring(10.0)
    for t, k, r, db, pan in ((0, 372822, 0.5, 0, -0.2), (5.0, 372821, 0.5, -1, 0.15), (1.5, 372824, 0.25, -5, 0.4), (6.5, 372824, 0.25, -6, -0.4), (3.0, 372860, 0.53, -11, 0.5), (8.0, 372842, 0.5, -10, -0.5)):
        R.add(t, fade(hit(k, r, 7.5, 0.3, cut=0.3), 2.4, 2.8), db, pan)
    return ringfilt(room(R.x, 2.6, 0.6, 1800, 60), 38, 1500)


def lufs(x):
    return pyln.Meter(SR).integrated_loudness(np.tile(x, (2, 1) if x.ndim > 1 else 2))


if __name__ == '__main__':
    src = f'{b.HERE}/sources.json'
    book = json.load(open(src))
    for aid, fn in (('music.end.metal', metal), ('music.chase', chase), ('music.chase.peak', peak), ('amb.cine.bed', bed)):
        b.USED.clear()
        CELLO.clear()
        x = fn()
        x *= 10 ** ((lufs(synth(aid)) - lufs(x) - 0.0) / 20)
        pk = np.abs(x).max()
        if pk > 0.84:                                          # a limiter's worth of peaks, never a clip
            x = np.where(np.abs(x) > 0.6, np.sign(x) * (0.6 + 0.24 * np.tanh((np.abs(x) - 0.6) / 0.24)), x)
        with tempfile.NamedTemporaryFile(suffix='.wav') as w:
            wavfile.write(w.name, SR, x.astype(np.float32))
            subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', w.name, '-c:a', 'libvorbis', '-q:a', '5', f'{b.OUT}/{aid}.ogg'], check=True)
        book['sounds'][aid] = {'seconds': round(len(x) / SR, 2), 'lufs': round(float(lufs(x)), 1), 'clips': sorted(int(k) for k in b.USED)}
        book['clips'].update({str(k): v for k, v in b.USED.items()})
        print(aid, round(len(x) / SR, 2), 's', round(lufs(x), 1), 'LUFS', 'synth', round(lufs(synth(aid)), 1), 'peak', round(20 * np.log10(np.abs(x).max()), 1), 'raw', round(20 * np.log10(pk), 1))
    book['clips'] = {k: book['clips'][k] for k in sorted({str(c) for s in book['sounds'].values() for c in s['clips']}, key=int)}
    with open(src, 'w') as f:
        json.dump(book, f, indent=1, ensure_ascii=False)
        f.write('\n')
