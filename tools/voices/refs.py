#!/usr/bin/env python3
"""Build the reference clips the voice generator clones each character from (tools/voices/ref/*.flac).

    python tools/voices/refs.py            rebuild every clip from the Kokoro takes at REV

Chatterbox (tools/voices/generate.py) speaks a line in the voice of a short reference recording. Each
character's identity is the voice the demo already had: their Kokoro-82M takes (Apache-2.0) as
committed at REV, joined with short gaps to about 12 s (the model reads the first 6 s for the voice's
manner and the first 10 s for its timbre). A character with less than 6 s of lines has them repeated.
`leah_whisper` is Leah's three whispered takes (Kokoro's whispering af_nicole blended in), the clip
her whispered lines are cloned from. The clips are 24 kHz 16-bit FLAC, the model's own rate.

Edit the cast below and run it again only to change who a character sounds like: every line of that
character is then stale (the clip's hash is part of each take's key) and is made again.
"""
from __future__ import annotations

import io
import os
import subprocess

import numpy as np
import soundfile as sf

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = os.path.join(ROOT, "tools", "voices", "ref")
REV = "fadb4fc"  # the last commit with the Kokoro takes
RATE = 24000
GAP = 0.3
WANT = 12.0
MIN = 6.5

# reference -> the Kokoro takes it is made of, in order (line ids)
CAST = {
    "leah": ["1_2_020_leah", "1_2_050_leah", "1_1b_020_leah", "1_3_080_leah", "1_4_080_leah", "2_5b_040_leah"],
    "leah_whisper": ["1_7_030_leah", "2_4_120_leah", "2_6_010_leah"],
    "youngleah": ["p2_020_youngleah", "p1_050_youngleah"],
    "peter": ["1_5_010_peter", "1_5_030_peter", "1_4_130_peter"],
    "peta": ["2_4_040_peta", "2_5_010_peta"],
    "okoye": ["2_3_050_okoye", "2_5b_060_okoye"],
    "father": ["p1_010_father", "p1_030_father", "p1_070_father"],
    "mother": ["p1_020_mother", "p1_040_mother", "p1_080_mother", "p1_060_mother"],
    "dana": ["1_8_030_dana", "1_8_010_dana", "2_1_020_dana"],
    "milo": ["1_4_030_milo"],
    "june": ["1_4_010_june", "1_4_060_june"],
    "halcyon": ["1_1_010_halcyon"],
    "rep": ["2_1_010_rep", "2_1_040_rep"],
}


def take(line_id: str) -> np.ndarray:
    raw = subprocess.run(["git", "show", f"{REV}:public/assets/audio/voice/{line_id}.ogg"], cwd=ROOT,
                         check=True, capture_output=True).stdout
    pcm = subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-i", "pipe:0", "-ac", "1", "-ar", str(RATE),
                          "-f", "f32le", "pipe:1"], input=raw, check=True, capture_output=True).stdout
    return np.frombuffer(pcm, dtype=np.float32)


def main() -> None:
    os.makedirs(OUT, exist_ok=True)
    gap = np.zeros(int(GAP * RATE), dtype=np.float32)
    for name, ids in CAST.items():
        clips = [take(i) for i in ids]
        parts: list[np.ndarray] = []
        while sum(len(p) for p in parts) < MIN * RATE or not parts:
            for c in clips:
                parts += [c, gap]
                if sum(len(p) for p in parts) >= WANT * RATE:
                    break
            if sum(len(p) for p in parts) >= WANT * RATE:
                break
        y = np.concatenate(parts)[: int(WANT * RATE)]
        buf = io.BytesIO()
        sf.write(buf, y, RATE, format="FLAC", subtype="PCM_16")
        with open(os.path.join(OUT, f"{name}.flac"), "wb") as f:
            f.write(buf.getvalue())
        print(f"{name:<14} {len(y) / RATE:5.1f} s from {len(ids)} takes")


if __name__ == "__main__":
    main()
