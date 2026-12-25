#!/usr/bin/env python3
"""
Build the demo's sound effects from public-domain (CC0) field recordings.

    python tools/sfx/build.py [id ...]      needs numpy scipy pyloudnorm, ffmpeg

recipes.py says what each asset id is made of: clips of FSD50K (Freesound recordings; only clips
whose own licence is CC0 1.0 are accepted, checked here against the dataset's metadata), cut to an
event, filtered, layered and timed. The game's synth of the same id (npm run audio:placeholders --
--all) may sit under a recording as a layer, and gives the length and loudness to match, so every
volume balanced in the scene data keeps its meaning. Output: public/assets/audio/sfx/<id>.ogg
(48 kHz mono) and tools/sfx/sources.json (what was used, by whom). Downloads are cached in
$SFX_CACHE (default /tmp/dl-sfx) and never committed.
"""
import json, os, subprocess, sys, tempfile, urllib.request, warnings
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, resample_poly, sosfilt, sosfiltfilt
import pyloudnorm as pyln

warnings.filterwarnings('ignore')
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
CACHE = os.environ.get('SFX_CACHE', '/tmp/dl-sfx')
SYNTH = os.path.join(ROOT, 'art/audio/placeholders')
OUT = os.path.join(ROOT, 'public/assets/audio/sfx')
SR = 48000
BASE = 'https://huggingface.co/datasets/Fhrozen/FSD50k/resolve/main/'
CC0 = 'http://creativecommons.org/publicdomain/zero/1.0/'
os.makedirs(CACHE, exist_ok=True)
os.makedirs(OUT, exist_ok=True)


def fetch(url, path):
    if not os.path.exists(path):
        urllib.request.urlretrieve(url, path + '.part')
        os.replace(path + '.part', path)
    return path


META = {}
for split in ('dev', 'eval'):
    p = fetch(BASE + f'metadata/{split}_clips_info_FSD50K.json', f'{CACHE}/{split}.json')
    for k, v in json.load(open(p)).items():
        META[k] = dict(v, split=split)
USED = {}


