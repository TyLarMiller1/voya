#!/usr/bin/env python3
"""Generate the voice of every spoken dialogue line with an offline TTS model.

    python tools/voices/generate.py                 every line that is missing or stale
    python tools/voices/generate.py --force         every line again
    python tools/voices/generate.py --only 1_3_010_peter,1_3_020_leah
    python tools/voices/generate.py --speaker okoye
    python tools/voices/generate.py --list          the plan (line, voice, settings, words), nothing made
    python tools/voices/generate.py --check         exit 1 if a line has no voice or its words/settings changed
    python tools/voices/generate.py --model-dir D   use weights already on disk (config.json, kokoro-v1_0.pth, voices/*.pt)

Reads   src/data/dialogue.json (the words, word for word; `type: "sound"` lines are not spoken)
        tools/voices/voices.json (the cast: speaker -> voice, speed, pitch; styles; per-line overrides)
Writes  public/assets/audio/voice/<line id>.ogg   the web file (mono Vorbis; vite.config.ts picks it up by name)
        art/audio/voice/<line id>.wav             the 48 kHz 16-bit mono source (Unreal: SW_<line id>); gitignored,
                                                  a run makes the missing ones again
        art/audio/voice/list.json                 what each file was made from (voice, settings, a hash of
                                                  the words) and its measured length, loudness and peak

Model: Kokoro-82M (Apache-2.0), run on the CPU, no network once the weights are cached. The model has
no sampling step, so the same words, voice and package versions give the same take; ffmpeg writes the
Ogg bit-exact. Setup (Python 3.10-3.12; spaCy has no 3.13 wheels yet):

    python3.12 -m venv .venv-voices && .venv-voices/bin/pip install -r tools/voices/requirements.txt
    .venv-voices/bin/python tools/voices/generate.py

ffmpeg (with libvorbis) must be on the PATH. The weights (~330 MB) and voices come from
huggingface.co/hexgrad/Kokoro-82M at the revision pinned in voices.json, into the Hugging Face cache.

Per line: the words with *emphasis* marks dropped and the names in voices.json `pronounce` spelled out
in phonemes -> the take at the speaker's speed (faster, within `fit`, when it would overrun the line's
authored `duration`) -> pitch by resampling -> silence trimmed to a short head and tail -> 48 kHz ->
levelled to `level.lufs` integrated (BS.1770) under a look-ahead limiter -> WAV -> Ogg.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import os
import re
import subprocess
import sys
from fractions import Fraction

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
DIALOGUE = os.path.join(ROOT, "src", "data", "dialogue.json")
CAST = os.path.join(ROOT, "tools", "voices", "voices.json")
WEB_DIR = os.path.join(ROOT, "public", "assets", "audio", "voice")
SRC_DIR = os.path.join(ROOT, "art", "audio", "voice")
LIST = os.path.join(SRC_DIR, "list.json")

MODEL_RATE = 24000
OUT_RATE = 48000
OGG_QUALITY = "3"  # libvorbis -q:a 3: about 55 kbps for mono speech at 48 kHz
HEAD = 0.03  # seconds of air kept before the first sound
TAIL = 0.12  # and after the last
TRIM_DB = -48.0  # below the take's peak = silence


# ---------------------------------------------------------------- the plan (pure: no model needed)

def spoken_lines(dialogue: dict) -> list[dict]:
    """Every spoken line of dialogue.json in file order (sound lines are captions, not speech)."""
    out = []
    for seq_id, seq in dialogue["sequences"].items():
        for line in seq["lines"]:
            if line.get("type") == "sound":
                continue
            out.append({**line, "sequence": seq_id, "speaker": line.get("speaker") or line["id"].rsplit("_", 1)[-1]})
    return out


def tts_text(text: str, pronounce: dict, lang: str) -> str:
    """The words as the model reads them: emphasis marks dropped, listed names spelled in phonemes."""
    t = re.sub(r"\*+", "", text)
    for word, by_lang in pronounce.items():
        ph = by_lang.get(lang) if isinstance(by_lang, dict) else by_lang
        if ph:
            t = re.sub(rf"(?<![\w]){re.escape(word)}(?![\w])", f"[{word}](/{ph}/)", t)
    return t


def settings_for(line: dict, cast: dict) -> dict:
    """The speaker's voice with the first matching style and the line's own override applied."""
    spk = cast["speakers"].get(line["speaker"])
    if not spk:
        raise SystemExit(f"voices.json has no speaker '{line['speaker']}' (line {line['id']})")
    s = {"voice": spk["voice"], "speed": float(spk.get("speed", 1)), "pitch": float(spk.get("pitch", 0)),
         "gainDb": float(spk.get("gainDb", 0)), "blend": None, "blendShare": 0.0, "style": None}
    layers = []
    direction = line.get("direction") or ""
    for name, st in cast.get("styles", {}).items():
        if re.search(st["match"], direction, re.I):
            layers.append((name, st))
            break
    if line["id"] in cast.get("lines", {}):
        layers.append((None, cast["lines"][line["id"]]))
    for name, st in layers:
        if name:
            s["style"] = name
        for k in ("voice", "speed", "pitch", "blend", "blendShare"):
            if k in st:
                s[k] = st[k]
        s["speed"] *= float(st.get("speedScale", 1))
        s["gainDb"] += float(st.get("gainDb", 0))
    s["speed"] = round(s["speed"], 4)
    return s


def line_key(line: dict, s: dict, cast: dict) -> str:
    """What a take was made from: a change to any of it makes the file stale."""
    lang = s["voice"][0]
    made_from = {
        "text": line["text"], "say": tts_text(line["text"], cast.get("pronounce", {}), lang), "settings": s,
        "duration": line.get("duration"), "level": {k: cast["level"][k] for k in ("lufs", "ceilingDb")},
        "fit": {k: cast["fit"][k] for k in ("tail", "over", "maxSpeedUp")},
        "model": cast["model"]["repo"] + "@" + cast["model"]["revision"],
    }
    return hashlib.sha256(json.dumps(made_from, sort_keys=True, ensure_ascii=False).encode("utf8")).hexdigest()[:16]


def text_hash(text: str) -> str:
    """The hash tests/voiceFiles.test.ts compares: sha256 of the line's words as written, first 16 hex."""
    return hashlib.sha256(text.encode("utf8")).hexdigest()[:16]


