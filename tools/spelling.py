"""One spelling for each word, in every text (Mor, 2 January 2027).  Each was checked against the canon
(Mahāsaṅgīti edition, the text of the Sixth Council).

  vīriya, never viriya                     saṅkhitta / saṅkhittena, never saṃkhitt…
  kāya-ssati in SN 35.247 (MN 38 keeps kāya-sati: that is the canon's reading there)
  yo evaṃ saddhammassa (AN 1.116), not yaṃ
  a comma after every yadidaṃ and yathayidaṃ
Left as they are: saṃkiyanti (AN 8.39) and saṃkīyanti (AN 4.28): the canon has both.

corrections.apply() calls apply(d) first, so everything after it sees these spellings.  A new text gets
them by itself.  Safe to run twice.  check_texts.py reports anything that slips through."""
import json, re
from corrections_lib import para_text, edit_word

# dictionary entry of each respelled word: lemma -> fields
DPD = {
    "vīriya": dict(dpd="effort; energy; might; power; strength; vitality", dpdId="69911"),
    "vīriyārambha": dict(dpd="arousing energy; making an effort", dpdId="69928"),
    "vīriyasamatā": dict(dpd="balance of energy; evenness of effort", dpdId="80215"),
    "āraddhavīriya": dict(dpd="energetic (in); with energy aroused (to); applying energy (to); making an effort (to)", dpdId="12380"),
    "accāraddhavīriya": dict(dpd="overly aroused energy; effort too forcefully applied", dpdId="977"),
    "atisithilavīriya": dict(dpd="slack energy; lacklustre effort; half-hearted exertion", dpdId="2340"),
    "saṅkhitta": dict(dpd="concise; brief; short; abbreviated; contracted", dpdId="56829"),
    "saṅkhittena": dict(dpd="in brief; concisely; briefly", dpdId="56832"),
}
SPELL = [(re.compile("viriy"), "vīriy"), (re.compile("Viriy"), "Vīriy"), (re.compile("sa[ṃṁ]khitt"), "saṅkhitt"),
         (re.compile("Sa[ṃṁ]khitt"), "Saṅkhitt")]
BY_TEXT = {"ws6-sn35-247": [(re.compile("kāya-sati"), "kāya-ssati"), (re.compile("kāyasati"), "kāyassati")]}


def respell(s, rules):
    for a, b in rules:
        s = a.sub(b, s)
    return s


def _entry(w):
    """The dictionary meaning that belongs to the new spelling."""
    lem = w.get("lemma")
    if lem in DPD:
        w.update(DPD[lem])
        w["q"] = lem
        w.pop("more", None)
    for h in w.get("heads", []):
        if h["lemma"] in DPD:
            h["meaning"] = DPD[h["lemma"]]["dpd"]
    if lem in DPD and w.get("heads") and not any(h["lemma"] == lem for h in w["heads"]):
        w["heads"].insert(0, {"lemma": lem, "meaning": DPD[lem]["dpd"]})
    for p in w.get("parts", []):
        if p.get("lemma") in DPD:
            p.update(DPD[p["lemma"]])


def words(d):
    rules = SPELL + BY_TEXT.get(d["id"], [])
    for k in list(d["words"]):
        raw = json.dumps([k, d["words"][k]], ensure_ascii=False)
        new = respell(raw, rules)
        if new == raw:
            continue
        del d["words"][k]
        nk, w = json.loads(new)
        _entry(w)
        if w["form"] == "saṅkhittena":              # the adverb "in brief", one analysis everywhere
            w.update(lemma="saṅkhittena", q="saṅkhittena", label="indeclinable", pos="ind", parse=False,
                     construction="saṃ + √khip + ta + ena", heads=[{"lemma": "saṅkhittena", "meaning": DPD["saṅkhittena"]["dpd"]}],
                     **DPD["saṅkhittena"])
            for x in ("para", "decl", "lit"):
                w.pop(x, None)
        d["words"][nk] = w
    for p in d["paras"]:
        for t in p["t"]:
            for n in range(len(t)):
                t[n] = respell(t[n], rules)
    d["title"] = respell(d.get("title") or "", rules)


PAUSE = re.compile(r"^( [—–])?(?=\s|$)")


def commas(d):
    """A comma after yadidaṃ and yathayidaṃ (it takes the place of a dash)."""
    for p in d["paras"]:
        for a, b in zip(p["t"], p["t"][1:]):
            if len(a) > 1 and a[0].lower() in ("yadidaṃ", "yathayidaṃ") and len(b) == 1 and not b[0].startswith(","):
                b[0] = PAUSE.sub(",", b[0], count=1)


def apply(d):
    words(d)
    commas(d)
    if d["id"] == "ncrp-1-2-1":                     # AN 1.116: yo, as in the other passages and the canon
        toks = d["paras"][2]["t"]
        for i, t in enumerate(toks):
            if len(t) > 1 and t[1] == "yaṃ" and para_text({"t": toks[i:]}).startswith("yaṃ evaṃ saddhammassa"):
                t[0] = t[1] = "yo"
    return d


INNER_END = re.compile(r"’ti\b|’(?=\s|$)")


def quotes(d):
    """The end of a quotation in the course-book readings, written as in the workshop texts (Mor, 2 January
    2027): hotī”ti, not hotī’”ti.  Where a quotation inside the quotation ends at the same place, its own
    mark stays: ‘… eso me attā’”ti.  Runs near the end of corrections.apply()."""
    if not d["id"].startswith("ncrp-"):
        return
    W = d["words"]
    for p in d["paras"]:
        T = p["t"]
        for a in range(len(T) - 2):
            t = T[a]
            if not (len(t) > 1 and t[0].endswith("’") and T[a + 1][0] == "”" and T[a + 2][0] == "ti"):
                continue
            before = para_text({"t": T[:a]}) + t[0][:-1]
            i = before.rfind("‘")
            if i >= 0 and "”" not in before[i:] and not INNER_END.search(before[i + 1:]):
                continue                            # the ’ closes an inner quotation
            old, base = t[1], t[1].split("~")[0].rstrip("’")
            w = json.loads(json.dumps(W[old]))
            w["form"] = w["form"].rstrip("’")
            n = w.get("note") or ""
            n = n.replace("The final vowel is lengthened and the apostrophe joins it to ti (iti), which closes the quotation.",
                          "The final vowel is long before ti (iti), which closes the quotation.")
            n = n.replace("The ṃ becomes n and the apostrophe joins it to ti (iti), which closes the quotation.",
                          "The ṃ becomes n before ti (iti), which closes the quotation.")
            n = n.replace("The apostrophe joins it to ti (iti), which closes the quotation.", "It stands before ti (iti), which closes the quotation.")
            if n:
                w["note"] = n
            key = base
            if key in W and W[key] != w:
                key = base + "~ti"
            W[key] = w
            t[0], t[1] = t[0][:-1], key
    used = {t[1] for p in d["paras"] for t in p["t"] if len(t) > 1}
    for k in [k for k in W if k.endswith("’") and k not in used]:
        del W[k]
