"""Word-by-word review of the workshop texts (Mor, 31 December 2026).

Every workshop text was read word by word against its sentence.  What was wrong is listed in
review_ops.py, one line per correction: a case or gender that does not fit the sentence (an object
labelled nominative, an adjective with the gender of another text), a meaning carried over from a
different text ("Dhammas" for mental objects, "to dukkha" for a painful vedanā), or the wrong
dictionary word altogether (sati "awareness" for sati "when there is").  Only actual mistakes are
listed; glosses that are merely literal were left alone.

corrections.apply() calls apply(d) after sense_fixes, so a rebuild of the library keeps the fixes.
Every step is safe to run twice.

The lines in review_ops.py:
  E(text, key, …)                      change one word analysis
  SP(text, form, newkey, after=…, …)   the occurrences of a written form in that context get the
                                       changes (an analysis of their own when other occurrences remain)
  GSP(form, newkey, …)                 the same, in every workshop text
  P(text, key, part, …)                one part of a joined word
  SPEAKER()                            "(Sāriputta:)" and the like: a name added to the text, not a nominative
Fields: case= (keeps the word class and, when none is named, the gender), label=, ctx=, note=,
sense= (the Digital Pāḷi Dictionary entry that fits: its number, see review_senses.json), and any
other field of a word analysis; None removes a field.
Context: before= / after= are the neighbouring words (punctuation left out), e.g. after=" kissa hetu";
the last word of after= may be the beginning of a word; notbefore= a word that must not come before."""
import copy, json, os

HERE = os.path.dirname(os.path.abspath(__file__))
SENSES = json.load(open(os.path.join(HERE, "review_senses.json"), encoding="utf-8"))
GENDERS = ("masculine", "feminine", "neuter")
SPEAKER_LABEL = "name of the speaker (added to the text; the stem form, not a case)"

BY_TEXT, EVERY = {}, []
REPORT = []            # filled while applying: what could not be applied (for the person running it)


def E(text, key, **kw):
    BY_TEXT.setdefault(text, []).append(("E", key, kw))


def SP(text, form, newkey, **kw):
    BY_TEXT.setdefault(text, []).append(("SP", form, newkey, kw))


def P(text, key, part, **kw):
    BY_TEXT.setdefault(text, []).append(("P", key, part, kw))


def GSP(form, newkey, **kw):
    EVERY.append(("SP", form, newkey, kw))


def SPEAKER():
    EVERY.append(("SPEAKER",))


exec(compile(open(os.path.join(HERE, "review_ops.py"), encoding="utf-8").read(), "review_ops.py", "exec"))


# ---------------------------------------------------------------- applying

def _label_case(w, part):
    head, _, old = w.get("label", "").partition(" · ")
    if head.startswith(GENDERS):                    # "neuter noun": the gender stands there already
        part = part.split(" ", 1)[1] if part.startswith(GENDERS) else part
    elif not any(g in part for g in GENDERS):
        g = next((g for g in GENDERS if old.startswith(g)), None)
        if g:
            part = g + " " + part
    w["label"] = head + " · " + part


def _sense(w, sid):
    s = SENSES[str(sid)]
    if s["lemma"] != w.get("lemma"):                # another dictionary word
        w["lemma"] = w["q"] = s["lemma"]
        w["heads"] = [{"lemma": s["lemma"], "meaning": s["dpd"]}]
        for k in ("para", "decl", "construction", "root"):
            w.pop(k, None)
        for k in ("para", "decl", "construction"):
            if s.get(k):
                w[k] = s[k]
        w["parse"] = bool(s.get("decl") or s.get("para"))
    else:
        for h in w.get("heads", []):
            if h.get("lemma") == s["lemma"]:
                h["meaning"] = s["dpd"]
    if s.get("id"):
        w["dpdId"] = s["id"]
    w["dpd"] = s["dpd"]
    w["pos"] = s["pos"]
    if s["pos"] in ("ind", "sandhi"):               # no table of forms for an indeclinable
        w.pop("para", None)
        w.pop("decl", None)
    w.pop("more", None)
    if s.get("lit"):
        w["lit"] = s["lit"]
    else:
        w.pop("lit", None)


