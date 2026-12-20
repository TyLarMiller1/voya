#!/usr/bin/env python3
"""Measure how much feeling the generated voices carry, against the old Kokoro takes.

    python tools/voices/measure.py --prefix p1_            P.1's lines: a table, and JSON with --json FILE
    python tools/voices/measure.py --base fadb4fc          compare with the takes committed at that revision

Nobody on the pipeline can listen, so the delivery is put into numbers, per line, new take vs old:
  f0      median pitch (Hz) and its range: the spread of the voiced frames' pitch in semitones
          (10th to 90th percentile; flat read-out speech sits near 3-5 st, acted speech wider)
  dyn     the loudness movement: std of the 50 ms RMS level over the voiced part (dB)
  rate    words per second of the take
  emotion a speech-emotion recogniser's verdict (superb/wav2vec2-base-superb-er, Apache-2.0, trained on
          IEMOCAP: neu / hap / ang / sad), the share it does not call neutral, and its top class. A rough
          judge: it hears most synthetic women's voices as "ang"; read it beside the prosody numbers
  sim     the speaker's identity: cosine similarity of Chatterbox's voice-encoder embedding of the take
          to the character's reference clip (tools/voices/ref; 1 = the same voice; the old Kokoro takes
          the clip was made of score high by construction)
Reads public/assets/audio/voice/<id>.ogg (new) and the same file at --base (old) through git.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys

import numpy as np

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
sys.path.insert(0, os.path.dirname(__file__))
from generate import DIALOGUE, spoken_lines, words_of  # noqa: E402

SER = ("superb/wav2vec2-base-superb-er", "441a7599c3b22107314dcbd9166621c5c83f2cc5")
RATE = 16000


def decode(raw: bytes) -> np.ndarray:
    pcm = subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-i", "pipe:0", "-ac", "1", "-ar", str(RATE),
                          "-f", "f32le", "pipe:1"], input=raw, check=True, capture_output=True).stdout
    return np.frombuffer(pcm, dtype=np.float32).copy()


def prosody(x: np.ndarray, words: int) -> dict:
    import librosa
    f0, voiced, _ = librosa.pyin(x, fmin=65, fmax=600, sr=RATE, frame_length=1024, hop_length=160)
    f = f0[voiced & np.isfinite(f0)]
    hop = int(0.05 * RATE)
    rms = np.array([np.sqrt(np.mean(x[i:i + hop] ** 2) + 1e-12) for i in range(0, len(x) - hop, hop)])
    db = 20 * np.log10(rms + 1e-9)
    db = db[db > db.max() - 35]
    out = {"seconds": round(len(x) / RATE, 2), "rate": round(words / max(0.1, len(x) / RATE), 2),
           "dyn": round(float(np.std(db)), 1) if len(db) else 0.0}
    if len(f) > 5:
        st = 12 * np.log2(f / np.median(f))
        out.update(f0=round(float(np.median(f))), range=round(float(np.percentile(st, 90) - np.percentile(st, 10)), 1))
    else:
        out.update(f0=0, range=0.0)
    return out


class Emotion:
    def __init__(self):
        import torch
        from huggingface_hub import snapshot_download
        from transformers import AutoFeatureExtractor, AutoModelForAudioClassification
        torch.set_num_threads(3)
        path = snapshot_download(SER[0], revision=SER[1])
        self.fx = AutoFeatureExtractor.from_pretrained(path)
        self.model = AutoModelForAudioClassification.from_pretrained(path).eval()
        self.labels = [self.model.config.id2label[i] for i in range(len(self.model.config.id2label))]

    def __call__(self, x: np.ndarray) -> dict:
        import torch
        inp = self.fx(x, sampling_rate=RATE, return_tensors="pt")
        with torch.inference_mode():
            p = torch.softmax(self.model(**inp).logits[0], -1).numpy()
        probs = {self.labels[i]: round(float(p[i]), 2) for i in range(len(p))}
        top = max(probs, key=probs.get)
        return {"probs": probs, "top": top, "emotional": round(1 - probs.get("neu", 0), 2)}


class Identity:
    def __init__(self):
        from chatterbox.models.voice_encoder import VoiceEncoder
        from huggingface_hub import snapshot_download
        from safetensors.torch import load_file
        cast = json.load(open(os.path.join(ROOT, "tools", "voices", "voices.json"), encoding="utf8"))
        d = snapshot_download(cast["model"]["repo"], revision=cast["model"]["revision"], allow_patterns=["ve.safetensors"])
        self.ve = VoiceEncoder()
        self.ve.load_state_dict(load_file(os.path.join(d, "ve.safetensors")))
        self.ve.eval()
        self.refs: dict = {}

    def embed(self, x: np.ndarray) -> np.ndarray:
        e = self.ve.embeds_from_wavs([x.astype(np.float32)], sample_rate=RATE).mean(0)
        return e / np.linalg.norm(e)

    def __call__(self, x: np.ndarray, ref: str) -> float:
        if ref not in self.refs:
            import librosa
            y, _ = librosa.load(os.path.join(ROOT, "tools", "voices", "ref", f"{ref}.flac"), sr=RATE)
            self.refs[ref] = self.embed(y)
        return round(float(self.embed(x) @ self.refs[ref]), 3)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--prefix", default="")
    ap.add_argument("--base", default="fadb4fc")
    ap.add_argument("--json", default="")
    a = ap.parse_args()
    lines = [l for l in spoken_lines(json.load(open(DIALOGUE, encoding="utf8"))) if l["id"].startswith(a.prefix)]
    ser = Emotion()
    ident = Identity()
    sys.path.insert(0, os.path.dirname(__file__))
    from generate import settings_for
    cast = json.load(open(os.path.join(ROOT, "tools", "voices", "voices.json"), encoding="utf8"))
    rows = []
    for l in lines:
        rel = f"public/assets/audio/voice/{l['id']}.ogg"
        new = decode(open(os.path.join(ROOT, rel), "rb").read())
        old_raw = subprocess.run(["git", "show", f"{a.base}:{rel}"], cwd=ROOT, capture_output=True).stdout
        n = len(words_of(re.sub(r"\*+", "", l["text"])))
        ref = settings_for(l, cast)["ref"]
        row = {"id": l["id"], "new": {**prosody(new, n), "ser": ser(new), "sim": ident(new, ref)}}
        if old_raw:
            old = decode(old_raw)
            row["old"] = {**prosody(old, n), "ser": ser(old), "sim": ident(old, ref)}
        rows.append(row)
        o, w = row.get("old"), row["new"]
        fmt = lambda r: (f"{r['f0']:>4} Hz {r['range']:>4.1f} st  dyn {r['dyn']:>4.1f} dB  {r['rate']:>4.1f} w/s  "
                         f"{r['ser']['top']} {r['ser']['emotional']:.2f}  sim {r['sim']:.2f}")
        print(f"{l['id']:<20} old {fmt(o) if o else '-':<62} | new {fmt(w)}", flush=True)
    def mean(k, side):
        v = [r[side][k] for r in rows if side in r]
        return round(float(np.mean(v)), 2) if v else None
    summary = {side: {k: mean(k, side) for k in ("range", "dyn", "rate", "sim")} for side in ("old", "new")}
    for side in ("old", "new"):
        v = [r[side]["ser"]["emotional"] for r in rows if side in r]
        summary[side]["emotional"] = round(float(np.mean(v)), 2) if v else None
    print("mean", json.dumps(summary))
    if a.json:
        json.dump({"rows": rows, "summary": summary}, open(a.json, "w"), indent=1)
    return 0


if __name__ == "__main__":
    sys.exit(main())
