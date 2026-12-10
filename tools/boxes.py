"""Long passages split into smaller boxes (Mor, December 2026).

A box that holds a whole sutta section is too much to read, listen to and translate at once.  Where
a passage runs "statement – katame …? – the list or examples – imehi kho … (conclusion)", the
question closes the first box, the examples are the second and the conclusion the third, as Mor
asked for AN 3.19 (the shopkeeper); the same is done for the other long passages of the book's
texts.  Each split gives the Pāḷi and Bhikkhu Bodhi's English at the same places.

d["boxOf"] keeps, for every box, the number of the passage it came from, so the reader can carry
over what a student wrote in "My translation" for the old, longer passage (it goes to the first of
its boxes).  The read-along timings are made from the boxes (tools/build_readalong.py), so each box's
Listen button plays exactly that box.

corrections.apply() calls apply(d) after everything else; running it twice changes nothing."""

# text -> {passage: ([Pāḷi words that open each new box], [English words that open each new box])}
SPLITS = {
    "ncrp-2-1-2": {
        0: (["idha, bhikkhave, pāpaṇiko", "imehi kho"], ["Here, a shopkeeper", "Possessing these three"]),
        1: (["idha, bhikkhave, bhikkhu", "imehi kho"], ["Here, a bhikkhu", "Possessing these three"]),
        2: (["idha, bhikkhave, pāpaṇiko", "imehi kho"], ["Here, a shopkeeper", "Possessing these three"]),
        3: (["idha, bhikkhave, bhikkhu", "imehi kho"], ["Here, a bhikkhu", "Possessing these three"]),
    },
    "ncrp-2-2-2": {
        0: (["assaddho", "imehi kho"], ["(1)", "Possessing these five"]),
        1: (["saddho", "imehi kho"], ["(1)", "Possessing these five"]),
    },
    "ncrp-3-1-3": {
        0: (["akusalañ ca h’idaṃ", "yasmā ca kho, bhikkhave, akusalaṃ pahīnaṃ"],
            ["If this abandoning", "But because the abandoning"]),
        1: (["kusalañ ca h’idaṃ", "yasmā ca kho, bhikkhave, kusalaṃ bhāvitaṃ"],
            ["If this developing", "But because the developing"]),
    },
    "ncrp-3-2-4": {
        1: (["evameva kho"], ["so, great king, when"]),
    },
    "ncrp-4-2-4": {
        1: (["imehi kho"], ["Possessing these five"]),
        3: (["imehi kho"], ["Possessing these five"]),
    },
    "ncrp-6-1-3": {
        0: (["addasā kho"], ["There the brahmin Sela saw"]),
    },
    "ncrp-6-1-4": {
        0: (["tathāgato ca", "ime kho"], ["The Tathāgata", "These, bhikkhus"]),
    },
    "ncrp-7-2-1": {
        1: (["ratto kho", "tasmā’yaṃ"], ["One excited", "Therefore this fire"]),
        2: (["duṭṭho kho", "tasmā’yaṃ"], ["One full of hatred", "Therefore this fire"]),
        3: (["mūḷho kho", "tasmā’yaṃ"], ["One who is deluded", "Therefore this fire"]),
    },
    "ncrp-7-2-2": {
        2: (["evameva kho"], ["Just so, great king"]),
    },
}


def _split_tokens(toks, marks, tid, pi):
    starts, text, pos = [], "", []
    for t in toks:
        pos.append(len(text))
        text += t[0]
    low = text.lower()
    at = 0
    for m in marks:
        i = low.find(m.lower(), at)
        if i < 0 or i not in pos:
            raise SystemExit(f"boxes: {tid} passage {pi + 1}: cannot split at {m!r}")
        starts.append(pos.index(i))
        at = i + 1
    cuts = [0] + starts + [len(toks)]
    out = []
    for a, b in zip(cuts, cuts[1:]):
        part = [list(t) for t in toks[a:b]]
        while part and len(part[0]) == 1 and not part[0][0].strip():
            part.pop(0)
        while part and len(part[-1]) == 1 and not part[-1][0].strip():
            part.pop()
        if part and len(part[-1]) == 1:
            part[-1][0] = part[-1][0].rstrip()
        if part and len(part[0]) == 1:
            part[0][0] = part[0][0].lstrip()
        out.append(part)
    return out


def _split_en(en, marks, tid, pi):
    out, at = [], 0
    for m in marks:
        i = en.find(m, at)
        if i < 0:
            raise SystemExit(f"boxes: {tid} passage {pi + 1}: English has no {m!r}")
        out.append(en[at:i].strip())
        at = i
    out.append(en[at:].strip())
    return out


def unsplit(d):
    """Back to the book's passages, so corrections that name a passage by its number still find it."""
    box_of = d.pop("boxOf", None)
    if not box_of:
        return d
    paras = []
    for k, p in zip(box_of, d["paras"]):
        if len(paras) > k:
            q = paras[k]
            q["t"] = q["t"] + [[" "]] + p["t"]
            q["en"] = (q.get("en", "") + " " + p.get("en", "")).strip()
        else:
            paras.append(p)
    d["paras"] = paras
    return d


def apply(d):
    plan = SPLITS.get(d["id"])
    if not plan or "boxOf" in d:
        return d
    paras, box_of = [], []
    for pi, p in enumerate(d["paras"]):
        if pi not in plan:
            paras.append(p)
            box_of.append(pi)
            continue
        marks, en_marks = plan[pi]
        parts = _split_tokens(p["t"], marks, d["id"], pi)
        ens = _split_en(p.get("en", ""), en_marks, d["id"], pi)
        for k, toks in enumerate(parts):
            q = {kk: vv for kk, vv in p.items() if kk not in ("t", "en")} if k == 0 else {}
            q["t"] = toks
            q["en"] = ens[k]
            paras.append(q)
            box_of.append(pi)
    d["paras"] = paras
    d["boxOf"] = box_of
    return d
