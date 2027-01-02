#!/usr/bin/env python3
"""Looks for the kinds of mistakes found in the full review of January 2027, in every text, the grammar
guide, the lessons and the read-along.  Mor asked that it runs after every change to the platform.

    python3 tools/check_texts.py            the checks (a few seconds; stamp.py runs them by itself)
    python3 tools/check_texts.py --canon    also compares every text, letter by letter, with the canon
                                            (run it for every new or changed text; the canon is the
                                            Mahāsaṅgīti edition, the text of the Sixth Council)
    python3 tools/check_texts.py --accept   after looking at each finding and deciding that it is right:
                                            files it in check_known.json, so only new ones are reported

A finding is a question, not a verdict: read the sentence first.  If it is a mistake, correct it (and look
for the same one in the other texts); if it is right, accept it.  Never accept a finding unread."""
import collections, glob, html, json, os, pathlib, pickle, re, subprocess, sys, unicodedata

ROOT = pathlib.Path(__file__).resolve().parent.parent
KNOWN = ROOT / "tools/check_known.json"
DATA = ROOT / "data"
load = lambda p: json.loads((DATA / p).read_text(encoding="utf-8"))
INDEX = load("library/index.json")
T = {e["id"]: load(f"library/{e['id']}.json") for e in INDEX}
found = collections.OrderedDict()


def hit(kind, where, what):
    found.setdefault(kind, []).append(f"{where}: {what}")


def text(p):
    return "".join(t[0] for t in p["t"])


def passages():
    for i, d in T.items():
        for n, p in enumerate(d["paras"], 1):
            yield i, n, d, p, text(p)


CASES = ["nominative", "accusative", "instrumental", "dative", "ablative", "genitive", "locative", "vocative"]
cases = lambda lab: [c for c in CASES if c in lab]


# ------------------------------------------------ spelling and punctuation of the Pāḷi
SPELL = [
    (r"\S*viriy\S*", "vīriya is written with a long ī"),
    (r"\S*sa[ṃṁ]khitt\S*", "saṅkhitta is written with ṅ"),
    (r"\S*sa[ṃṁ]gh\S*", "saṅgha is written with ṅ"),
    (r"(yadidaṃ|yathayidaṃ)(?!,)\S*", "a comma comes after yadidaṃ and yathayidaṃ"),
    (r"\S*ṃ pi\b|\S*[^’\s]mpi\b", "ṃ + pi is written m’pi"),
    (r"\S*[âîûÂÎÛṁ]\S*", "no circumflex vowels, ṃ with the dot below"),
    (r"['\"`´]", "straight quotation mark"),
    (r"  +| [,.;:?!]|[‘“] |,,|;;", "spacing or doubled punctuation"),
    (r"[,;:?!](?=[a-zāīūṅñṭḍṇḷṃ])", "no space after the punctuation"),
    (r"\S*[aiu][’”]+ti\b", "the vowel before ’ti is long"),
    (r"\S*ṃ[’”]+ti\b", "ṃ before ’ti becomes n"),
    (r"\byaṃ evaṃ saddhammassa", "the canon has yo evaṃ saddhammassa"),
]


def spelling():
    for i, n, d, p, s in passages():
        for pat, why in SPELL:
            for m in re.finditer(pat, s):
                hit("spelling", f"{i} [{n}]", f"{s[max(0, m.start() - 12):m.end() + 12]!r} ({why})")
        if i.startswith("ncrp-"):
            for m in re.finditer(r"’”ti\b", s):
                a = s.rfind("‘", 0, m.start())
                if a < 0 or "”" in s[a:m.start()]:
                    hit("spelling", f"{i} [{n}]", f"{s[max(0, m.start() - 20):m.end()]!r} (a quotation ends with ”ti, without ’)")
        if not re.search(r"[.?!…”’:;,—)\]]$", s):
            hit("spelling", f"{i} [{n}]", f"no punctuation at the end: {s[-25:]!r}")
    for i, d in T.items():
        for k, w in d["words"].items():
            for f in ("form", "lemma", "q"):
                if re.search(r"viriy|sa[ṃṁ]khitt", str(w.get(f))):
                    hit("spelling", i, f"{k}: {f} = {w[f]}")
    # one word written in two ways (length of vowels, ṃ/ṅ, doubled letters, hyphens and apostrophes left out)
    flat = lambda s: re.sub(r"(.)\1", r"\1", s.translate(str.maketrans("āīūṅñṇṃṁ", "aiunnnnn")).replace("h", ""))
    ways = collections.defaultdict(lambda: collections.defaultdict(set))
    for i, d in T.items():
        for k, w in d["words"].items():
            bare = re.sub(r"[-’]", "", k.split("~")[0])
            if len(bare) > 5:
                ways[flat(bare)][bare].add(i)
    for v in ways.values():
        if len(v) > 1:
            hit("two spellings", "all texts", "; ".join(f"{a} ({', '.join(sorted(b)[:3])})" for a, b in sorted(v.items())))
    parts = collections.defaultdict(lambda: collections.defaultdict(set))
    for i, d in T.items():
        for k in d["words"]:
            k = k.split("~")[0]
            parts[re.sub(r"[-’]", "", k)][k].add(i)
    for v in parts.values():
        if len(v) > 1:
            hit("two ways of dividing", "all texts", "; ".join(f"{a} ({', '.join(sorted(b)[:3])})" for a, b in sorted(v.items())))