# ---------------------------------------------------------------- signal chain

def shift_pitch(x, semitones: float):
    """Pitch by resampling (formants move too). The take was made 2^(st/12) slower, so its pace is kept."""
    if abs(semitones) < 1e-6:
        return x
    from scipy.signal import resample_poly
    ratio = Fraction(2 ** (semitones / 12)).limit_denominator(400)
    return resample_poly(x, ratio.denominator, ratio.numerator)


def trim(x, rate: int):
    """Cut the silence before and after, keeping HEAD / TAIL of air, with short fades."""
    import numpy as np
    peak = float(np.max(np.abs(x))) if len(x) else 0.0
    if peak <= 0:
        return x
    env = np.abs(x) > peak * 10 ** (TRIM_DB / 20)
    idx = np.flatnonzero(env)
    a = max(0, int(idx[0] - HEAD * rate))
    b = min(len(x), int(idx[-1] + TAIL * rate))
    y = x[a:b].copy()
    fi, fo = int(0.005 * rate), int(0.04 * rate)
    if len(y) > fi + fo:
        y[:fi] *= np.linspace(0, 1, fi)
        y[-fo:] *= np.linspace(1, 0, fo)
    return y


def loudness(x, rate: int) -> float:
    """Integrated loudness (LUFS). A take shorter than 3 s is tiled first: the gate needs whole blocks."""
    import numpy as np
    import pyloudnorm
    y = x
    if len(y) < 3 * rate:
        y = np.tile(x, int(math.ceil(3 * rate / max(1, len(x)))))
    return float(pyloudnorm.Meter(rate).integrated_loudness(y))


def soft_ceiling(x, ceiling_db: float, rate: int = OUT_RATE):
    """A look-ahead peak limiter: the gain dips smoothly (5 ms) around a peak over the ceiling, so the
    wave is turned down, not bent (no clipping distortion); nothing passes the ceiling."""
    import numpy as np
    from scipy.ndimage import minimum_filter1d, uniform_filter1d
    c = 10 ** (ceiling_db / 20)
    n = max(1, int(0.005 * rate))
    g = np.minimum(1.0, c / np.maximum(np.abs(x), 1e-9))
    g = minimum_filter1d(g, size=2 * n + 1, mode="nearest")
    g = uniform_filter1d(g, size=n + 1, mode="nearest")
    return np.clip(x * g, -c, c)


def level(x, rate: int, lufs: float, ceiling_db: float):
    """To the target loudness under the ceiling (two passes: the knee takes a little level back)."""
    y = x
    for _ in range(3):
        now = loudness(y, rate)
        if not math.isfinite(now):
            break
        y = soft_ceiling(y * 10 ** ((lufs - now) / 20), ceiling_db)
        if abs(loudness(y, rate) - lufs) < 0.1:
            break
    return y


