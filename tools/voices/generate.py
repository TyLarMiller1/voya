#!/usr/bin/env python3
"""Generate the voice of every spoken dialogue line with an offline, emotive TTS model.

    python tools/voices/generate.py                 every line that is missing or stale
    python tools/voices/generate.py --force         every line again
    python tools/voices/generate.py --only 1_3_010_peter,1_3_020_leah
    python tools/voices/generate.py --speaker okoye
    python tools/voices/generate.py --prefix p1_    every line whose id starts so (a scene)
    python tools/voices/generate.py --list          the plan (line, reference, emotion settings, words), nothing made
    python tools/voices/generate.py --check         exit 1 if a line has no voice or its words/settings changed
    python tools/voices/generate.py --rescore       hear the files again and update their word errors (nothing made)
    python tools/voices/generate.py --model-dir D   use Chatterbox weights already on disk

Reads   src/data/dialogue.json (the words, word for word; `type: "sound"` lines are not spoken)
        tools/voices/voices.json (the cast: speaker -> reference clip and emotion settings; styles matched
                                  on a line's `direction`; per-line overrides with the performance notes)
        tools/voices/ref/<ref>.flac (each character's reference voice: tools/voices/refs.py)
Writes  public/assets/audio/voice/<line id>.ogg   the web file (mono Vorbis; vite.config.ts picks it up by name)
        art/audio/voice/<line id>.wav             the 48 kHz 16-bit mono source (Unreal: SW_<line id>); gitignored,
                                                  a run makes the missing ones again
        art/audio/voice/list.json                 what each file was made from (reference, emotion, seed, a hash
                                                  of the words), what the speech recogniser heard and its word
                                                  errors, and its measured length, loudness and peak

Model: Chatterbox TTS (Resemble AI, MIT), run on the CPU, no network once the weights are cached. It
clones the character's reference clip and takes an emotion intensity (`exaggeration`, 0.25..2: flat ..
theatrical), a guidance weight (`cfg`: lower is slower and freer) and a sampling `temperature`. It
samples, so a take is fixed by its seed (torch.manual_seed per take, `threads` CPU threads: a different
thread count can change a take). Generative speech can drop, repeat or invent words, so every take is
transcribed by Whisper (faster-whisper medium.en) and compared with the line: a take with any word
error is made again with the next seed, up to `verify.tries` (or the line's own `tries`); Whisper hears
each take twice, cold and primed with the line before it, and the better hearing counts. The take with
the fewest errors (then the best fit to the line's time) is kept and its errors are written to
list.json and printed. `--rescore` hears the committed files again without making anything.

Setup (Python 3.11; ffmpeg with libvorbis on the PATH):

    python3.11 -m venv .venv-voices && .venv-voices/bin/pip install -r tools/voices/requirements.txt
    .venv-voices/bin/python tools/voices/generate.py

The weights (Chatterbox ~3 GB, Whisper medium.en ~1.5 GB) come from huggingface.co at the revisions
pinned in voices.json, into the Hugging Face cache. About six seconds of CPU per second of speech.

Per line: the words with *emphasis* marks dropped (or the line's `say`: the same words, other
punctuation, to steer the delivery) and the names in `pronounce` respelled -> the take, cloned from
the reference at the line's emotion -> pitch by resampling (`pitch`, the child) -> silence trimmed to a
short head and tail -> 48 kHz -> sped up (ffmpeg atempo, within `fit`) when it would overrun the line's
authored `duration` -> levelled to `level.lufs` integrated (BS.1770) under a look-ahead limiter -> heard
by Whisper -> WAV -> Ogg.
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
REF_DIR = os.path.join(ROOT, "tools", "voices", "ref")
WEB_DIR = os.path.join(ROOT, "public", "assets", "audio", "voice")
SRC_DIR = os.path.join(ROOT, "art", "audio", "voice")
LIST = os.path.join(SRC_DIR, "list.json")

MODEL_RATE = 24000
OUT_RATE = 48000
OGG_QUALITY = "3"  # libvorbis -q:a 3: about 55 kbps for mono speech at 48 kHz
HEAD = 0.03  # seconds of air kept before the first sound
TAIL = 0.15  # and after the last
TRIM_DB = -45.0  # below the take's peak = silence
EMOTION_KEYS = ("ref", "exaggeration", "cfg", "temperature", "pitch")


# ---------------------------------------------------------------- the plan (pure: no model needed)

def spoken_lines(dialogue: dict) -> list[dict]:
    """Every spoken line of dialogue.json in file order (sound lines are captions, not speech)."""
    out = []
    for seq_id, seq in dialogue["sequences"].items():
        for line in seq["lines"]:
            if line.get("type") == "sound":
                continue
            prev = [l for l in seq["lines"][: seq["lines"].index(line)] if l.get("type") != "sound"]
            out.append({**line, "sequence": seq_id, "speaker": line.get("speaker") or line["id"].rsplit("_", 1)[-1],
                        "context": prev[-1]["text"] if prev else ""})
    return out


def words_of(text: str) -> list[str]:
    """The words of a line, for comparing: lower case, letters, digits and apostrophes only."""
    t = text.lower().replace("’", "'").replace("‘", "'")
    t = re.sub(r"[^a-z0-9' ]+", " ", t)
    return [w.strip("'") for w in t.split() if w.strip("'")]


def say_text(line: dict, s: dict, cast: dict) -> str:
    """The words as the model reads them: the line (or its `say`: the same words, other punctuation),
    emphasis marks dropped, the names in `pronounce` respelled."""
    t = s.get("say") or line["text"]
    if s.get("say") and words_of(s["say"]) != words_of(line["text"]):
        raise SystemExit(f"voices.json lines.{line['id']}.say changes the words: {s['say']!r} vs {line['text']!r}")
    t = re.sub(r"\*+", "", t)
    for word, spelled in cast.get("pronounce", {}).items():
        t = re.sub(rf"(?<![\w]){re.escape(word)}(?![\w])", spelled, t)
    return t


def settings_for(line: dict, cast: dict) -> dict:
    """The speaker's voice and emotion with the first matching style and the line's own notes applied."""
    spk = cast["speakers"].get(line["speaker"])
    if not spk:
        raise SystemExit(f"voices.json has no speaker '{line['speaker']}' (line {line['id']})")
    d = cast["defaults"]
    s = {"ref": spk["ref"], "exaggeration": float(spk.get("exaggeration", d["exaggeration"])),
         "cfg": float(spk.get("cfg", d["cfg"])), "temperature": float(spk.get("temperature", d["temperature"])),
         "pitch": float(spk.get("pitch", 0)), "gainDb": float(spk.get("gainDb", 0)), "tempo": float(spk.get("tempo", 1)),
         "seed": int(spk.get("seed", d["seed"])), "style": None, "say": None}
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
        for k in ("ref", "exaggeration", "cfg", "temperature", "pitch", "seed", "say", "tries"):
            if k in st:
                s[k] = st[k]
        s["exaggeration"] += float(st.get("exaggerationAdd", 0))
        s["tempo"] *= float(st.get("tempoScale", 1))
        s["gainDb"] += float(st.get("gainDb", 0))
    s["exaggeration"] = round(min(2.0, max(0.25, s["exaggeration"])), 3)
    s["tempo"] = round(s["tempo"], 4)
    return s


def file_hash(path: str) -> str:
    with open(path, "rb") as f:
        return hashlib.sha256(f.read()).hexdigest()[:16]


def line_key(line: dict, s: dict, cast: dict) -> str:
    """What a take was made from: a change to any of it makes the file stale."""
    ref = os.path.join(REF_DIR, f"{s['ref']}.flac")
    made_from = {
        "text": line["text"], "say": say_text(line, s, cast), "settings": s,
        "ref": file_hash(ref) if os.path.exists(ref) else None,
        "duration": line.get("duration"), "level": {k: cast["level"][k] for k in ("lufs", "ceilingDb")},
        "fit": {k: cast["fit"][k] for k in ("tail", "over", "maxSpeedUp")},
        "verify": {k: cast["verify"][k] for k in ("tries",)},
        "model": cast["model"]["repo"] + "@" + cast["model"]["revision"],
    }
    return hashlib.sha256(json.dumps(made_from, sort_keys=True, ensure_ascii=False).encode("utf8")).hexdigest()[:16]


def text_hash(text: str) -> str:
    """The hash tests/voiceFiles.test.ts compares: sha256 of the line's words as written, first 16 hex."""
    return hashlib.sha256(text.encode("utf8")).hexdigest()[:16]


