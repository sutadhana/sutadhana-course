#!/usr/bin/env python3
"""Layout touches for the grammar guide: clear sub-headings, exercise boxes and
grouped example lines, so each topic stands apart (as in the printed guide).
The only wording changed is in platform() below.  Called by build_grammar.py; can also be run alone on the
built file:

    python3 tools/polish_grammar.py
"""
import json, os, re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = r"(?:(?!</p>).)*"          # the inside of one paragraph


def _examples(m):
    label, first, rest = m.group(1), m.group(2), m.group(3)
    lines = [first] + re.findall(r"<p>(" + P + r")</p>", rest)
    # two examples on a line, set apart by a wide gap: two columns
    cols = [re.split(r"\s{3,}", l.strip()) for l in lines]
    two = all(len(c) == 2 for c in cols)
    cells = "".join(f"<span>{x}</span>" for c in cols for x in c) if two else "".join(f"<span>{l.strip()}</span>" for l in lines)
    return f'<div class="gexs"><span class="gexs-l">{label}</span><div class="gexs-b{" two" if two else ""}">{cells}</div></div>'


def phonetics(h):
    if 'class="gh"' in h:
        return h
    h = re.sub(r"<p>Consonants:(?:<br>|\s)*(\(" + P + r")</p>", r'<h3 class="gh">Consonants</h3><p class="gnote">\1</p>', h)
    h = re.sub(r"<p>(Geminate Consonants|Stress Accent):</p>", r'<h3 class="gh">\1</h3>', h)
    h = re.sub(r"<p>(Exx\.|exx\.)\s*(" + P + r")</p>((?:<p>(?!<b>Exercise|<b>Practice|However)" + P + r"</p>)*)", _examples, h)
    h = re.sub(r"<p>(<b>Exercise \d+:</b>" + P + r")</p>((?:<p>\(" + P + r"</p>)?)(<div class=\"tbl\">.*?</div>)",
               lambda m: f'<div class="gex"><p class="gex-h">{m.group(1)}</p>{m.group(2).replace("<p>", "<p class=\"gnote\">")}{m.group(3)}</div>', h, flags=re.S)
    h = re.sub(r"<p>(<b>Practice:</b>)</p><p>(" + P + r")</p>", r'<div class="gex"><p class="gex-h">\1</p><p class="gex-t">\2</p></div>', h)
    return h


def present(h):
    return re.sub(r'<p class="ctr">(<b>' + P + r')</p>(<div class="tbl)', r'<p class="ctr ttl">\1</p>\2', h)


def practicing(h):
    if 'class="gh' in h:
        return h
    h = re.sub(r'<p class="ctr">([^<]*)</p>', r'<h3 class="gh gh-case">\1</h3>', h)
    return re.sub(r"<ul>(<li><u>)", r'<ul class="gwl">\1', h)


def sandhi(h):
    return re.sub(r'<p class="ctr">(<b><u>' + P + r')</p>', r'<p class="ctr ttl2">\1</p>', h)


def platform(h):
    """What belongs to the printed workshop booklet only, not to the platform (Mor, 2 January 2027):
    booklet page numbers and "this workshop" go; vedanā is "feeling", never "sensation";
    one spelling for saṅkhittena, as in the texts; no stray "|" at the end of an example line."""
    h = re.sub(r",?\s*\(p\.\s?\d+\)", "", h)
    h = h.replace("the Pāḷi texts used in this workshop", "the Pāḷi texts of the course")
    h = h.replace("the texts selected for this workshop", "these texts")
    h = h.replace("(sensation; feeling)", "(feeling)").replace("<b>sensation</b>", "<b>feeling</b>")
    h = h.replace("saṃkhittena", "saṅkhittena")
    return re.sub(r"(?:\s|&nbsp;)*\|(?:\s|&nbsp;)*</p>", "</p>", h)


def polish(sections):
    for s in sections:
        s["html"] = platform(s["html"])
        f = {"phonetics": phonetics, "present": present, "practicing-cases": practicing, "sandhi": sandhi}.get(s["id"])
        if f:
            s["html"] = f(s["html"])


if __name__ == "__main__":
    dest = os.path.join(ROOT, "data", "grammar", "index.json")
    data = json.load(open(dest, encoding="utf-8"))
    polish(data["sections"])
    data["intro"] = platform(data["intro"]) if isinstance(data.get("intro"), str) else data.get("intro")
    with open(dest, "w", encoding="utf-8") as fh:
        json.dump(data, fh, ensure_ascii=False, indent=1)
    print("polished")