def _set(w, kw):
    kw = dict(kw)
    for k in ("after", "before", "notbefore"):
        kw.pop(k, None)
    if "sense" in kw:
        _sense(w, kw.pop("sense"))
    if "case" in kw:
        _label_case(w, kw.pop("case"))
    for k, v in kw.items():
        if v is None:
            w.pop(k, None)
        else:
            w[k] = v


def _words(p):
    return [(ti, t[0].lower(), t[1]) for ti, t in enumerate(p["t"]) if len(t) > 1]


def _seq(x):
    return [x] if isinstance(x, str) else list(x or [])


def _match(ws, n, kw):
    prev = [w[1] for w in ws[max(0, n - 8):n]]
    nxt = [w[1] for w in ws[n + 1:n + 9]]
    if kw.get("notbefore") and prev and prev[-1] == kw["notbefore"].strip():
        return False
    ok = True
    if kw.get("before"):
        ok = any(prev[len(prev) - len(b.split()):] == b.split() for b in _seq(kw["before"]))
    if ok and kw.get("after"):
        def hit(a):
            a = a.split()
            return len(nxt) >= len(a) and nxt[:len(a) - 1] == a[:-1] and nxt[len(a) - 1].startswith(a[-1])
        ok = any(hit(a) for a in _seq(kw["after"]))
    return ok


def _split(d, form, newkey, kw):
    hits, others = [], {}
    for p in d["paras"]:
        ws = _words(p)
        for n, (ti, low, key) in enumerate(ws):
            if low != form.lower():
                continue
            if _match(ws, n, kw):
                hits.append((p, ti, key))
            else:
                others[key] = others.get(key, 0) + 1
    for src in sorted({k for _, _, k in hits}):
        if src not in d["words"]:
            continue
        if src == newkey or not others.get(src):    # all its occurrences: change the analysis itself
            _set(d["words"][src], kw)
            continue
        if newkey not in d["words"]:
            d["words"][newkey] = copy.deepcopy(d["words"][src])
        _set(d["words"][newkey], kw)
        for p, ti, key in hits:
            if key == src:
                p["t"][ti][1] = newkey
    return bool(hits)


def _speakers(d):
    """(Sāriputta:) — a speaker's name the booklet adds before a quotation."""
    for p in d["paras"]:
        T = p["t"]
        for ti, t in enumerate(T):
            if len(t) > 1 and ti and len(T[ti - 1]) == 1 and T[ti - 1][0].rstrip().endswith("(") \
                    and ti + 1 < len(T) and len(T[ti + 1]) == 1 and T[ti + 1][0].lstrip().startswith(":"):
                key = t[1]
                tagged = key if key.endswith("~speaker") else key + "~speaker"
                elsewhere = any(len(x) > 1 and x[1] == key and not (q is p and xi == ti)
                                and not (xi and len(q["t"][xi - 1]) == 1 and q["t"][xi - 1][0].rstrip().endswith("("))
                                for q in d["paras"] for xi, x in enumerate(q["t"]))
                if elsewhere and key != tagged:
                    if tagged not in d["words"]:
                        d["words"][tagged] = copy.deepcopy(d["words"][key])
                    t[1] = key = tagged
                w = d["words"][key]
                head = w.get("label", "").partition(" · ")[0] or "masculine noun"
                w["label"] = head + " · " + SPEAKER_LABEL
                w.pop("role", None)


def _run(d, op):
    kind = op[0]
    if kind == "E":
        _, key, kw = op
        if key not in d["words"]:
            REPORT.append(f"{d['id']}: no word {key!r}")
            return
        _set(d["words"][key], kw)
    elif kind == "SP":
        _, form, newkey, kw = op
        return _split(d, form, newkey, kw)
    elif kind == "P":
        _, key, part, kw = op
        w = d["words"].get(key)
        e = next((x for x in (w or {}).get("parts", []) if x.get("form") == part), None)
        if e is None:
            REPORT.append(f"{d['id']}: no part {part!r} in {key!r}")
            return
        for k, v in kw.items():
            if v is None:
                e.pop(k, None)
            else:
                e[k] = v
    elif kind == "SPEAKER":
        _speakers(d)


def apply(d):
    for op in BY_TEXT.get(d["id"], []):
        if _run(d, op) is False:
            REPORT.append(f"{d['id']}: nothing matched {op[1]!r} {op[3]}")
    if d["id"].startswith("ws"):
        for op in EVERY:
            _run(d, op)
    return d
