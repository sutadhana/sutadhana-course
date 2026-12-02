#!/usr/bin/env python3
"""Read-along timings for Mor's readings: data/sync/<text>.json

    pip install faster-whisper rapidfuzz numpy        (once; the model downloads by itself)
    python3 tools/build_readalong.py                  (every text with audio that has no timings yet)
    python3 tools/build_readalong.py ncrp-5-1-1 …     (these texts, again)

How it works: Whisper listens to the recording and writes down what it hears, word by word,
with times (kept in tools/readalong/<text>.json, so a text is only transcribed once).  Its
spelling of the Pāḷi is rough, so the words are matched to the real text letter by letter
(rapidfuzz); each line of a verse, or each sentence of prose, gets the time of its first and
last word.  Mor's spoken introductions ("Lesson 4, initial reading 3 …") simply don't match
anything and are skipped.  Where Whisper skipped or garbled a stretch, a second listening (chunk
by chunk between pauses) is tried, and lines still not found are placed at the pauses between
the lines around them, each about as long as its syllables need; these are listed when the
script runs, as the ones worth checking by ear.  The reader highlights the line being read and
plays single lines.

Output: {"segs": [[passage, first token, last token, start s, end s], …]}; token indices are
those of the text's paragraph "t" lists.
"""
import json, pathlib, re, subprocess, sys, unicodedata
import numpy as np

ROOT = pathlib.Path(__file__).resolve().parent.parent
LIB, OUT, CACHE = ROOT / "data/library", ROOT / "data/sync", ROOT / "tools/readalong"
VOW = re.compile(r"[aiueoāīū]")
LONG = re.compile(r"[āīūeo]|(?:([kgcjṭḍtdpbmnlsyv])\1)|ṃ")

def units(t):
    """Lines of verse (a line break) and sentences of prose (. ? ! ; :), with a syllable weight."""
    out = []
    for pi, p in enumerate(t["paras"]):
        start, w = None, 0.0
        for ti, tok in enumerate(p["t"]):
            if len(tok) > 1:
                if start is None: start = ti
                s = tok[0].lower(); w += len(VOW.findall(s)) + 0.6 * len(LONG.findall(s))
            elif start is not None and ("\n" in tok[0] or re.search(r"[.?!;:]", tok[0])):
                out.append([pi, start, ti - 1, w]); start, w = None, 0.0
        if start is not None: out.append([pi, start, len(p["t"]) - 1, w])
    merged = []   # a one-word scrap joins the line before it
    for u in out:
        if merged and u[3] < 3 and merged[-1][0] == u[0]: merged[-1][2] = u[2]; merged[-1][3] += u[3]
        else: merged.append(u)
    return merged

def norm(s):
    s = s.lower().replace("ṃ", "m").replace("ṁ", "m").replace("ṅ", "n").replace("ñ", "n")
    s = "".join(c for c in unicodedata.normalize("NFD", s) if "a" <= c <= "z")
    s = re.sub(r"ng\b", "m", s); s = re.sub(r"(.)\1+", r"\1", s)
    return s.replace("h", "")

def load_audio(path):
    raw = subprocess.run(["ffmpeg", "-v", "quiet", "-i", str(path), "-ac", "1", "-ar", "16000", "-f", "s16le", "-"], capture_output=True).stdout
    return np.frombuffer(raw, np.int16).astype(np.float32) / 32768

_model = None
def transcribe(t, second=False):
    """Whisper's words with times.  The second pass (only for texts where the first one left lines
    unfound) listens chunk by chunk between pauses, which skips less when the first pass drifted."""
    global _model
    cache = CACHE / f"{t['id']}{'.b' if second else ''}.json"
    if cache.exists(): return json.loads(cache.read_text())
    from faster_whisper import WhisperModel
    if _model is None: _model = WhisperModel("small", device="cpu", compute_type="int8")
    text = " ".join("".join(x[0] for x in p["t"]).replace("\n", " ") for p in t["paras"])
    opts = dict(condition_on_previous_text=False, vad_filter=True, vad_parameters=dict(min_silence_duration_ms=400)) if second \
        else dict(condition_on_previous_text=True, vad_filter=False)
    segs, _ = _model.transcribe(load_audio(ROOT / t["audio"]), language="en", initial_prompt=text[:600], word_timestamps=True, beam_size=1, **opts)
    words = [(round(w.start, 2), round(w.end, 2), w.word) for s in segs for w in s.words]
    CACHE.mkdir(parents=True, exist_ok=True); cache.write_text(json.dumps(words, ensure_ascii=False))
    return words

