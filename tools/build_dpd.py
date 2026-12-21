#!/usr/bin/env python3
"""Build the in-platform dictionary (the "Full dictionary entry" pop-up) from the Digital Pāḷi
Dictionary, for every word in the platform's texts.

Each entry is rendered with DPD's own website templates (exporter/webapp/templates in dpd-db), so
the pop-up shows what www.dpdict.net shows.  Output:
    data/dpd/index.json      word (as the word panel looks it up) -> [DPD headword ids]
    data/dpd/h/<id>.json     {"s": summary line, "h": the entry}
    data/dpd/t/<hash>.html   a big table (word family, set, declension …), stored once and shared by every
                             entry that shows it; the entry holds <div class="dpd-lazy" data-t="hash">, and
                             the page loads the table when its panel is opened

Run it with DPD's own Python, from inside a built dpd-db checkout (tools/dpd_setup.sh makes one):
    cd <dpd-db> && PYTHONPATH=. .venv/bin/python <course>/tools/build_dpd.py <course>
Run it again after adding texts (the new words get their entries; entries no longer used are removed).
"""
import glob, json, os, re, sys, unicodedata

COURSE = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), ".."))
OUT = os.path.join(COURSE, "data", "dpd")

import tools.cache_load as _cl            # noqa: E402  (DPD's code, run from inside dpd-db)
_cl._read_audio_index = lambda: []        # DPD's pronunciation recordings are not part of the pop-up
from jinja2 import Environment, FileSystemLoader  # noqa: E402
from db.db_helpers import get_db_session  # noqa: E402
from db.models import DpdHeadword  # noqa: E402
from exporter.webapp.data_classes import HeadwordData  # noqa: E402
import hashlib  # noqa: E402
from urllib.parse import quote  # noqa: E402
from tools.exporter_functions import get_family_compounds, get_family_idioms, get_family_set  # noqa: E402
from tools.pali_sort_key import pali_sort_key  # noqa: E402
from tools.paths import ProjectPaths  # noqa: E402

nfc = lambda s: unicodedata.normalize("NFC", s or "")


def part_words(w):
    """The dictionary forms of a joined word's parts: "ti (= iti)" -> iti."""
    out = []
    for p in w.get("parts") or []:
        x = p.get("lemma") or p.get("form") or ""
        m = re.search(r"\(=\s*([^)]+)\)", x)
        x = nfc((m.group(1) if m else x).strip().lower())
        if x and x not in out:
            out.append(x)
    return out


def word_key(w, form):
    """The word the panel looks up: the same rule as the word panel in js/app.js."""
    lemma = w.get("lemma") or ""
    if lemma and "+" not in lemma:
        return nfc(w.get("q") or lemma)
    return nfc(re.sub(r"[’'-]", "", form.lower()))


def collect():
    """Every lookup word in the texts, with the dictionary forms of its parts (for sandhi words)."""
    keys = {}   # lookup word -> the dictionary forms of its parts (for joined words)
    for f in sorted(glob.glob(os.path.join(COURSE, "data", "library", "*.json"))):
        try:
            t = json.load(open(f, encoding="utf-8"))
        except Exception:
            continue
        if not isinstance(t, dict) or not isinstance(t.get("words"), dict):
            continue
        forms = {}
        for p in t.get("paras", []):
            for tok in p.get("t", []):
                if len(tok) > 1:
                    forms.setdefault(tok[1], set()).add(tok[0])
        for k, w in t["words"].items():
            if not isinstance(w, dict):
                continue
            # a joined word (lemma "x + y"): its main word (q) first, then its parts
            parts = ([nfc(w["q"])] if w.get("q") and "+" in (w.get("lemma") or "") else []) + part_words(w)
            for form in forms.get(k, {w.get("form") or k}):
                keys.setdefault(word_key(w, form), [])
                keys[word_key(w, form)] += [x for x in parts if x not in keys[word_key(w, form)]]
    return keys


def write_css(pth):
    """css/dpd.css: DPD's own entry styles (exporter/webapp/static/dpd.css), for the pop-up.
    The pop-up's entries sit in a shadow root, so the styles touch nothing else on the page:
    :root becomes :host, and the page body is the pop-up's .dpd-page."""
    css = open(pth.webapp_static_dir / "dpd.css", encoding="utf-8").read()
    css = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
    css = css.replace(":root", ":host").replace("\nbody {", "\n.dpd-page {")
    css = re.sub(r"[^{}]*\.dark-mode[^{}]*\{[^}]*\}", "", css)   # the platform has no dark mode
    extra = """
/* from the website's page styles (exporter/webapp/static/home.css) */
.dpd-page{background:var(--light);color:var(--dark);font-family:"Inter DPD",Arial,"Liberation Sans",sans-serif;
  font-size:1rem;line-height:1.35;padding:6px 14px 12px;border-radius:12px;-webkit-text-size-adjust:100%}
.dpd-page h3.sum{margin:4px 0 2px}
.dpd-page p.summary{margin:2px 0}
.summary-results b{font-weight:normal}
.summary-results hr{margin:10px 0;border:0;border-top:1px solid var(--gray)}
.summary-link{color:var(--primary-text);text-decoration:none;font-weight:bold}
.button-box>a.dpd-button{min-height:24px;box-sizing:border-box;display:inline-flex;align-items:center}
.dpd-lazy{min-height:1.4em;color:var(--gray)}
.dpd-lazy::before{content:"Loading…"}
.dpd-lazy.failed::before{content:none}
"""
    open(os.path.join(COURSE, "css", "dpd.css"), "w", encoding="utf-8").write(
        "/* GENERATED by tools/build_dpd.py from the Digital Pāḷi Dictionary's own styles "
        "(dpd-db exporter/webapp/static/dpd.css, CC BY-NC-SA 4.0). Do not edit here. */\n" + css.strip() + "\n" + extra)