def clip(k):
    k = str(k)
    m = META[k]
    if m['license'] != CC0:
        raise SystemExit(f'clip {k} is not CC0: {m["license"]}')
    USED[k] = {'title': m['title'], 'uploader': m['uploader'], 'url': f'https://freesound.org/s/{k}/', 'license': 'CC0 1.0'}
    sr, x = wavfile.read(fetch(BASE + f'clips/{m["split"]}/{k}.wav', f'{CACHE}/{k}.wav'))
    x = x.astype(np.float64) / (32768 if x.dtype == np.int16 else 1)
    if x.ndim > 1:
        x = x.mean(1)
    if sr != SR:
        g = np.gcd(sr, SR)
        x = resample_poly(x, SR // g, sr // g)
    return filt(x, hp=28)


def synth(name):
    sr, x = wavfile.read(f'{SYNTH}/{name}.wav')
    return x.astype(np.float64) / 32768


def filt(x, hp=None, lp=None):
    if hp:
        x = sosfiltfilt(butter(2, hp, 'high', fs=SR, output='sos'), x)
    if lp:
        x = sosfiltfilt(butter(2, min(lp, 23000), 'low', fs=SR, output='sos'), x)
    return x


def env(x, ms=5):
    n = int(SR * ms / 1000)
    return np.sqrt(np.convolve(x * x, np.ones(n) / n, 'same'))


def onsets(x, gap=0.18, thr=0.22):
    """Starts of the loud events: where the level rises through thr of the clip's peak after a dip."""
    e = env(x, 6)
    top = np.percentile(e, 99.7)
    on, last, armed = [], -SR, True
    for i in range(0, len(e), 48):
        if armed and e[i] > thr * top and i - last > gap * SR:
            on.append(max(0, i - int(0.008 * SR)))
            last = i
            armed = False
        elif e[i] < 0.5 * thr * top:
            armed = True
    return on or [0]


def rate(x, r):
    if r == 1:
        return x
    n = int(len(x) / r)
    return np.interp(np.arange(n) * r, np.arange(len(x)), x)


def fade(x, a=0.002, b=0.05):
    x = x.copy()
    na, nb = min(len(x), int(a * SR)), min(len(x), int(b * SR))
    if na:
        x[:na] *= np.linspace(0, 1, na)
    if nb:
        x[-nb:] *= np.cos(np.linspace(0, np.pi / 2, nb)) ** 2
    return x


def gate(x, floor=-38):
    """A soft downward expander: what lies under floor dB of the peak is faded, not cut."""
    e = env(x, 15)
    k = np.clip((20 * np.log10(e / (e.max() + 1e-9) + 1e-9) - floor) / 12, -2, 0)
    g = 10 ** (k * 12 / 20)
    return x * np.convolve(g, np.ones(960) / 960, 'same')


def norm(x):
    return x / (np.abs(x).max() + 1e-9)


def layer(src, n, L):
    """One layer: {c: clip id | s: synth id, ev: nth event, at: start s in the clip, d, t, g dB, r rate, hp, lp, a, b, rev, dry}."""
    x = synth(L['s']) if 's' in L else clip(L['c'])
    if 'at' in L:
        x = x[int(L['at'] * SR):]
    elif 's' not in L:
        o = onsets(x)
        x = x[o[min(L.get('ev', 0), len(o) - 1)]:]
    x = rate(x, L.get('r', 1))
    if 'd' in L:
        x = x[:int(L['d'] * SR)]
    x = filt(x, L.get('hp'), L.get('lp'))
    if L.get('rev'):
        x = x[::-1]
    if 's' not in L and not L.get('raw'):
        x = gate(x)
    x = fade(norm(x), L.get('a', 0.002), L.get('b', min(0.25, 0.3 * len(x) / SR))) * 10 ** (L.get('g', 0) / 20)
    i = int(L.get('t', 0) * SR)
    y = np.zeros(max(n, 0))
    m = min(len(x), n - i)
    if m > 0:
        y[i:i + m] = x[:m]
    return y


def steady(x, n):
    """The start of the most even stretch of n samples (no lone bangs in a loop)."""
    if len(x) <= n:
        return 0
    h = SR // 4
    r = 20 * np.log10(np.array([np.sqrt(np.mean(x[i:i + h] ** 2)) for i in range(0, len(x) - h, h)]) + 1e-7)
    w = n // h
    best = min(range(max(1, len(r) - w)), key=lambda i: (r[i:i + w].max() - np.median(r[i:i + w])) + r[i:i + w].std())
    return best * h


def loop(spec, dur):
    """A seamless bed: each layer's steadiest stretch, its tail crossfaded (equal power) into its head."""
    n = int(dur * SR)
    out = np.zeros(n)
    for L in spec:
        x = synth(L['s']) if 's' in L else clip(L['c'])
        x = filt(rate(x, L.get('r', 1)), L.get('hp'), L.get('lp'))
        if 's' in L:
            x = np.resize(x, n)
        else:
            cf = min(int(L.get('cf', 1.5) * SR), len(x) // 3)
            if len(x) < n + cf:  # short clip: chain it, each join crossfaded
                y = x
                while len(y) < n + cf:
                    f = np.linspace(0, np.pi / 2, cf)
                    y = np.concatenate([y[:-cf], y[-cf:] * np.cos(f) + x[:cf] * np.sin(f), x[cf:]])
                x = y
            i = int(L['at'] * SR) if 'at' in L else steady(x, n + cf)
            i = min(i, len(x) - n - cf)
            x = x[i:i + n + cf]
            f = np.linspace(0, np.pi / 2, cf)
            head = x[:cf] * np.sin(f) + x[n:n + cf] * np.cos(f)
            x = np.concatenate([head, x[cf:n]])
        rms = np.sqrt(np.mean(x * x)) + 1e-9
        out += x / rms * 10 ** (L.get('g', 0) / 20)
    return out


def loud(x):
    y = np.pad(x, (0, max(0, SR // 2 - len(x))))
    return pyln.Meter(SR, block_size=0.4).integrated_loudness(y)


def limit(x, ceil_db):
    """Look-ahead peak limiter: transients keep their shape, no clipping."""
    c = 10 ** (ceil_db / 20)
    n = 96
    p = np.abs(x)
    pk = np.array([p[max(0, i - n):i + n].max() for i in range(0, len(p), 24)])
    g = np.interp(np.arange(len(p)), np.arange(len(pk)) * 24, np.minimum(1, c / (pk + 1e-9)))
    g = np.minimum(g, np.convolve(np.pad(g, 240, 'edge'), np.ones(481) / 481, 'valid')[:len(g)])
    return np.clip(x * g, -c, c)


def build(aid, R, asset):
    ref = synth(aid) if os.path.exists(f'{SYNTH}/{aid}.wav') else synth(R['like'])
    is_loop = bool(asset.get('loop'))
    d = R.get('d', len(ref) / SR)
    if is_loop:
        x = loop(R['mix'], d)
    else:
        x = sum(layer(None, int(d * SR), L) for L in R['mix'])
        x = fade(x, 0.001, min(0.08, d * 0.2))
    want = loud(ref) + R.get('lift', 0)
    for _ in range(3):
        x = x * 10 ** ((want - loud(x)) / 20)
        x = limit(x, R.get('ceil', -1.5))
    with tempfile.NamedTemporaryFile(suffix='.wav') as f:
        wavfile.write(f.name, SR, (x * 32767).astype(np.int16))
        subprocess.check_call(['ffmpeg', '-y', '-v', 'error', '-i', f.name, '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact', '-c:a', 'libvorbis', '-q:a', '5' if not is_loop else '4', f'{OUT}/{aid}.ogg'])
    return dict(seconds=round(d, 2), lufs=round(loud(x), 1), short=round(want - loud(x), 1), clips=[L['c'] for L in R['mix'] if 'c' in L])


if __name__ == '__main__':
    from recipes import RECIPES
    man = json.load(open(f'{ROOT}/src/data/assets.json'))
    man = man.get('assets', man)
    only = sys.argv[1:]
    p = f'{HERE}/sources.json'
    rep = json.load(open(p)) if os.path.exists(p) and only else {'sounds': {}, 'clips': {}}
    for aid, R in RECIPES.items():
        if only and aid not in only:
            continue
        r = build(aid, R, man.get(aid) or man[R['like']])
        rep['sounds'][aid] = {k: r[k] for k in ('seconds', 'lufs', 'clips')}
        print(aid, r, '<-- under' if r['short'] > 1.5 else '', flush=True)
    rep['clips'].update({str(k): v for k, v in USED.items()})
    rep['clips'] = {k: rep['clips'][k] for k in sorted({str(c) for s in rep['sounds'].values() for c in s['clips']}, key=int)}
    json.dump(rep, open(p, 'w'), indent=1, ensure_ascii=False)
    open(p, 'a').write('\n')
