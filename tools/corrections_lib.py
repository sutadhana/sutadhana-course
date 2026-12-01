"""Helpers for tools/corrections.py: edit a built library text (data/library/<id>.json)
in place — word analyses, Pāḷi text, English — without needing the DPD index again.
build_library.py runs the same corrections after building, so a rebuild keeps them."""
import copy, re, unicodedata

LETTER = re.compile(r"[^\W\d_]", re.U)


def _isletter(ch):
    return bool(ch) and (LETTER.match(ch) is not None or unicodedata.category(ch) == "Mn")


def para_text(p):
    return "".join(t[0] for t in p["t"])


def retokenize(text, words):
    """Split a Pāḷi string into [display, key] / [punct] tokens, using the text's own word keys."""
    keys = sorted(words, key=len, reverse=True)
    low = text.lower()
    out, i, buf = [], 0, ""
    while i < len(text):
        hit = None
        if not _isletter(text[i - 1] if i else ""):
            for k in keys:
                if low.startswith(k, i):
                    end = i + len(k)
                    if not _isletter(text[end] if end < len(text) else ""):
                        hit = k
                        break
        if hit:
            if buf:
                out.append([buf])
                buf = ""
            out.append([text[i:i + len(hit)], hit])
            i += len(hit)
        else:
            buf += text[i]
            i += 1
    if buf:
        out.append([buf])
    return out


def check_words(text, toks):
    """Every letter run must be covered by a word token."""
    for t in toks:
        if len(t) == 1 and any(_isletter(c) for c in t[0]):
            raise SystemExit(f"no analysis for text fragment {t[0]!r} in: {text[:80]}")


def set_para(d, pi, new_text):
    toks = retokenize(new_text, d["words"])
    check_words(new_text, toks)
    d["paras"][pi]["t"] = toks


def replace_text(d, old, new, para=None, count=0):
    """Replace a string in the Pāḷi text (one paragraph, or all) and re-split it into words."""
    done = 0
    for pi, p in enumerate(d["paras"]):
        if para is not None and pi != para:
            continue
        s = para_text(p)
        if old in s:
            s2 = s.replace(old, new) if not count else s.replace(old, new, count)
            set_para(d, pi, s2)
            done += 1
    if not done:
        raise SystemExit(f"{d['id']}: text not found: {old!r}")


def add_word(d, key, base, **fields):
    """A new word analysis, copied from an existing one (base) with changes."""
    if base not in d["words"]:
        raise SystemExit(f"{d['id']}: no word {base!r} to copy")
    w = copy.deepcopy(d["words"][base])
    w["form"] = key
    w.update(fields)
    for k, v in list(fields.items()):
        if v is None:
            w.pop(k, None)
    d["words"][key] = w
    return w


def edit_word(d, key, **fields):
    if key not in d["words"]:
        raise SystemExit(f"{d['id']}: no word {key!r}")
    w = d["words"][key]
    for k, v in fields.items():
        if v is None:
            w.pop(k, None)
        else:
            w[k] = v
    return w


def edit_part(d, key, idx, **fields):
    w = d["words"][key]
    p = w["parts"][idx]
    for k, v in fields.items():
        if v is None:
            p.pop(k, None)
        else:
            p[k] = v


def drop_unused(d):
    used = {t[1] for p in d["paras"] for t in p["t"] if len(t) > 1}
    for k in list(d["words"]):
        if k not in used:
            del d["words"][k]