# ------------------------------------------------ the word analyses
def analyses():
    same = collections.defaultdict(lambda: collections.defaultdict(list))
    for i, d in T.items():
        W = d["words"]
        used = {t[1] for p in d["paras"] for t in p["t"] if len(t) > 1}
        for k in used - set(W):
            hit("no analysis", i, k)
        vac = any("vāc" in text(p) for p in d["paras"])
        for k, w in W.items():
            if k not in used:
                continue
            lab, ctx = w.get("label", ""), (w.get("ctx") or "").strip()
            c, lc = cases(lab), ctx.lower()
            for part in [lab] + [x.get("label", "") for x in w.get("parts", [])]:
                if re.search(r" or |/|\balso\b", part):
                    hit("two possibilities in one label", i, f"{k} [{part}]: the sentence decides; split the analysis (SP in review_ops.py)")
            if not ctx and "joined" not in lab:
                hit("no meaning", i, k)
            if len(c) == 1:
                for case, pat, why in (
                        ("instrumental", r"from\b", "“from” is ablative"), ("ablative", r"(by|with|through)\b", "“by, with” is instrumental"),
                        ("dative", r"of\b", "“of” is genitive"), ("genitive", r"(to|for)\b(?! (be|the sake))", "“to, for” is dative"),
                        ("genitive", r"(in|at|on)\b", "“in” is locative"), ("locative", r"(from|by|of)\b", "not a locative meaning"),
                        ("nominative", r".*\((as |the )?object", "an object is accusative"),
                        ("accusative", r".*\((as |the )?subject", "a subject is nominative")):
                    if c[0] == case and re.match(pat, lc):
                        hit("case and meaning", i, f"{k} [{lab}] “{ctx}” ({why})")
            if "that speech" in ctx and not vac:
                hit("meaning from another text", i, f"{k} “{ctx}”")
        for n, p in enumerate(d["paras"], 1):
            toks = p["t"]
            ws = [(j, t) for j, t in enumerate(toks) if len(t) > 1]
            for a, (j, t) in enumerate(ws):
                f, lab = t[0].lower(), W.get(t[1], {}).get("label", "")
                nxt = ws[a + 1][1][0].lower() if a + 1 < len(ws) else ""
                prv = ws[a - 1][1][0].lower() if a else ""
                rest = " ".join(x[0] for _, x in ws[a:a + 5]).lower()
                if f == "bhikkhū" and nxt.startswith("āmante") and "accusative" not in lab:
                    hit("idiom", f"{i} [{n}]", f"bhikkhū āmantesi: bhikkhū [{lab}] is the object")
                if rest.startswith("taṃ kissa hetu") and "nominative" not in lab:
                    hit("idiom", f"{i} [{n}]", f"taṃ kissa hetu: taṃ [{lab}]")
                if rest.startswith("bhāvanāya pāripūriy") and "instrumental" not in lab:
                    hit("idiom", f"{i} [{n}]", f"bhāvanāya pāripūriyā: [{lab}] (Mor: always instrumental)")
                if f in ("kiñ", "katamañ", "katamā", "katamo", "katamaṃ") and "accusative" in lab and "?" in text({"t": toks[j:j + 14]}) \
                        and not re.search(r"maññ|karo|vad|passa|jān", rest):
                    hit("idiom", f"{i} [{n}]", f"“what is …?” is nominative: {rest!r} [{lab}]")
                # the same three words in two places, with two labels
                if prv and nxt:
                    same[(prv, f, nxt)][lab].append(f"{i} [{n}]")
            # a noun and the word that describes it: one case, one gender, one number
            for (j, t), (j2, t2) in zip(ws, ws[1:]):
                if "".join(x[0] for x in toks[j + 1:j2]).strip():
                    continue
                l1, l2 = (W.get(x[1], {}).get("label", "") for x in (t, t2))
                if "noun" not in l1 + l2 or " noun" in l1 and " noun" in l2 or "person" in l1 + l2:
                    continue
                f1, f2 = ([[g for g in G if re.search(rf"\b{g}", l)] for G in (CASES, ("masculine", "feminine", "neuter"), ("singular", "plural"))] for l in (l1, l2))
                off = [a + b for a, b in zip(f1, f2) if a and b and not set(a) & set(b)]
                if f1[0] and f2[0] and len(off) == 1 and not (off[0][0] in CASES and t[0][-2:] != t2[0][-2:]):
                    hit("a noun and the word beside it do not agree", f"{i} [{n}]", f"{t[0]} [{l1}] {t2[0]} [{l2}]")
            # words in a row (a, b, c) stand in one case
            run = []
            for j, t in enumerate(toks + [["."]]):
                if len(t) > 1:
                    run.append(t[1])
                elif not re.fullmatch(r",\s", t[0]):
                    cs = [cases(W.get(k, {}).get("label", "")) for k in run]
                    if len(run) > 2 and all(len(x) == 1 for x in cs) and len({x[0] for x in cs}) > 1 and ["vocative"] not in cs:
                        hit("words in a row, different cases", f"{i} [{n}]", ", ".join(f"{k} {x[0]}" for k, x in zip(run, cs)))
                    run = []
    for key, labs in same.items():
        if len(labs) > 1:
            hit("same phrase, two labels", " ".join(key), " | ".join(f"{l} ({', '.join(v[:3])})" for l, v in sorted(labs.items())))