def finish(take, pitch: float, lufs: float, ceiling_db: float):
    """A model take (24 kHz float) -> the 48 kHz levelled line."""
    import numpy as np
    from scipy.signal import resample_poly
    x = np.asarray(take, dtype=np.float64)
    x = shift_pitch(x, pitch)
    x = trim(x, MODEL_RATE)
    x = resample_poly(x, OUT_RATE // MODEL_RATE, 1)
    return level(x, OUT_RATE, lufs, ceiling_db)


def write_files(line_id: str, x) -> None:
    import soundfile as sf
    os.makedirs(WEB_DIR, exist_ok=True)
    os.makedirs(SRC_DIR, exist_ok=True)
    wav = os.path.join(SRC_DIR, f"{line_id}.wav")
    ogg = os.path.join(WEB_DIR, f"{line_id}.ogg")
    sf.write(wav, x, OUT_RATE, subtype="PCM_16")
    subprocess.run(
        ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", wav, "-map_metadata", "-1", "-fflags", "+bitexact",
         "-flags:a", "+bitexact", "-ac", "1", "-c:a", "libvorbis", "-q:a", OGG_QUALITY, "-serial_offset", "0", ogg],
        check=True,
    )


# ---------------------------------------------------------------- the model

class Kokoro:
    """Kokoro-82M on the CPU. One pipeline per language (the voice id's first letter: a = US, b = UK)."""

    def __init__(self, cast: dict, model_dir: str | None):
        import torch
        from kokoro import KModel
        torch.manual_seed(0)
        torch.set_num_threads(max(1, (os.cpu_count() or 2) - 1))
        self.repo = cast["model"]["repo"]
        if model_dir:
            self.dir = model_dir
        else:
            from huggingface_hub import snapshot_download
            voices = sorted({v for s in cast["speakers"].values() for v in [s["voice"]]}
                            | {st["blend"] for st in list(cast.get("styles", {}).values()) + list(cast.get("lines", {}).values()) if st.get("blend")}
                            | {st["voice"] for st in cast.get("lines", {}).values() if st.get("voice")})
            self.dir = snapshot_download(self.repo, revision=cast["model"]["revision"],
                                         allow_patterns=["config.json", "kokoro-v1_0.pth"] + [f"voices/{v}.pt" for v in voices])
        self.model = KModel(repo_id=self.repo, config=os.path.join(self.dir, "config.json"),
                            model=os.path.join(self.dir, "kokoro-v1_0.pth")).to("cpu").eval()
        self.pipes: dict = {}
        self.voices: dict = {}

    def pipe(self, lang: str):
        from kokoro import KPipeline
        if lang not in self.pipes:
            self.pipes[lang] = KPipeline(lang_code=lang, repo_id=self.repo, model=self.model)
        return self.pipes[lang]

    def voice(self, lang: str, name: str):
        if name not in self.voices:
            self.voices[name] = self.pipe(lang).load_single_voice(os.path.join(self.dir, "voices", f"{name}.pt"))
        return self.voices[name]

    def say(self, text: str, s: dict, speed: float):
        """One take: float samples at 24 kHz."""
        import numpy as np
        lang = s["voice"][0]
        v = self.voice(lang, s["voice"])
        if s.get("blend") and s.get("blendShare", 0) > 0:
            k = float(s["blendShare"])
            v = v * (1 - k) + self.voice(lang, s["blend"]) * k
        parts = [r.audio.numpy() for r in self.pipe(lang)(text, voice=v, speed=speed, split_pattern=None) if r.audio is not None]
        if not parts:
            raise RuntimeError(f"the model returned no audio for: {text!r}")
        return np.concatenate(parts)


def make_line(engine, line: dict, s: dict, cast: dict):
    """The finished line and the speed it was spoken at (faster when it would overrun its authored time)."""
    lang = s["voice"][0]
    say = tts_text(line["text"], cast.get("pronounce", {}), lang)
    ratio = 2 ** (s["pitch"] / 12)
    lv, fit = cast["level"], cast["fit"]
    speed = s["speed"]
    x = finish(engine.say(say, s, speed / ratio), s["pitch"], lv["lufs"] + s["gainDb"], lv["ceilingDb"])
    want = line.get("duration")
    if want:
        have = len(x) / OUT_RATE + fit["tail"]
        if have > want * fit["over"]:
            speed = round(min(s["speed"] * fit["maxSpeedUp"], s["speed"] * have / want), 4)
            x = finish(engine.say(say, s, speed / ratio), s["pitch"], lv["lufs"] + s["gainDb"], lv["ceilingDb"])
    return x, speed


# ---------------------------------------------------------------- main

def load_list() -> dict:
    if not os.path.exists(LIST):
        return {}
    return {e["id"]: e for e in json.load(open(LIST, encoding="utf8"))["lines"]}


def save_list(entries: dict, order: list[str], cast: dict) -> None:
    os.makedirs(SRC_DIR, exist_ok=True)
    lines = [entries[i] for i in order if i in entries]
    doc = {
        "note": "Written by tools/voices/generate.py: what each generated voice file was made from, and its measured levels. Do not edit by hand.",
        "model": cast["model"]["repo"] + "@" + cast["model"]["revision"],
        "licence": cast["model"]["licence"],
        "lines": lines,
    }
    with open(LIST, "w", encoding="utf8", newline="\n") as f:
        f.write('{\n  "note": ' + json.dumps(doc["note"]) + ',\n  "model": ' + json.dumps(doc["model"]) + ',\n  "licence": '
                + json.dumps(doc["licence"]) + ',\n  "lines": [\n')
        f.write(",\n".join("    " + json.dumps(e, ensure_ascii=False) for e in lines))
        f.write("\n  ]\n}\n")