# ---------------------------------------------------------------- checking the words

ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split()
ORDINALS = ("zeroth first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth thirteenth "
            "fourteenth fifteenth sixteenth seventeenth eighteenth nineteenth twentieth").split()
TENS = "_ _ twenty thirty forty fifty sixty seventy eighty ninety".split()


def spell(n: int) -> str:
    """A number as words (Whisper writes "30" for "thirty"), up to 9999."""
    if n < 20:
        return ONES[n]
    if n < 100:
        return TENS[n // 10] + ("" if n % 10 == 0 else " " + ONES[n % 10])
    if n < 1000:
        return ONES[n // 100] + " hundred" + ("" if n % 100 == 0 else " " + spell(n % 100))
    return spell(n // 1000) + " thousand" + ("" if n % 1000 == 0 else " " + spell(n % 1000))


def asr_words(text: str, aliases: dict) -> list[str]:
    """Words for scoring: as words_of, numbers spelled, % as 'percent', apostrophes and hyphens dropped,
    and every spelling in `verify.aliases` (how Whisper writes the names) folded onto one."""
    t = text.lower().replace("%", " percent").replace("-", " ")
    t = re.sub(r"\b(\d+)(st|nd|rd|th)\b", lambda m: f" {ORDINALS[int(m.group(1))]} " if int(m.group(1)) < len(ORDINALS) else m.group(0), t)
    t = re.sub(r"\d+", lambda m: f" {spell(int(m.group(0)))} " if len(m.group(0)) <= 4 else m.group(0), t)
    ws = [w.replace("'", "") for w in words_of(t)]
    out = " " + " ".join(ws) + " "
    for canon, variants in aliases.items():
        for v in sorted(variants, key=len, reverse=True):
            out = out.replace(f" {v} ", f" {canon} ")
    return out.split()


def word_errors(ref: list[str], hyp: list[str]) -> int:
    """Word-level edit distance (substitutions + deletions + insertions)."""
    prev = list(range(len(hyp) + 1))
    for i, r in enumerate(ref, 1):
        cur = [i] + [0] * len(hyp)
        for j, h in enumerate(hyp, 1):
            cur[j] = min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (r != h))
        prev = cur
    return prev[-1]


# ---------------------------------------------------------------- signal chain

def shift_pitch(x, semitones: float):
    """Pitch by resampling (formants move too: a smaller body). The pace moves with it; `tempo` and the
    fit bring it back where it matters."""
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


def atempo(x, rate: int, factor: float):
    """Faster (factor > 1) or slower at the same pitch: ffmpeg's atempo (WSOLA)."""
    import numpy as np
    if abs(factor - 1) < 1e-4:
        return x
    raw = subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-f", "f32le", "-ar", str(rate), "-ac", "1",
                          "-i", "pipe:0", "-af", f"atempo={factor:.5f}", "-f", "f32le", "pipe:1"],
                         input=np.asarray(x, dtype=np.float32).tobytes(), check=True, capture_output=True).stdout
    return np.frombuffer(raw, dtype=np.float32).astype(np.float64)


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
    """To the target loudness under the ceiling (a few passes: the limiter takes a little level back)."""
    y = x
    for _ in range(4):
        now = loudness(y, rate)
        if not math.isfinite(now):
            break
        y = soft_ceiling(y * 10 ** ((lufs - now) / 20), ceiling_db)
        if abs(loudness(y, rate) - lufs) < 0.1:
            break
    return y