# ------------------------------------------------ the label against the dictionary's own tables
CASE = dict(nominative="nom", accusative="acc", instrumental="instr", dative="dat", ablative="abl", genitive="gen", locative="loc", vocative="voc")
GEN = dict(masculine="masc", feminine="fem", neuter="nt")
NUM = dict(singular="sg", plural="pl")
TENSE = dict(present="pr", optative="opt", imperative="imp", future="fut", aorist="aor", conditional="cond", perfect="perf", imperfect="imperf")
_cells = {}


def table(path):
    if path not in _cells:
        out = collections.defaultdict(set)
        if path.exists():
            s = path.read_text(encoding="utf-8")
            if path.suffix == ".json":
                s = json.loads(s)["h"]
            for title, cell in re.findall(r"<td title=['\"]([^'\"]*)['\"]>(.*?)</td>", s, re.S):
                for form in re.split(r"<br\s*/?>", cell):
                    form = re.sub(r"<[^>]+>", "", form).strip()
                    if form:
                        out[form].add(title.replace("reflx ", ""))
            out[""] = set(re.findall(r'data-t="([0-9a-f]+)"', s))
        _cells[path] = out
    return _cells[path]


def wanted(label):
    lab = re.sub(r"\s*\([^)]*\)", "", label)
    if " · " not in lab:
        return None
    head, rest = lab.split(" · ", 1)
    toks = re.findall(r"\w+", rest)
    num = [NUM[x] for x in toks if x in NUM]
    if head.startswith("verb"):
        return {f"{TENSE[a]} {b} {c}" for a in toks if a in TENSE for b in toks if b in ("1st", "2nd", "3rd") for c in num}
    g = [GEN[x] for x in toks if x in GEN]
    g = next(([v] for k, v in GEN.items() if head.startswith(k)), g)
    return {f"{gg} {CASE[a]} {b}".strip() for gg in g or [""] for a in toks if a in CASE for b in num}


def tables():
    dpd = load("dpd/index.json")
    for i, d in T.items():
        used = {t[1] for p in d["paras"] for t in p["t"] if len(t) > 1}
        for k, w in d["words"].items():
            lab = w.get("label", "")
            if k not in used or "joined" in lab:
                continue
            q = w.get("q") or w.get("lemma")
            if q and "+" not in q and q not in dpd and w.get("lemma") not in dpd:
                hit("no dictionary entry", i, f"{k} ({q})")
                continue
            want = wanted(lab)
            if not want:
                continue
            f = re.sub(r"[-“‘”?(),]", "", k.split("~")[0].lower())
            forms = {f, f.replace("’", "")} | ({f[:-1] + "ṃ"} if f[-1] in "ñnmṅ" else set())
            tags = set()
            for hid in {str(x) for x in dpd.get(q, []) + dpd.get(w.get("lemma"), [])} | ({str(w["dpdId"])} if w.get("dpdId") else set()):
                h = table(DATA / f"dpd/h/{hid}.json")
                for tb in [h] + [table(DATA / f"dpd/t/{x}.html") for x in h[""]]:
                    for form in forms:
                        tags |= tb.get(form, set()) if form else set()
            if tags - {""} and not any(x in tags or any(t == x.split(" ", 1)[-1] or t.endswith(" " + x) for t in tags) for x in want):
                hit("label not in the dictionary’s table", i, f"{k} [{lab}] — the table has: {', '.join(sorted(tags - {''})[:6])}")


