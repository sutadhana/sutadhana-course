#!/usr/bin/env python3
"""Check, by listening, that every box's Listen button starts exactly where the box starts.

    python3 tools/check_boxes.py <text id> …      (after build_readalong.py and snap_boxes.py)

For each place where one box ends and the next begins, Whisper listens to the recording around it
(16 seconds).  Every pause there is a candidate; the one where the words after it sound like the
first words of the next box, and the words before it like the last words of the box before, wins,
and the next box's first line is set to start in that pause.  The score (0–100) of each boundary is
printed; low ones are worth a listen.  Also confirms that the recording starts with the Pāḷi."""
import json, pathlib, re, sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import build_readalong as R  # noqa: E402
from rapidfuzz import fuzz  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
_model = None


def listen(x, a, b, prompt=None):
    global _model
    if _model is None:
        from faster_whisper import WhisperModel
        _model = WhisperModel("small", device="cpu", compute_type="int8")
    seg = x[int(a * 16000):int(b * 16000)]
    ss, _ = _model.transcribe(seg, language="en", beam_size=5, condition_on_previous_text=False, word_timestamps=True,
                              vad_filter=False, initial_prompt=prompt)
    return [(w.start + a, w.end + a, R.norm(w.word)) for s in ss for w in s.words if R.norm(w.word)]


def box_words(p):
    return [R.norm(t[0]) for t in p["t"] if len(t) > 1 and R.norm(t[0])]


def check(tid, fix=False):
    """Reports how well each boundary matches.  With fix=True, boundaries scoring 75 or more are set
    to the pause found (snap_boxes.py's longest-pause rule is usually the safer one)."""
    t = json.loads((ROOT / "data/library" / f"{tid}.json").read_text())
    f = ROOT / "data/sync" / f"{tid}.json"
    segs = json.loads(f.read_text())["segs"]
    x = R.load_audio(ROOT / t["audio"])
    gaps, dur = R.pauses(x)
    gaps = [g for g in gaps if g[1] - g[0] >= 0.25]
    firsts = {}
    for k, s in enumerate(segs):
        firsts.setdefault(s[0], k)
    report = []
    # the recording begins with the first box
    w = listen(x, 0, min(dur, 6))
    head = "".join(z[2] for z in w)[:14]
    want = "".join(box_words(t["paras"][0]))[:14]
    report.append(("start", round(fuzz.partial_ratio(head, want)), head, want))
    for box, k in sorted(firsts.items()):
        if k == 0:
            continue
        est = segs[k][3]
        a, b = max(0, est - 8), min(dur, est + 8)
        text = lambda p: "".join(z[0] for z in p["t"]).replace("\n", " ")
        words = listen(x, a, b, prompt=(text(t["paras"][box - 1])[-120:] + " " + text(t["paras"][box])[:120]))
        nxt = "".join(box_words(t["paras"][box]))[:16]
        prv = "".join(box_words(t["paras"][box - 1]))[-16:]
        best = None
        for g in gaps:
            if not (a + 0.5 < g[1] < b - 1.0) or g[1] <= segs[k - 1][3] + 0.3 or g[0] >= segs[k][4]:
                continue
            after = "".join(z[2] for z in words if z[0] >= g[1] - 0.25)[:16]
            before = "".join(z[2] for z in words if z[1] <= g[0] + 0.25)[-16:]
            sc = 0.6 * fuzz.ratio(after, nxt) + 0.4 * fuzz.ratio(before, prv)
            if best is None or sc > best[0]:
                best = (sc, g, after, before)
        if best is None:
            report.append((box + 1, 0, "", nxt))
            continue
        sc, g, after, before = best
        if fix and sc >= 75:
            new = round(max(g[0], g[1] - 0.1), 2)
            segs[k][3] = new
            if segs[k - 1][4] > new:
                segs[k - 1][4] = round(max(segs[k - 1][3] + 0.3, g[0]), 2)
            if k + 1 < len(segs) and segs[k][4] <= new:
                segs[k][4] = round(new + 0.3, 2)
        report.append((box + 1, round(sc), after, nxt))
    if fix:
        f.write_text(json.dumps({"segs": segs}, separators=(",", ":")) + "\n")
    return report


if __name__ == "__main__":
    for tid in [a for a in sys.argv[1:] if not a.startswith("--")]:
        for r in check(tid):
            print(tid, *r, flush=True)
