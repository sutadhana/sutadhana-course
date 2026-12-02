#!/usr/bin/env python3
"""One app manifest per group: manifest-<group>.webmanifest

    python3 tools/build_manifests.py

A phone saves the platform to its home screen with the manifest's start address, not the page
the student is on (iPhones do this, and the address can't be changed there).  So each class page
links its own manifest, which starts at "./?g=<group>"; the app turns that into the group's page.
learn.sutadhana.com on its own keeps manifest.webmanifest (the general welcome page).
Run again when a new group is added to data/groups/index.json.
"""
import json, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
base = json.loads((ROOT / "manifest.webmanifest").read_text())
for g in json.loads((ROOT / "data/groups/index.json").read_text())["groups"]:
    m = dict(base, id=f"./?g={g['id']}", start_url=f"./?g={g['id']}")
    (ROOT / f"manifest-{g['id']}.webmanifest").write_text(json.dumps(m, ensure_ascii=False, indent=1) + "\n")
    print("manifest-" + g["id"] + ".webmanifest")