# ------------------------------------------------ everything else
def english():
    bad = [(r"\b\w*(colour|honour|favour|behaviour)\w*|\b[Pp]ractis\w+|\bmetres?\b|\brecognis\w+|\bfulfilment\b", "American spelling"),
           (r"\bsensations?\b", "vedanā is “feeling”"), (r"\b(the|a|of|to|is|and|in) \1\b", "doubled word"), (r"  +| [,.;:?!](?!\.)", "spacing")]
    for i, n, d, p, s in passages():
        for pat, why in bad:
            for m in re.finditer(pat, p.get("en") or ""):
                hit("English", f"{i} [{n}]", f"{p['en'][max(0, m.start() - 15):m.end() + 15]!r} ({why})")
        if not (p.get("en") or "").strip():
            hit("English", f"{i} [{n}]", "no translation")


def guide():
    pats = [(r"\(p\.\s?\d+\)", "page number of the booklet"), (r"this workshop", "booklet only"), (r"\bsensations?\b", "vedanā is “feeling”"),
            (r"viriy|sa[ṃṁ]khitt", "spelling"), (r"\|(\s|&nbsp;)*</p>", "stray line"), (r"[a-zāīū]mpi\b", "ṃ + pi is written m’pi"),
            (r"(yadidaṃ|yathayidaṃ)(?!,|<|”|’)", "a comma comes after it")]
    for name in ("index", "book"):
        s = json.dumps(load(f"grammar/{name}.json"), ensure_ascii=False)
        for pat, why in pats:
            for m in re.finditer(pat, s):
                hit("grammar guide", name, f"{s[max(0, m.start() - 25):m.end() + 15]!r} ({why})")


def readalong():
    for f in sorted((DATA / "sync").glob("*.json")):
        d, last = T.get(f.stem), -1
        if not d:
            continue
        for a, (p, b, e, s, x) in enumerate(json.loads(f.read_text())["segs"]):
            where = f"{f.stem} [{p + 1}]"
            if p >= len(d["paras"]) or e >= len(d["paras"][p]["t"]):
                hit("read-along", where, f"line {a} points past the end of the text")
                continue
            line = text({"t": d["paras"][p]["t"][b:e + 1]})
            letters = len(re.findall(r"\w", line))
            if x - s < 0.25 or letters / max(x - s, .01) > 32:
                hit("read-along", where, f"line {a} is too short ({x - s:.1f} s): {line[:40]!r}")
            if letters / max(x - s, .01) < 2.5 and x - s > 4:
                hit("read-along", where, f"line {a} is too long ({x - s:.1f} s): {line[:40]!r}")
            if s < last - 0.05:
                hit("read-along", where, f"line {a} starts before the one before it ends")
            last = x


def lessons():
    import build_concordance
    if build_concordance.make() != load("library/concordance.json"):
        hit("“also found in”", "concordance.json", "out of date: run python3 tools/build_concordance.py")
    freq = load("library/freq.json")
    for i, d in T.items():
        for w in d["words"].values():
            for h in w.get("heads", []):
                if h["lemma"] not in freq:
                    hit("no usefulness score", i, h["lemma"])
    for f in sorted((DATA / "groups").glob("*.json")):
        if f.stem == "index":
            continue
        g = json.loads(f.read_text())
        for l in g.get("lessons", []) + ([g["next"]] if isinstance(g.get("next"), dict) else []):
            for it in l.get("items", []):
                if it.get("text"):
                    if it["text"] not in T:
                        hit("lessons", f.stem, f"lesson {l.get('n')}: no text {it['text']}")
                    elif (it.get("to") or 1) > len(T[it["text"]]["paras"]) or (it.get("from") or 1) > (it.get("to") or 999):
                        hit("lessons", f.stem, f"lesson {l.get('n')}: passages {it.get('from')}–{it.get('to')} of {it['text']}")
            if l.get("published") and not l.get("recording"):
                hit("lessons", f.stem, f"lesson {l.get('n')} has no recording")


