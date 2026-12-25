#!/usr/bin/env python3
"""
What the demo's radios, televisions and loudspeakers play: music and an audience, never a voice
(the owner: no made-up mumbling). Public-domain recordings (CC0 clips of FSD50K: a
piano's single notes, theatre audiences), played through each set's own small speaker. Same cache,
licence check and credits as build.py; each loop's seam is a crossfade.

    python tools/sfx/sets.py
"""
import json, subprocess, tempfile
import numpy as np
from scipy.io import wavfile
import pyloudnorm as pyln
import build as b
from build import SR, clip, env, fade, filt, norm, rate

RNG = np.random.default_rng(1999)


def trim(x):
    e = env(x, 20)
    on = np.flatnonzero(e > 0.03 * e.max())
    return x[on[0]:on[-1]]


def loop(x, sec, xf=1.2):
    """`sec` of x, its last xf s folded over its first."""
    n, k = int(sec * SR), int(xf * SR)
    x = np.tile(x, int(np.ceil((n + k) / len(x))))[:n + k]
    w = np.sin(np.linspace(0, np.pi / 2, k))
    y = x[:n].copy()
    y[:k] = x[:k] * w + x[n:n + k] * w[::-1]
    return y


def wow(x, depth=0.004, hz=0.55):
    """A worn deck: the pitch leaning up and down."""
    t = np.arange(len(x)) / SR
    return np.interp(np.arange(len(x)) + depth * SR / (2 * np.pi * hz) * np.sin(2 * np.pi * hz * t), np.arange(len(x)), x)


def speaker(x, hp, lp, peak=1700, g=1.6):
    y = filt(filt(x, hp, lp), hp, lp)
    y = y + 0.6 * filt(y, peak * 0.75, peak * 1.3)
    return np.tanh(norm(y) * g) / np.tanh(g)


def hiss(n, db, hp=900, lp=5200):
    return norm(filt(RNG.standard_normal(n), hp, lp)) * 10 ** (db / 20)


def crackle(n, per_s, db):
    y = np.zeros(n)
    for i in RNG.integers(0, n - 60, int(per_s * n / SR)):
        y[i:i + 60] += RNG.uniform(-1, 1) * np.exp(-np.arange(60) / 9)
    return filt(y, 500, 6000) * 10 ** (db / 20)


# a recorded piano (Manthey), one note in every few: midi note -> clip
PIANO = {45: 83116, 48: 83122, 51: 83127, 54: 83133, 63: 83129, 69: 83118, 72: 83124}
MEMO = {}


def key(note, sec):
    """A piano note from its nearest recorded neighbour, let go after `sec`."""
    if (note, sec) not in MEMO:
        k = min(PIANO, key=lambda n: abs(n - note))
        x = trim(clip(PIANO[k]))
        i = max(0, int(np.argmax(env(x, 5) > 0.15 * np.abs(x).max())) - 200)
        x = rate(x[i:], 2 ** ((note - k) / 12))
        MEMO[note, sec] = fade(norm(x[:int(sec * SR)]), 0.001, min(0.5, sec * 0.45))
    return MEMO[note, sec]


# a slow waltz of our own, sixteen bars: (bass, chord), then the tune as (beat, length, note)
CHORDS = ['Am', 'Dm', 'G', 'C', 'F', 'Dm', 'E', 'Am', 'Am', 'Dm', 'G', 'C', 'F', 'Dm', 'E', 'Am']
SHAPE = {'Am': (45, (57, 60, 64)), 'Dm': (50, (57, 62, 65)), 'G': (43, (55, 59, 62)), 'C': (48, (55, 60, 64)), 'F': (41, (57, 60, 65)), 'E': (40, (56, 59, 62))}
TUNE = [
    [(0, 2, 76), (2, 0.5, 74), (2.5, 0.5, 72)], [(0, 2, 77), (2, 1, 76)], [(0, 1.5, 74), (1.5, 0.5, 72), (2, 1, 71)], [(0, 3, 76)],
    [(0, 1.5, 72), (1.5, 0.5, 71), (2, 1, 69)], [(0, 1, 69), (1, 1, 71), (2, 1, 72)], [(0, 2, 71), (2, 1, 68)], [(0, 3, 69)],
    [(0, 1, 76), (1, 1, 81), (2, 1, 79)], [(0, 2, 77), (2, 0.5, 76), (2.5, 0.5, 74)], [(0, 1, 74), (1, 1, 79), (2, 1, 77)], [(0, 2, 76), (2, 1, 72)],
    [(0, 1.5, 69), (1.5, 0.5, 71), (2, 1, 72)], [(0, 2, 74), (2, 1, 65)], [(0, 1, 64), (1, 1, 68), (2, 1, 71)], [(0, 3, 69)],
]