def stale(line: dict, key: str, entries: dict, need_wav: bool = True) -> bool:
    """The WAV sources are gitignored (the committed Ogg and list.json are the record): a run makes a
    missing one again, --check and --list do not ask for it."""
    e = entries.get(line["id"])
    return (not e or e.get("key") != key or not os.path.exists(os.path.join(WEB_DIR, f"{line['id']}.ogg"))
            or (need_wav and not os.path.exists(os.path.join(SRC_DIR, f"{line['id']}.wav"))))


def main() -> int:
    ap = argparse.ArgumentParser(description="Generate the dialogue voices (see the module comment).")
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--only", default="")
    ap.add_argument("--speaker", default="")
    ap.add_argument("--list", action="store_true")
    ap.add_argument("--check", action="store_true")
    ap.add_argument("--model-dir", default=None)
    a = ap.parse_args()

    dialogue = json.load(open(DIALOGUE, encoding="utf8"))
    cast = json.load(open(CAST, encoding="utf8"))
    lines = spoken_lines(dialogue)
    order = [l["id"] for l in lines]
    entries = load_list()
    only = {x for x in a.only.split(",") if x}
    unknown = only - set(order)
    if unknown:
        raise SystemExit(f"--only: not a spoken line: {', '.join(sorted(unknown))}")
    plan = []
    for line in lines:
        s = settings_for(line, cast)
        key = line_key(line, s, cast)
        picked = (not only or line["id"] in only) and (not a.speaker or line["speaker"] == a.speaker)
        plan.append((line, s, key, picked))

    if a.list:
        for line, s, key, picked in plan:
            if picked:
                mark = "stale" if stale(line, key, entries, False) else "ok   "
                voice = s["voice"] + (f"+{s['blend']}:{s['blendShare']}" if s["blend"] else "")
                print(f"{mark} {line['id']:<22} {voice:<24} x{s['speed']:<6} {s['pitch']:+.1f} st  {tts_text(line['text'], cast.get('pronounce', {}), s['voice'][0])}")
        return 0
    if a.check:
        bad = [line["id"] for line, _, key, _ in plan if stale(line, key, entries, False)]
        extra = sorted(set(entries) - set(order))
        for i in bad:
            print(f"stale or missing: {i}")
        for i in extra:
            print(f"no such line any more: {i}")
        print(f"{len(order) - len(bad)} of {len(order)} lines voiced and current")
        return 1 if bad or extra else 0

    todo = [(line, s, key) for line, s, key, picked in plan if picked and (a.force or stale(line, key, entries))]
    # files of lines that no longer exist go with their rows
    for gone in sorted(set(entries) - set(order)):
        for p in (os.path.join(WEB_DIR, f"{gone}.ogg"), os.path.join(SRC_DIR, f"{gone}.wav")):
            if os.path.exists(p):
                os.remove(p)
        del entries[gone]
    if not todo:
        save_list(entries, order, cast)
        print("every picked line is voiced and current")
        return 0
    engine = Kokoro(cast, a.model_dir)
    import numpy as np
    for n, (line, s, key) in enumerate(todo, 1):
        x, speed = make_line(engine, line, s, cast)
        write_files(line["id"], x)
        entries[line["id"]] = {
            "id": line["id"], "speaker": line["speaker"], "voice": s["voice"], "blend": s["blend"] or "",
            "blendShare": s["blendShare"] if s["blend"] else 0, "style": s["style"] or "", "speed": speed, "pitch": s["pitch"],
            "seconds": round(len(x) / OUT_RATE, 3), "lufs": round(loudness(x, OUT_RATE), 1),
            "peakDb": round(20 * math.log10(max(1e-9, float(np.max(np.abs(x))))), 1),
            "text": text_hash(line["text"]), "key": key,
        }
        save_list(entries, order, cast)
        e = entries[line["id"]]
        print(f"[{n}/{len(todo)}] {line['id']:<22} {e['seconds']:>5.2f} s  {e['lufs']:>6.1f} LUFS  {e['peakDb']:>5.1f} dB  x{speed}")
    total = sum(os.path.getsize(os.path.join(WEB_DIR, f"{i}.ogg")) for i in order if os.path.exists(os.path.join(WEB_DIR, f"{i}.ogg")))
    print(f"web files: {total / 1e6:.2f} MB")
    return 0


if __name__ == "__main__":
    sys.exit(main())