def main():
    pth = ProjectPaths()
    s = get_db_session(pth.dpd_db_path)
    rows = s.query(DpdHeadword).all()
    by_lemma1, by_clean, by_form = {}, {}, {}
    for i in rows:
        by_lemma1[nfc(i.lemma_1)] = i
        by_clean.setdefault(nfc(i.lemma_clean), []).append(i)
        for f in i.inflections_list:
            by_form.setdefault(nfc(f), []).append(i)

    def resolve(key):
        if key in by_lemma1 and re.search(r"\d", key):     # a numbered headword: just that one ("satta 1.1")
            return [by_lemma1[key]]
        if key in by_clean:                                  # a dictionary form: all its headwords, as the website shows them
            return by_clean[key]
        if key in by_form:                                   # an inflected form: the headwords it belongs to
            return by_form[key]
        return []

    keys = collect()
    index, need, missing = {}, {}, []
    for key, parts in sorted(keys.items()):
        hs = resolve(key)
        if not hs:
            for p in parts:                                  # a joined word: the entries of its parts, in order
                hs += [h for h in resolve(p) if h not in hs]
        if not hs:
            missing.append(key)
            continue
        if not parts or resolve(key):
            hs = sorted(set(hs), key=lambda x: pali_sort_key(x.lemma_1))
        index[key] = [h.id for h in hs]
        for h in hs:
            need[h.id] = h

    env = Environment(loader=FileSystemLoader(str(pth.webapp_templates_dir)))
    tw, ts = env.get_template(pth.template_dpd_headword), env.get_template(pth.template_dpd_summary)
    os.makedirs(os.path.join(OUT, "h"), exist_ok=True)
    os.makedirs(os.path.join(OUT, "t"), exist_ok=True)
    keep, keep_t, feedback = set(), set(), set()
    for hid, i in sorted(need.items()):
        d = HeadwordData(i, get_family_compounds(i), get_family_idioms(i), get_family_set(i))
        squash = lambda h: re.sub(r"\n\s*\n+", "\n", re.sub(r"[ \t]+", " ", h)).strip()
        html = squash(tw.render(d=d))
        # big tables (word families, sets, declensions) are shared by many entries: stored once each,
        # loaded when their panel is opened
        def table_ref(m):
            t = m.group(0)
            if len(t) < 2000:
                return t
            hsh = hashlib.sha1(t.encode()).hexdigest()[:14]
            keep_t.add(hsh + ".html")
            tf = os.path.join(OUT, "t", hsh + ".html")
            if not os.path.exists(tf):
                open(tf, "w", encoding="utf-8").write(t)
            return f'<div class="dpd-lazy" data-t="{hsh}"></div>'
        html = re.sub(r"<table\b.*?</table>", table_ref, html, flags=re.S)
        # the feedback panel is the same for every entry but for the word's id and name: one copy
        # (data/dpd/feedback.html), filled in by the page
        m = re.search(r'(<div id="feedback_[^"]*"[^>]*>)(.*?)(</div>\s*<!-- fin -->)', html, flags=re.S)
        if m:
            fb = m.group(2).replace(str(i.id), "__ID__").replace(quote(i.lemma_1), "__LEMMA__")
            feedback.add(fb)
            html = html[:m.start(2)] + '<div class="dpd-fb"></div>' + html[m.end(2):]
        html = re.sub(r"<!--.*?-->", "", html, flags=re.S)
        body = {"s": squash(ts.render(d=d)), "h": html}
        fn = os.path.join(OUT, "h", f"{hid}.json")
        keep.add(os.path.basename(fn))
        new = json.dumps(body, ensure_ascii=False, separators=(",", ":"))
        if not os.path.exists(fn) or open(fn, encoding="utf-8").read() != new:
            open(fn, "w", encoding="utf-8").write(new)
    for fn in os.listdir(os.path.join(OUT, "h")):
        if fn not in keep:
            os.remove(os.path.join(OUT, "h", fn))
    for fn in os.listdir(os.path.join(OUT, "t")):
        if fn not in keep_t:
            os.remove(os.path.join(OUT, "t", fn))
    write_css(pth)
    if feedback:
        open(os.path.join(OUT, "feedback.html"), "w", encoding="utf-8").write(sorted(feedback, key=len)[-1])
    json.dump(index, open(os.path.join(OUT, "index.json"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print(f"{len(index)} words, {len(need)} entries; not in DPD: {len(missing)}")
    if missing:
        print("  " + ", ".join(missing[:60]) + (" …" if len(missing) > 60 else ""))


if __name__ == "__main__":
    main()
