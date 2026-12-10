#!/usr/bin/env python3
"""Each box's Listen button must play exactly that box: no words of the box before, nothing cut off.

    python3 tools/snap_boxes.py <text id> …      (after tools/build_readalong.py)

The read-along times come from Whisper, whose word times can be a little early or late.  A box's
first line is moved to the end of the longest pause between the previous box's last line and its own
first line (where the voice begins again),
and the first box starts at the very first sound.  The reader plays a box from its first line to just
before the next box begins, so with the starts in the pauses each box plays its own words only.
Lists the boxes where no pause was found near the start (worth a listen)."""
import json, pathlib, sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import build_readalong as R  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent


def snap(tid):
    t = json.loads((ROOT / "data/library" / f"{tid}.json").read_text())
    f = ROOT / "data/sync" / f"{tid}.json"
    segs = json.loads(f.read_text())["segs"]
    gaps, dur = R.pauses(R.load_audio(ROOT / t["audio"]))
    gaps = [g for g in gaps if g[1] - g[0] >= 0.3]
    firsts = {}
    for k, s in enumerate(segs):
        firsts.setdefault(s[0], k)
    unsure = []
    for box, k in sorted(firsts.items()):
        s = segs[k][3]
        if k == 0:
            lead = next((g for g in gaps if g[0] <= 0.05), None)
            new = max(0.0, (lead[1] if lead else 0.0) - 0.1)
        else:
            prev_end = segs[k - 1][4]
            # the pause in which the voice stops after the previous box and starts this one
            # the boundary is the longest pause between the start of the previous box's last line and
            # the end of this box's first line (Whisper's times can be a second off, the pauses are not; only pauses ending
            # within 1.5 s before to 3.5 s after Whisper's start count)
            box_start = segs[firsts[box - 1]][3] if box - 1 in firsts else 0
            cand = [g for g in gaps if g[0] > box_start + 0.4 and s - 1.5 <= g[1] <= s + 3.5]
            if not cand:
                unsure.append(box + 1)
                continue
            g = max(cand, key=lambda g: g[1] - g[0])
            new = max(g[0], g[1] - 0.1)
            for j in range(firsts[box - 1], k):          # the previous box's lines end in or before the pause
                if segs[j][4] > g[0]:
                    segs[j][4] = round(g[0], 2)
                if segs[j][3] > segs[j][4] - 0.3:
                    segs[j][3] = round(max(segs[j - 1][4] if j else 0, segs[j][4] - 0.3), 2)
            if segs[k][4] < new + 0.3:
                segs[k][4] = round(new + 0.3, 2)
        segs[k][3] = round(new, 2)
    f.write_text(json.dumps({"segs": segs}, separators=(",", ":")) + "\n")
    print(tid, "boxes", len(firsts), f"(no pause found before box {unsure}, worth a listen)" if unsure else "")
    return unsure


if __name__ == "__main__":
    for tid in sys.argv[1:]:
        snap(tid)
