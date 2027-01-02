#!/usr/bin/env python3
"""data/library/concordance.json: for each dictionary word, the texts that have it ("is also found in …"
under a word).  Run after any change to the texts:  python3 tools/build_concordance.py"""
import json, pathlib

LIB = pathlib.Path(__file__).resolve().parent.parent / "data/library"


def make():
    out = {}
    for c in json.loads((LIB / "index.json").read_text()):
        for w in json.loads((LIB / f"{c['id']}.json").read_text())["words"].values():
            for h in w.get("heads", []):
                ids = out.setdefault(h["lemma"], [])
                if c["id"] not in ids:
                    ids.append(c["id"])
    return out


if __name__ == "__main__":
    (LIB / "concordance.json").write_text(json.dumps(make(), ensure_ascii=False, separators=(",", ":")))
    print("concordance written")
