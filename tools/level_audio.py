#!/usr/bin/env python3
"""Bring Mor's readings to one even loudness, the same as the Practicing the cases clips
(about -16.5 LUFS), without hurting the sound.

    python3 tools/level_audio.py audio/<text id>.m4a [more files...]

Chain: gain -> very gentle 1.5:1 compressor (only the loudest syllables; costs about 1 dB
of the natural dynamics) -> look-ahead limiter at -1.5 dBFS so nothing clips.  The gain is measured and corrected until the
result lands within 0.3 LU of the target.  Written at 96 kbit/s AAC (a bit above the
64k of the first encode) so a second encode adds no audible loss.  Files already at the
target are left untouched.
"""
import re, subprocess, sys, tempfile, os, shutil

TARGET = -16.5


def loudness(path, af=None):
    cmd = ["ffmpeg", "-hide_banner", "-nostats", "-i", path]
    cmd += ["-af", (af + "," if af else "") + "ebur128=peak=true", "-f", "null", "-"]
    out = subprocess.run(cmd, capture_output=True, text=True).stderr
    summ = out[out.rfind("Summary:"):]
    i = float(re.search(r"I:\s+(-?[\d.]+|-inf) LUFS", summ).group(1))
    p = float(re.search(r"Peak:\s+(-?[\d.]+|-inf) dBFS", summ).group(1))
    return i, p


def chain(gain):
    return (f"highpass=f=60,volume={gain:.2f}dB,"
            "acompressor=threshold=-8dB:ratio=1.5:attack=10:release=150:knee=6,"
            "alimiter=limit=-1.5dB:attack=5:release=80:level=disabled,"
            "aresample=48000")


def level(path):
    i0, p0 = loudness(path)
    if abs(i0 - TARGET) <= 0.5 and p0 <= -1.0:
        print(f"{path}: already even ({i0} LUFS), left as is")
        return
    gain = TARGET - i0
    for _ in range(4):
        i, p = loudness(path, chain(gain))
        if abs(i - TARGET) <= 0.3:
            break
        gain += TARGET - i
    tmp = tempfile.mktemp(suffix=".m4a")
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", path, "-af", chain(gain),
                    "-c:a", "aac", "-b:a", "96k", "-ac", "1", "-ar", "48000", "-movflags", "+faststart", tmp],
                   check=True)
    i1, p1 = loudness(tmp)
    shutil.move(tmp, path)
    print(f"{path}: {i0} LUFS (peak {p0}) -> {i1} LUFS (peak {p1}), gain {gain:+.1f} dB")


if __name__ == "__main__":
    for f in sys.argv[1:]:
        level(f)
