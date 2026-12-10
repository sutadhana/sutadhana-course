"""The dictionary sense shown in the word panel must be the one the text means (Mor, December 2026).

Many Pāḷi words have several entries in the Digital Pāḷi Dictionary (adhiṭṭhāti 1 "takes a stand",
2 "concentrates", 3 "manages; supervises" …).  A full check of every word in the library found the
entries listed in sense_fixes.json, where the panel showed a sense that has nothing to do with the
text; each one is moved to the DPD entry that fits.  Where one text uses the same form in two senses
(the shopkeeper "kammantaṃ adhiṭṭhāti" = manages his work, the monk "samādhi-nimittaṃ adhiṭṭhāti" =
attends to the object of concentration), those occurrences get a word entry of their own, with a key
such as "adhiṭṭhāti~2"; the reader shows the form, the key only picks the analysis.

corrections.apply() calls apply(d) last, so a rebuild of the library keeps these fixes.
Every step is safe to run twice."""
import copy, json, os, re

HERE = os.path.dirname(os.path.abspath(__file__))
OPS = json.load(open(os.path.join(HERE, "sense_fixes.json"), encoding="utf-8"))
BY_TEXT = {}
for _o in OPS["ops"]:
    BY_TEXT.setdefault(_o["text"], []).append(_o)


def _set(w, e, fields):
    """Put the new DPD sense on a word (or one of its parts) and keep its review card in step."""
    for k, v in fields.items():
        if v is None:
            e.pop(k, None)
        else:
            e[k] = v
    lemma = e.get("lemma")
    for h in w.get("heads", []):
        if lemma and h.get("lemma") == lemma and fields.get("dpd"):
            h["meaning"] = fields["dpd"]


def _occurrences(d, key):
    for pi, p in enumerate(d["paras"]):
        for ti, tok in enumerate(p["t"]):
            if len(tok) > 1 and tok[1] == key:
                yield pi, ti, p


def _context(p, ti, before=4, after=4):
    toks = p["t"]
    return ("".join(t[0] for t in toks[max(0, ti - before):ti]).lower(),
            "".join(t[0] for t in toks[ti + 1:ti + 1 + after]).lower())


def split_sense(d, key, new_key, pred, fields, ctx=None):
    """Give the occurrences of `key` for which pred(before, after) holds a word entry of their own."""
    if key not in d["words"]:
        return
    hits = [(pi, ti) for pi, ti, p in _occurrences(d, key) if pred(*_context(p, ti))]
    if not hits:
        return
    if new_key not in d["words"]:
        w = copy.deepcopy(d["words"][key])
        _set(w, w, fields)
        if ctx:
            w["ctx"] = ctx
        d["words"][new_key] = w
    for pi, ti in hits:
        d["paras"][pi]["t"][ti][1] = new_key


def apply(d):
    for o in BY_TEXT.get(d["id"], []):
        w = d["words"].get(o["key"])
        if not w:
            continue
        e = w
        if o.get("part"):
            e = next((p for p in w.get("parts", []) if p["form"] == o["part"] or p.get("lemma") == o["part"]), None)
            if e is None:
                continue
        _set(w, e, o["set"])
        if o.get("ctx"):
            w["ctx"] = o["ctx"]
    special(d)
    return d


def special(d):
    tid = d["id"]
    def F(name):     # a named DPD sense; the workshop texts keep only the meaning (no dictionary id)
        f = dict(OPS["fields"][name])
        if not tid.startswith("ncrp"):
            f.pop("dpdId", None); f.pop("more", None)
        return f
    YES = F("evaṃ 2")
    # AN 3.19: the shopkeeper manages his work (sense 3); the monk attends to his object of concentration (sense 2)
    if tid == "ncrp-2-1-2":
        split_sense(d, "adhiṭṭhāti", "adhiṭṭhāti~2", lambda b, a: "nimittaṃ" in b,
                    F("adhiṭṭhāti 2"), ctx="applies himself to; attends to (the object of concentration)")
    # AN 3.65: "samaṇo no garū" (our), "… no vā?" (or not), "evaṃ no ettha hoti" (for us)
    if tid == "ncrp-7-1-1":
        split_sense(d, "no", "no~not", lambda b, a: a.lstrip().startswith("vā"),
                    F("no 1.1"), ctx="not (no vā: or not)")
        split_sense(d, "no", "no~us", lambda b, a: b.rstrip().endswith("evaṃ"),
                    F("no 2.3"), ctx="for us; to us")
        if "no" in d["words"]:
            d["words"]["no"]["ctx"] = "our"
    # SN 35.247: "pāpakā akusalā dhammā" are mental states; "(a)manāpiyā dhammā" are mind-objects
    if tid == "ws6-sn35-247":
        split_sense(d, "dhammā", "dhammā~2", lambda b, a: "manāpiyā" in b,
                    F("dhamma 1.04"))
    # "evaṃ, bhante" (and "evaṃ, bho") is the answer "yes", not "thus"
    if "evaṃ" in d["words"]:
        w = d["words"]["evaṃ"]
        occ = [(pi, ti, _context(p, ti)) for pi, ti, p in _occurrences(d, "evaṃ")]
        ans = lambda b, a: bool(re.match(r",\s*(bhante|bho)\b", a)) and (b.rstrip(" ").endswith("“") or b.endswith("\n") or b == "")
        flags = [ans(*c) for _, _, c in occ]
        is_yes = w.get("dpd") == YES["dpd"]
        if flags and all(flags) and not is_yes:
            _set(w, w, YES)
            w["ctx"] = "yes"
        elif any(flags) and not all(flags):
            if is_yes:      # the answers stay; the others become "thus"
                fields = F("evaṃ 1")
                split_sense(d, "evaṃ", "evaṃ~thus", lambda b, a: not ans(b, a), fields, ctx="thus; so")
            else:
                split_sense(d, "evaṃ", "evaṃ~yes", ans, YES, ctx="yes")
                if "answer" in w.get("ctx", ""):
                    w["ctx"] = "thus; so"
        elif not any(flags) and "answer" in w.get("ctx", ""):
            w["ctx"] = "thus; so"
