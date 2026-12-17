#!/usr/bin/env python3
"""Silence mouth sounds (lip smacks, saliva clicks, breaths) between the boxes of one of Mor's
recordings, without re-encoding it: the reading itself stays byte for byte as it was.

    python3 tools/mute_audio.py audio/<text>.m4a START-END [START-END …]
    python3 tools/mute_audio.py audio/<text>.m4a --gaps <text id> [--dry-run]

Every AAC frame (1024 samples) whose sound lies wholly inside a range is swapped for the
recording's own silent frame (the pauses are already digital silence), so nothing outside the
ranges changes and the recording keeps its length: the read-along timings stay valid.

--gaps finds the ranges itself from data/sync/<text>.json: for each box, from the end of the
last word (where the voice has died away below -55 dB) to 30 ms before the next box's first
sound (the last box: to the end of the recording).  --dry-run only prints them."""
import json, pathlib, subprocess, sys, tempfile, wave
from collections import Counter

ROOT = pathlib.Path(__file__).resolve().parent.parent


def frames(adts):
    out, i = [], 0
    while i + 7 <= len(adts):
        if adts[i] != 0xFF or (adts[i + 1] & 0xF0) != 0xF0:
            raise SystemExit("not an ADTS stream")
        n = ((adts[i + 3] & 0x03) << 11) | (adts[i + 4] << 3) | (adts[i + 5] >> 5)
        out.append(adts[i:i + n])
        i += n
    return out


def levels(path, hop_s=0.005):
    """Loudness (dB) of every 5 ms of the decoded recording."""
    import numpy as np
    with tempfile.TemporaryDirectory() as tmp:
        w = pathlib.Path(tmp) / "a.wav"
        subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-i", str(path), "-ac", "1", "-f", "wav", str(w)], check=True)
        r = wave.open(str(w))
        sr = r.getframerate()
        x = np.frombuffer(r.readframes(r.getnframes()), dtype=np.int16).astype(float) / 32768
    hop = int(hop_s * sr)
    n = len(x) // hop
    return 20 * np.log10(np.sqrt((x[:n * hop].reshape(n, hop) ** 2).mean(1) + 1e-12)), len(x) / sr


def gaps(path, tid):
    segs = json.loads((ROOT / "data" / "sync" / f"{tid}.json").read_text())["segs"]
    L, dur = levels(path)
    T = lambda t: max(0, int(round(t / 0.005)))
    out = []
    boxes = sorted({s[0] for s in segs})
    for bx in boxes:
        last = [s for s in segs if s[0] == bx][-1]
        nxt = [s for s in segs if s[0] > bx]
        i = T(last[4] - 0.25)                      # the line's end can be a little late or early
        # a real pause: 120 ms of quiet, not the short closure of a stop (the t before the last ti of hotī’ti)
        while i < len(L) and not L[i:i + 24].max() < -55:
            i += 1
        start = i * 0.005
        if nxt:
            j = T(nxt[0][3] - 0.35)
            while j < len(L) and not (L[j] > -30 and L[j:j + 20].mean() > -35):
                j += 1
            while j > 0 and L[j - 1] > -65:           # take in the soft start of the first sound
                j -= 1
            end = j * 0.005 - 0.03
        else:
            end = dur
        if end - start > 0.1:
            out.append((bx, round(start, 3), round(end, 3), round(float(L[T(start):T(end)].max()), 1)))
    return out


def mute(path, ranges):
    path = pathlib.Path(path)
    rate = int(subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a:0", "-show_entries", "stream=sample_rate",
                               "-of", "csv=p=0", str(path)], capture_output=True, text=True).stdout.strip())
    fdur = 1024 / rate
    with tempfile.TemporaryDirectory() as tmp:
        a = pathlib.Path(tmp) / "a.aac"
        subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-i", str(path), "-c", "copy", "-f", "adts", str(a)], check=True)
        fr = frames(a.read_bytes())
        # the recording's own silent frame: the commonest one by far (the pauses are digital silence)
        body, count = Counter(f[7:] for f in fr).most_common(1)[0]
        if count < 50 or len(body) > 16:
            raise SystemExit("no silent frame found in this recording")
        silent = next(f for f in fr if f[7:] == body)
        n = 0
        for k in range(len(fr)):
            # frame k sounds from k·fdur to (k+2)·fdur (its window overlaps the next frame)
            if any(s <= k * fdur and (k + 2) * fdur <= e for s, e in ranges) and fr[k] != silent:
                fr[k] = silent
                n += 1
        b = pathlib.Path(tmp) / "b.aac"
        b.write_bytes(b"".join(fr))
        out = pathlib.Path(tmp) / "out.m4a"
        subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-i", str(b), "-c", "copy", "-movflags", "+faststart", str(out)], check=True)
        path.write_bytes(out.read_bytes())
    return n


if __name__ == "__main__":
    args = sys.argv[1:]
    if not args:
        raise SystemExit(__doc__)
    path = ROOT / args[0] if not pathlib.Path(args[0]).is_absolute() else pathlib.Path(args[0])
    if "--gaps" in args:
        tid = args[args.index("--gaps") + 1]
        found = gaps(path, tid)
        for bx, s, e, peak in found:
            print(f"box {bx + 1}: {s:.3f}–{e:.3f} s ({e - s:.2f} s, loudest sound {peak} dB)")
        ranges = [(s, e) for _, s, e, _ in found]
    else:
        ranges = [tuple(float(v) for v in a.split("-")) for a in args[1:]]
    if "--dry-run" not in args:
        print(f"{mute(path, ranges)} frames silenced")