def waltz(beat=0.6, up=0):
    """The piece on a ring (what rings past the end lands on the start: no seam)."""
    n = round(16 * 3 * beat * SR)
    y = np.zeros(n)

    def put(t, x, db):
        i = (np.arange(len(x)) + round((t + RNG.uniform(0, 0.014)) * SR)) % n
        np.add.at(y, i, x * 10 ** (db / 20))
    for bar, name in enumerate(CHORDS):
        low, chord = SHAPE[name]
        t = bar * 3 * beat
        put(t, key(low + up, 1.5), -7 + RNG.uniform(-1, 1))
        for q in (1, 2):
            for c in chord:
                put(t + q * beat, key(c + up, 0.55), -15 - q + RNG.uniform(-1, 1))
        for at, d, note in TUNE[bar]:
            # the hand leans on the first of the bar and lingers before the last
            put(t + (at + (0.06 if at >= 2 else 0)) * beat, key(note + up, d * beat + 0.5), -2 - 1.5 * (at > 0) + RNG.uniform(-1, 1))
    return y


def radio():
    x = waltz()
    return speaker(np.tile(x, 2), 220, 3600)[-len(x):] + hiss(len(x), -33) + crackle(len(x), 5, -18)


def tv_night():
    x = waltz(0.78, -5)
    return speaker(np.tile(x, 2), 180, 2800, 1100)[-len(x):] + hiss(len(x), -40)


def tv_show():
    """The living-room set: a studio audience, a sting of piano between."""
    y = np.zeros(int(26 * SR))
    for t, k, db in ((0.6, 371562, -2), (7.4, 262980, -5), (12.2, 262982, -6), (17.0, 262976, -3), (22.4, 262979, -8)):
        c = fade(norm(trim(clip(k)))[:int(4.4 * SR)], 0.05, 1.2) * 10 ** (db / 20)
        i = int(t * SR)
        c = c[:len(y) - i]
        y[i:i + len(c)] += c
    m = norm(waltz(26 / 48, 3)) * 10 ** (-9 / 20)
    return speaker(y + m, 260, 3200) + hiss(len(y), -40)


def pa():
    """A loudspeaker on a pole, streets away: its two-note chime, twice, and the echo off the blocks."""
    y = np.zeros(int(22 * SR))
    hi, lo = norm(trim(clip(83124))), norm(trim(clip(83118)))
    for t0, g in ((0.8, 1), (11.6, 0.8)):
        for t, n in ((0, hi), (0.75, lo)):
            for k, (d, e) in enumerate(((0, 1), (0.42, 0.45), (0.97, 0.22), (1.6, 0.1))):
                c = fade(n[:int(2.2 * SR)], 0.002, 1.2) * g * e
                i = int((t0 + t + d) * SR)
                y[i:i + len(c)] += filt(c, None, 3200 - 600 * k)
    return loop(speaker(y, 420, 2600, 1500) + hiss(len(y), -46, 500, 2400), 20)


def under_breath():
    """Leah counting under her breath: only the breath of it."""
    return loop(filt(norm(trim(clip(340985))), 700, 5200), 4.0, 0.6) + hiss(int(4 * SR), -24, 1200, 4200)


# id: (what plays, its loudness in LUFS: the level the scenes' volumes were balanced on)
SETS = {'amb.shop.radio': (radio, -27), 'amb.apt.tv.bed': (tv_night, -27), 'amb.1_4.tv': (tv_show, -20), 'amb.street.pa': (pa, -26), 'sfx.1_4.count': (under_breath, -28)}

if __name__ == '__main__':
    src = f'{b.HERE}/sources.json'
    book = json.load(open(src))
    for aid, (fn, want) in SETS.items():
        b.USED.clear()
        x = fn()
        m = pyln.Meter(SR)
        x = x * 10 ** ((want - m.integrated_loudness(np.tile(x, 2))) / 20)
        x = np.where(np.abs(x) > 0.5, np.sign(x) * (0.5 + 0.3 * np.tanh((np.abs(x) - 0.5) / 0.3)), x)
        with tempfile.NamedTemporaryFile(suffix='.wav') as w:
            wavfile.write(w.name, SR, x.astype(np.float32))
            subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', w.name, '-c:a', 'libvorbis', '-q:a', '4', f'{b.OUT}/{aid}.ogg'], check=True)
        lu = round(float(m.integrated_loudness(np.tile(x, 2))), 1)
        book['sounds'][aid] = {'seconds': round(len(x) / SR, 2), 'lufs': lu, 'clips': sorted(int(k) for k in b.USED)}
        book['clips'].update({str(k): v for k, v in b.USED.items()})
        print(aid, round(len(x) / SR, 2), 's', lu, 'LUFS, peak', round(20 * np.log10(np.abs(x).max()), 1))
    book['clips'] = {k: book['clips'][k] for k in sorted({str(c) for s in book['sounds'].values() for c in s['clips']}, key=int)}
    with open(src, 'w') as f:
        json.dump(book, f, indent=1, ensure_ascii=False)
        f.write('\n')