def finish(take, s: dict, line: dict, cast: dict):
    """A model take (24 kHz float) -> the 48 kHz levelled line, and the tempo it was played at."""
    import numpy as np
    from scipy.signal import resample_poly
    lv, fit = cast["level"], cast["fit"]
    x = np.asarray(take, dtype=np.float64)
    x = shift_pitch(x, s["pitch"])
    x = trim(x, MODEL_RATE)
    x = resample_poly(x, OUT_RATE // MODEL_RATE, 1)
    tempo = s["tempo"] / 2 ** (s["pitch"] / 12)  # a pitch shift by resampling also sped it up: give the pace back
    want = line.get("duration")
    if want:
        have = len(x) / OUT_RATE / tempo + fit["tail"]
        if have > want * fit["over"]:
            tempo = min(tempo * fit["maxSpeedUp"], max(tempo, (len(x) / OUT_RATE) / max(0.1, want * fit["over"] - fit["tail"])))
    x = atempo(x, OUT_RATE, tempo)
    return level(x, OUT_RATE, lv["lufs"] + s["gainDb"], lv["ceilingDb"]), round(tempo, 4)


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


# ---------------------------------------------------------------- the models

class Chatterbox:
    """Chatterbox TTS on the CPU: one set of conditionals per reference clip, the emotion set per take."""

    def __init__(self, cast: dict, model_dir: str | None):
        os.environ.setdefault("TQDM_DISABLE", "1")
        import torch
        from chatterbox.tts import ChatterboxTTS
        torch.set_num_threads(int(os.environ.get("VOICES_THREADS", cast["model"].get("threads", 3))))
        m = cast["model"]
        if not model_dir:
            from huggingface_hub import snapshot_download
            model_dir = snapshot_download(m["repo"], revision=m["revision"],
                                          allow_patterns=["ve.safetensors", "t3_cfg.safetensors", "s3gen.safetensors",
                                                          "tokenizer.json", "conds.pt"])
        self.tts = ChatterboxTTS.from_local(model_dir, "cpu")
        self.conds: dict = {}

    def say(self, text: str, s: dict, seed: int):
        """One take: float samples at 24 kHz."""
        import torch
        ref = s["ref"]
        if ref not in self.conds:
            self.tts.prepare_conditionals(os.path.join(REF_DIR, f"{ref}.flac"), exaggeration=s["exaggeration"])
            self.conds[ref] = self.tts.conds
        self.tts.conds = self.conds[ref]
        torch.manual_seed(seed)
        w = self.tts.generate(text, exaggeration=s["exaggeration"], cfg_weight=s["cfg"], temperature=s["temperature"])
        return w[0].numpy()


class Ear:
    """Whisper (faster-whisper medium.en, int8 on the CPU): what a take actually says."""

    def __init__(self, cast: dict):
        from faster_whisper import WhisperModel
        from huggingface_hub import snapshot_download
        v = cast["verify"]
        path = snapshot_download(v["asr"], revision=v["revision"])
        self.model = WhisperModel(path, device="cpu", compute_type="int8",
                                  cpu_threads=int(os.environ.get("VOICES_THREADS", cast["model"].get("threads", 3))))
        self.prompt = v.get("prompt", "")

    def hear(self, x, rate: int, context: str = "") -> str:
        """The take's words, Whisper primed with the cast's names and, given one, the line before it in
        its sequence (what a listener has just heard: "It's on." before "On on, or Leah on?"), never
        the line itself."""
        import numpy as np
        from scipy.signal import resample_poly
        y = resample_poly(np.asarray(x, dtype=np.float64), 1, rate // 16000).astype(np.float32)
        prompt = " ".join(p for p in (self.prompt, re.sub(r"\*+", "", context)) if p)
        segs, _ = self.model.transcribe(y, language="en", beam_size=5, temperature=0.0, initial_prompt=prompt or None,
                                        condition_on_previous_text=False, vad_filter=False)
        return " ".join(seg.text.strip() for seg in segs).strip()


def judge(ear: Ear, x, line: dict, want: list[str], aliases: dict) -> tuple[int, str]:
    """Word errors of a take: Whisper hears it twice, cold and primed with the line before it; the
    better hearing counts (Whisper's own slips differ between the two, a wrong word in the take is
    heard both times)."""
    best = None
    for ctx in ("", line.get("context", "")) if line.get("context") else ("",):
        heard = ear.hear(x, OUT_RATE, ctx)
        errs = word_errors(want, asr_words(heard, aliases))
        if best is None or errs < best[0]:
            best = (errs, heard)
        if errs == 0:
            break
    return best


def make_line(engine: Chatterbox, ear: Ear, line: dict, s: dict, cast: dict):
    """Takes with seed, seed+1, ... until one says every word and fits its time (at most verify.tries);
    the best is kept: fewest word errors, then the least overrun."""
    say = say_text(line, s, cast)
    aliases = cast["verify"].get("aliases", {})
    want = asr_words(line["text"], aliases)
    best = None
    tries = int(s.get("tries") or cast["verify"]["tries"])
    for n in range(tries):
        seed = s["seed"] + n
        x, tempo = finish(engine.say(say, s, seed), s, line, cast)
        errs, heard = judge(ear, x, line, want, aliases)
        over = 0.0
        if line.get("duration"):
            over = round(max(0.0, len(x) / OUT_RATE + cast["fit"]["tail"] - line["duration"] * cast["fit"]["over"]), 2)
        cand = (errs, over, n, x, tempo, seed, heard)
        print(f"      seed {seed}: {errs} word error(s){f', over {over:.2f} s' if over else ''}  heard: {heard}", flush=True)
        if best is None or cand[:3] < best[:3]:
            best = cand
        if errs == 0 and over == 0:
            break
    made = n + 1
    errs, over, n, x, tempo, seed, heard = best
    return x, tempo, seed, made, heard, errs, len(want), over


# ---------------------------------------------------------------- main

def load_list() -> dict:
    if not os.path.exists(LIST):
        return {}
    doc = json.load(open(LIST, encoding="utf8"))
    return {e["id"]: e for e in doc["lines"]}


def save_list(entries: dict, order: list[str], cast: dict) -> None:
    os.makedirs(SRC_DIR, exist_ok=True)
    lines = [entries[i] for i in order if i in entries]
    head = {
        "note": "Written by tools/voices/generate.py: what each generated voice file was made from (reference, emotion, seed), what Whisper heard in it and its word errors against the line, and its measured levels. Do not edit by hand.",
        "model": cast["model"]["repo"] + "@" + cast["model"]["revision"],
        "licence": cast["model"]["licence"],
        "asr": cast["verify"]["asr"] + "@" + cast["verify"]["revision"],
    }
    with open(LIST, "w", encoding="utf8", newline="\n") as f:
        f.write("{\n" + "".join(f"  {json.dumps(k)}: {json.dumps(v, ensure_ascii=False)},\n" for k, v in head.items()) + '  "lines": [\n')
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
    ap.add_argument("--prefix", default="")
    ap.add_argument("--list", action="store_true")
    ap.add_argument("--check", action="store_true")
    ap.add_argument("--model-dir", default=None)
    ap.add_argument("--rescore", action="store_true", help="hear the picked lines' files again and update their word errors in list.json (after a change to verify.aliases or the scoring); nothing is made")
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
        picked = ((not only or line["id"] in only) and (not a.speaker or line["speaker"] == a.speaker)
                  and line["id"].startswith(a.prefix))
        plan.append((line, s, key, picked))

    if a.list:
        for line, s, key, picked in plan:
            if picked:
                mark = "stale" if stale(line, key, entries, False) else "ok   "
                print(f"{mark} {line['id']:<20} {s['ref']:<13} ex {s['exaggeration']:<5} cfg {s['cfg']:<4} t {s['temperature']:<4} "
                      f"{s['pitch']:+.1f} st x{s['tempo']:<5} {s['style'] or '':<8} {say_text(line, s, cast)}")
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

    if a.rescore:
        import soundfile as sf
        ear = Ear(cast)
        aliases = cast["verify"].get("aliases", {})
        for line, s, key, picked in plan:
            e = entries.get(line["id"])
            if not picked or not e or e.get("key") != key:
                continue
            x, rate = sf.read(os.path.join(WEB_DIR, f"{line['id']}.ogg"))
            assert rate == OUT_RATE
            want = asr_words(line["text"], aliases)
            errs, heard = judge(ear, x, line, want, aliases)
            e.update(wordErrors=errs, wer=round(errs / max(1, len(want)), 3), heard=heard)
            print(f"{line['id']:<20} {errs} word error(s)  heard: {heard}")
        save_list(entries, order, cast)
        return 0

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
    engine = Chatterbox(cast, a.model_dir)
    ear = Ear(cast)
    import numpy as np
    flagged = []
    for n, (line, s, key) in enumerate(todo, 1):
        print(f"[{n}/{len(todo)}] {line['id']}  ex {s['exaggeration']} cfg {s['cfg']}  {line['text']}", flush=True)
        x, tempo, seed, tries, heard, errs, nwords, over = make_line(engine, ear, line, s, cast)
        write_files(line["id"], x)
        entries[line["id"]] = {
            "id": line["id"], "speaker": line["speaker"], "ref": s["ref"], "style": s["style"] or "",
            "exaggeration": s["exaggeration"], "cfg": s["cfg"], "temperature": s["temperature"], "pitch": s["pitch"],
            "seed": seed, "tries": tries, "tempo": tempo,
            "seconds": round(len(x) / OUT_RATE, 3), "lufs": round(loudness(x, OUT_RATE), 1),
            "peakDb": round(20 * math.log10(max(1e-9, float(np.max(np.abs(x))))), 1),
            "wordErrors": errs, "wer": round(errs / max(1, nwords), 3), "heard": heard, "overrun": over,
            "text": text_hash(line["text"]), "key": key,
        }
        save_list(entries, order, cast)
        e = entries[line["id"]]
        if errs or over:
            flagged.append(line["id"])
        print(f"   -> {e['seconds']:>5.2f} s  {e['lufs']:>6.1f} LUFS  {e['peakDb']:>5.1f} dB  seed {seed}  tempo x{tempo}  "
              f"{errs} word error(s){'  OVER ' + str(over) + ' s' if over else ''}", flush=True)
    total = sum(os.path.getsize(os.path.join(WEB_DIR, f"{i}.ogg")) for i in order if os.path.exists(os.path.join(WEB_DIR, f"{i}.ogg")))
    print(f"web files: {total / 1e6:.2f} MB")
    if flagged:
        print("lines kept with a word error or an overrun (listen, or change `say`/`seed`/emotion): " + ", ".join(flagged))
    return 0


if __name__ == "__main__":
    sys.exit(main())