def align(t, words):
    from rapidfuzz.distance import Levenshtein
    U = units(t)
    ref, rword, wunit = [], [], []
    for k, (pi, a, b, _) in enumerate(U):
        for tok in t["paras"][pi]["t"][a:b + 1]:
            n = norm(tok[0]) if len(tok) > 1 else ""
            if not n: continue
            wi = len(wunit); wunit.append(k)
            ref += list(n) + [" "]; rword += [wi] * len(n) + [-1]
    hyp, hword, hw = [], [], []
    for s0, s1, w in words:
        if s1 - s0 < 0.06: continue          # words with no length are Whisper repeating itself
        for part in re.split(r"[\s\-]+", w):
            n = norm(part)
            if not n: continue
            j = len(hw); hw.append((s0, s1, n))
            hyp += list(n) + [" "]; hword += [j] * len(n) + [-1]
    R, H = "".join(ref), "".join(hyp)
    votes = {}
    for tag, i1, i2, j1, j2 in Levenshtein.opcodes(R, H):
        if tag != "equal": continue
        for d in range(i2 - i1):
            i, j = i1 + d, j1 + d
            if rword[i] >= 0 and hword[j] >= 0:
                v = votes.setdefault(rword[i], {}); v[hword[j]] = v.get(hword[j], 0) + 1
    wlen = {}; wtxt = {}
    for i, w in enumerate(rword):
        if w >= 0: wlen[w] = wlen.get(w, 0) + 1; wtxt[w] = wtxt.get(w, "") + R[i]
    best = {}
    for w, v in votes.items():
        j, n = max(v.items(), key=lambda x: x[1])
        if n >= 2 or wlen[w] <= 2: best[w] = j
    byunit = {}
    for w, k in enumerate(wunit): byunit.setdefault(k, []).append(w)
    N, segs = len(U), [[None, None] for _ in U]
    for k, ws in byunit.items():
        solid = [w for w in ws if w in best and wlen[w] >= 3] or [w for w in ws if w in best]
        if not solid: continue
        j, si = best[solid[0]], ws.index(solid[0])   # short words before the first sure word: the transcript's words just before
        while si > 0 and j > 0 and hw[j - 1][2] == wtxt[ws[si - 1]]: j -= 1; si -= 1
        segs[k][0] = hw[j][0]
        j, ei = best[solid[-1]], ws.index(solid[-1])
        while ei < len(ws) - 1 and j + 1 < len(hw) and hw[j + 1][2] == wtxt[ws[ei + 1]]: j += 1; ei += 1
        segs[k][1] = hw[j][1]
        # whole line found: its first and last words (or the word next to them) were heard
        segs[k].append(si <= 1 and ei >= len(ws) - 2)
    return U, segs

def trusted(U, segs):
    """Lines whose found times look right: both ends found, a sensible length for their syllables,
    and in order with the lines around them."""
    W = [u[3] for u in U]
    found = [k for k, sg in enumerate(segs) if sg[0] is not None and sg[1] is not None and sg[1] > sg[0] and (len(sg) < 3 or sg[2])]
    if not found: return [False] * len(U), 0.3
    rate = float(np.median([(segs[k][1] - segs[k][0]) / W[k] for k in found]))
    ok = [k in found and 0.45 <= (segs[k][1] - segs[k][0]) / (rate * W[k]) <= 2.0 for k in range(len(U))]
    last = -1.0
    for k in range(len(U)):                 # keep the lines in order: a line that jumps back is not trusted
        if ok[k] and segs[k][0] < last - 0.15: ok[k] = False
        if ok[k]: last = segs[k][1]
    return ok, rate

def pauses(x):
    """Pauses in the recording: (start, end) in seconds, from the loudness of 10 ms frames."""
    hop, win = 160, 400
    n = 1 + (len(x) - win) // hop
    e = np.array([np.mean(x[i * hop:i * hop + win] ** 2) for i in range(n)])
    db = np.convolve(10 * np.log10(e + 1e-10), np.ones(5) / 5, mode="same")
    real = db[db > -95]
    sil = db < (np.percentile(real, 60) - 17 if len(real) else -60)
    out, i = [], 0
    while i < n:
        if sil[i]:
            j = i
            while j < n and sil[j]: j += 1
            if j - i >= 18: out.append((i / 100, j / 100))
            i = j
        else: i += 1
    return out, len(x) / 16000