# ------------------------------------------------ the canon
CANON = pathlib.Path(os.environ.get("CANON", pathlib.Path.home() / "bilara-data"))
LET = set("aāiīuūeokgṅcjñṭḍṇtdnpbmyrlvsḷhṃ")


def norm(s):
    return "".join(c for c in unicodedata.normalize("NFC", s).lower().replace("ṁ", "ṃ") if c in LET)


def canon():
    try:
        from rapidfuzz.distance import Levenshtein as L
    except ImportError:
        subprocess.check_call([sys.executable, "-m", "pip", "install", "-q", "rapidfuzz", "--break-system-packages"])
        from rapidfuzz.distance import Levenshtein as L
    if not (CANON / "root/pli/ms").exists():
        subprocess.check_call(["git", "clone", "-q", "--depth", "1", "--filter=blob:none", "--sparse", "-b", "published",
                               "https://github.com/suttacentral/bilara-data", str(CANON)])
        subprocess.check_call(["git", "-C", str(CANON), "sparse-checkout", "set", "root/pli/ms/sutta"])
    parts, starts, names, pos = [], [], [], 0
    for f in sorted((CANON / "root/pli/ms/sutta").rglob("*.json")):
        rel = f.relative_to(CANON / "root/pli/ms/sutta").as_posix()
        if rel.startswith("kn/") and not re.match(r"kn/(dhp|kp|snp|ud|iti|thig|thag|mil)/", rel):
            continue
        for k, v in json.loads(f.read_text(encoding="utf-8")).items():
            n = norm(v)
            if n:
                parts.append(n); starts.append(pos); names.append(k); pos += len(n)
    corpus = "".join(parts)
    import bisect
    at = lambda p: names[bisect.bisect_right(starts, p) - 1]
    for i, n, d, p, s in passages():
        for piece in re.split(r"…|\[…\]|\(\d+x\)", s):
            c = norm(piece)
            if len(c) < 12 or c in corpus:
                continue
            best = None
            for q in (0, .25, .5, .75):
                off = int((len(c) - 24) * q) if len(c) > 24 else 0
                x, tries = -1, 0
                while tries < 40:
                    x = corpus.find(c[off:off + 24], x + 1)
                    if x < 0:
                        break
                    tries += 1
                    a = max(0, x - off)
                    v = L.distance(c, corpus[a:a + len(c)])
                    if best is None or v < best[0]:
                        best = (v, a)
            if not best:
                hit("canon", f"{i} [{n}]", f"not found in the canon: {piece.strip()[:60]!r}")
                continue
            a = best[1]
            t = min((corpus[a:a + len(c) + k] for k in range(-10, 11)), key=lambda t: L.distance(c, t))
            if L.distance(c, t) > max(12, .25 * len(c)):
                hit("canon", f"{i} [{n}]", f"differs a lot from {at(a)}: {piece.strip()[:60]!r}")
                continue
            for o in L.opcodes(c, t):
                x, y = c[o.src_start:o.src_end], t[o.dest_start:o.dest_end]
                if o.tag != "equal" and not (len(x) == len(y) == 1 and {x, y} <= set("ṃñnmṅ")):
                    hit("canon", f"{i} [{n}]", f"{at(a)}: here …{c[max(0, o.src_start - 10):o.src_start]}[{x}]{c[o.src_end:o.src_end + 10]}…, canon [{y}]")


def main(argv):
    sys.path.insert(0, str(ROOT / "tools"))
    for f in (spelling, analyses, tables, english, guide, readalong, lessons) + ((canon,) if "--canon" in argv else ()):
        f()
    known = json.loads(KNOWN.read_text(encoding="utf-8")) if KNOWN.exists() else {}
    if "--accept" in argv:
        for k, v in found.items():
            known[k] = sorted(set(v) | (set(known.get(k, [])) if k == "canon" else set()))
        for k in list(known):
            if k not in found and (k != "canon" or "--canon" in argv):
                del known[k]
        KNOWN.write_text(json.dumps(known, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        print("accepted:", {k: len(v) for k, v in known.items()})
        return 0
    new = {k: [x for x in dict.fromkeys(v) if x not in set(known.get(k, []))] for k, v in found.items()}
    total = sum(map(len, new.values()))
    for k, v in new.items():
        if v:
            print(f"\n## {k} ({len(v)})")
            for x in v:
                print("  ", x)
    print(f"\n{total} new finding{'s' * (total != 1)} to look at" if total else "texts checked: nothing new")
    return 1 if total else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
