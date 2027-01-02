#!/usr/bin/env python3
"""Stamp the site version.  Run before every commit that changes the site:

    python3 tools/stamp.py

It writes version.json with a fingerprint of all the site's files.  Open tabs and installed
apps compare it with the one they started with and reload themselves when it changes
(see "automatic updates" in js/app.js), so students always get the latest version.
"""
import hashlib, json, pathlib, subprocess, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
# the mistakes of the January 2027 review must not come back (Mor): no stamp while something is unread
if subprocess.run([sys.executable, str(ROOT / "tools/check_texts.py")]).returncode:
    sys.exit("\nNot stamped.  Look at each finding above: correct it, or, if it is right, accept it "
             "(python3 tools/check_texts.py --accept), then stamp again.")
SKIP = ("tools/", "version.json", "README.md", "CLAUDE.md", ".gitignore")

files = subprocess.run(["git", "ls-files", "-co", "--exclude-standard"], cwd=ROOT, check=True,
                       capture_output=True, text=True).stdout.split("\n")
h = hashlib.sha1()
for f in sorted(f for f in files if f and not f.startswith(SKIP) and (ROOT / f).is_file()):
    h.update(f.encode() + b"\0" + hashlib.sha1((ROOT / f).read_bytes()).digest())
v = h.hexdigest()[:12]
(ROOT / "version.json").write_text(json.dumps({"v": v}) + "\n")
print("version", v)