def fill(U, segs, ok, rate, gaps, dur):
    """Lines not found in the transcript: placed at the pauses between the lines around them,
    each about as long as its syllables need."""
    import math
    N, W = len(U), [u[3] for u in U]
    out = [list(s[:2]) if ok[k] else [None, None] for k, s in enumerate(segs)]
    k = 0
    while k < N:
        if ok[k]: k += 1; continue
        k2 = k
        while k2 + 1 < N and not ok[k2 + 1]: k2 += 1
        T0 = out[k - 1][1] if k > 0 else 0.0
        T1 = out[k2 + 1][0] if k2 + 1 < N else dur
        inner = [g for g in gaps if g[0] > T0 + 0.05 and g[1] < T1 - 0.05]
        # speech starts after the pause at T0 and ends before the pause at T1
        s0 = next((g[1] for g in gaps if g[0] <= T0 + 0.05 < g[1]), T0) if k > 0 else next((g[1] for g in gaps if g[0] <= 0.05), 0.0)
        s1 = next((g[0] for g in gaps if g[0] < T1 - 0.05 <= g[1]), T1)
        n = k2 - k + 1
        cand_starts = [(s0, 0.0)]
        if k == 0:   # the reading may begin with a spoken introduction ("Lesson 2, further readings …")
            cand_starts += [(g[1], 0.08 * (g[1] - s0)) for g in inner]
        best = None
        for st, pen in cand_starts:
            G = [g for g in inner if g[0] > st + 0.1]
            M = len(G)
            uc = lambda a, b, w: 4 * math.log(max(0.2, b - a) / (rate * w)) ** 2
            gb = lambda g: -1.2 * math.log(1 + 3 * (g[1] - g[0]))
            if n == 1:
                cost = pen + uc(st, s1, W[k]); segsr = [(st, s1)]
            else:
                if M < n - 1: continue
                INF = 1e18
                dp = [[INF] * M for _ in range(n - 1)]; bk = [[-1] * M for _ in range(n - 1)]
                for j in range(M): dp[0][j] = uc(st, G[j][0], W[k]) + gb(G[j])
                for i in range(1, n - 1):
                    for j in range(i, M):
                        for jj in range(i - 1, j):
                            c = dp[i - 1][jj] + uc(G[jj][1], G[j][0], W[k + i]) + gb(G[j])
                            if c < dp[i][j]: dp[i][j] = c; bk[i][j] = jj
                cost, jl = INF, -1
                for j in range(n - 2, M):
                    c = dp[n - 2][j] + uc(G[j][1], s1, W[k2])
                    if c < cost: cost, jl = c, j
                if jl < 0: continue
                ch = [jl]
                for i in range(n - 2, 0, -1): ch.append(bk[i][ch[-1]])
                ch = ch[::-1]
                segsr, prev = [], st
                for j in ch: segsr.append((prev, G[j][0])); prev = G[j][1]
                segsr.append((prev, s1)); cost += pen
            if best is None or cost < best[0]: best = (cost, segsr)
        if best is None:   # too few pauses: share the time out by syllables
            tot = sum(W[k:k2 + 1]); t = s0; segsr = []
            for i in range(k, k2 + 1):
                d = (s1 - s0) * W[i] / tot; segsr.append((t, t + d)); t += d
            best = (0, segsr)
        for i, (a, b) in enumerate(best[1]): out[k + i] = [a, b]
        k = k2 + 1
    return out

def build(tid):
    t = json.loads((LIB / f"{tid}.json").read_text())
    if not t.get("audio"): return None
    U, segs = align(t, transcribe(t))
    ok, rate = trusted(U, segs)
    if not all(ok):                       # a second listening, for the lines the first one missed
        U, segs2 = align(t, transcribe(t, second=True))
        ok2, rate2 = trusted(U, segs2)
        segs = [segs[k] if ok[k] else segs2[k] for k in range(len(U))]
        ok, rate = trusted(U, segs)
    gaps, dur = pauses(load_audio(ROOT / t["audio"]))
    final = fill(U, segs, ok, rate, gaps, dur)
    for k in range(1, len(final)):        # in order, no overlaps
        if final[k][0] < final[k - 1][1]: final[k][0] = final[k - 1][1]
        if final[k][1] < final[k][0] + 0.3: final[k][1] = final[k][0] + 0.3
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / f"{tid}.json").write_text(json.dumps({"segs": [[u[0], u[1], u[2], round(a, 2), round(b, 2)] for u, (a, b) in zip(U, final)]}, separators=(",", ":")) + "\n")
    placed = [k for k in range(len(U)) if not ok[k]]
    print(tid, len(U), "lines", f"(placed by the pauses, worth a listen: {placed})" if placed else "")
    return placed

if __name__ == "__main__":
    ids = sys.argv[1:] or [x["id"] for x in json.loads((LIB / "index.json").read_text()) if x.get("audio") and not (OUT / f"{x['id']}.json").exists()]
    for tid in ids: build(tid)
