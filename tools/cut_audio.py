#!/usr/bin/env python3
"""Cut stretches out of one of Mor's recordings without re-encoding it (no loss of quality).

    python3 tools/cut_audio.py audio/<text>.m4a  START-END [START-END …]

Used to take out what he says before the Pāḷi (the lesson, reading or verse number), so that
the first box of a text — and the whole recording — starts with the Pāḷi itself.  The AAC frames
(1024 samples each) are copied as they are; only whole frames inside a cut are left out.  The
cuts lie in the pauses, so the joins are silent.

Afterwards the read-along timings must follow the shorter recording: the script also moves the
Whisper transcript kept in tools/readalong/<text>(.b).json (removing the words that were cut), so
tools/build_readalong.py <text> then rebuilds data/sync/<text>.json without listening again.
Prints the cuts as removed, in seconds of the old recording."""
import json, pathlib, subprocess, sys, tempfile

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


def cut(path, cuts):
    path = pathlib.Path(path)
    rate = int(subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a:0", "-show_entries", "stream=sample_rate",
                               "-of", "csv=p=0", str(path)], capture_output=True, text=True).stdout.strip())
    fdur = 1024 / rate
    with tempfile.TemporaryDirectory() as tmp:
        a = pathlib.Path(tmp) / "a.aac"
        subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-i", str(path), "-c", "copy", "-f", "adts", str(a)], check=True)
        fr = frames(a.read_bytes())
        # the first frame of the ADTS stream is the encoder's priming frame (the .m4a skips it)
        keep, removed = [], []
        for k, f in enumerate(fr):
            t = (k - 1) * fdur          # start of this frame in the recording's own time
            if k > 0 and any(s <= t and t + fdur <= e for s, e in cuts):
                continue
            keep.append(f)
        b = pathlib.Path(tmp) / "b.aac"
        b.write_bytes(b"".join(keep))
        out = pathlib.Path(tmp) / "out.m4a"
        subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-i", str(b), "-c", "copy", "-movflags", "+faststart", str(out)], check=True)
        path.write_bytes(out.read_bytes())
    # what was actually removed, in whole frames
    for s, e in cuts:
        k0 = int(-(-s // fdur)); k1 = int(e // fdur)
        if k1 > k0:
            removed.append((k0 * fdur, k1 * fdur))
    return removed


def moved(t, removed):
    """A time of the old recording in the new one (None if it was cut)."""
    shift = 0.0
    for s, e in removed:
        if t >= e:
            shift += e - s
        elif t > s:
            return None
    return round(t - shift, 2)


if __name__ == "__main__":
    path = sys.argv[1]
    cuts = [tuple(float(x) for x in c.split("-")) for c in sys.argv[2:]]
    removed = cut(path, cuts)
    tid = pathlib.Path(path).stem
    for name in (f"{tid}.json", f"{tid}.b.json"):
        f = ROOT / "tools" / "readalong" / name
        if f.exists():
            words = []
            for s, e, w in json.loads(f.read_text()):
                s2, e2 = moved(s, removed), moved(e, removed)
                if s2 is not None and e2 is not None:
                    words.append([s2, e2, w])
            f.write_text(json.dumps(words, ensure_ascii=False))
    print(tid, "removed", [(round(s, 2), round(e, 2)) for s, e in removed])
