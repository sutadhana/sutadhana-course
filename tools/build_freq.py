#!/usr/bin/env python3
"""How useful each word is to learn first: data/library/freq.json  {headword: score 0–1}.

    python3 tools/build_freq.py /path/to/dpd-db/db/backup_tsv

The score mixes two counts:
  * how often the word occurs in the Pāḷi texts (the Chaṭṭha Saṅgāyana count in the
    Digital Pāḷi Dictionary's frequency data, all forms of the word), and
  * how often it occurs in the texts of this course's library (the texts students will read).
The review uses it to show the most useful new words first, and to pick the key words
of the next lesson.  Run it again after texts are added to the library.
"""
import csv, json, math, pathlib, sys, collections

ROOT = pathlib.Path(__file__).resolve().parent.parent
LIB = ROOT / "data" / "library"
tsv_dir = pathlib.Path(sys.argv[1])
csv.field_size_limit(10 ** 9)

# headword -> dictionary ids, and occurrences in the course texts
ids = collections.defaultdict(set)
course = collections.Counter()
for f in sorted(LIB.glob("*.json")):
    if f.name in ("index.json", "concordance.json", "freq.json"): continue
    t = json.loads(f.read_text())
    words = t.get("words") or {}
    for w in words.values():
        if w.get("lemma") and w.get("dpdId"): ids[w["lemma"]].add(str(w["dpdId"]))
        for p in w.get("parts") or []:
            if p.get("lemma") and p.get("dpdId"): ids[p["lemma"]].add(str(p["dpdId"]))
    for p in t.get("paras", []):
        for tok in p["t"]:
            if len(tok) > 1 and tok[1] in words:
                for h in words[tok[1]].get("heads") or []:
                    course[h["lemma"]] += 1

wanted = set(i for s in ids.values() for i in s)
by_id, by_lemma = {}, collections.defaultdict(int)
for f in sorted(tsv_dir.glob("dpd_headwords_part_*.tsv")):
    for row in csv.DictReader(open(f, encoding="utf-8"), delimiter="\t"):
        fd = row.get("freq_data") or ""
        n = 0
        if fd.startswith("{"):
            try: n = sum(json.loads(fd).get("CstFreq") or [])
            except Exception: n = 0
        if row["id"] in wanted: by_id[row["id"]] = n
        base = row["lemma_1"].rsplit(" ", 1)[0] if row["lemma_1"][-1:].isdigit() else row["lemma_1"]
        by_lemma[base] = max(by_lemma[base], n)

lemmas = set(course) | set(ids)
canon = {l: (max(by_id.get(i, 0) for i in ids[l]) if ids.get(l) else by_lemma.get(l, 0)) for l in lemmas}
mc = math.log10(1 + max(canon.values() or [1])); mk = math.log10(1 + max(course.values() or [1]))
score = {l: round(0.55 * math.log10(1 + canon[l]) / mc + 0.45 * math.log10(1 + course[l]) / mk, 3) for l in sorted(lemmas)}
(LIB / "freq.json").write_text(json.dumps(score, ensure_ascii=False, separators=(",", ":")) + "\n")
print(len(score), "headwords;", "no count for", sum(1 for l in lemmas if not canon[l]))
