#!/usr/bin/env python3
"""Calendar files for the daily review reminder: cal/review/<group>-<HHMM>.ics

    python3 tools/build_review_cal.py

One file per group and per half hour of the day.  The time is "floating" (no time zone),
so every calendar shows it at that clock time wherever the student lives.  Run again
when a new group is added to data/groups/index.json.
"""
import json, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
groups = [g["id"] for g in json.loads((ROOT / "data/groups/index.json").read_text())["groups"]] + ["open"]   # "open": the page for everyone
out = ROOT / "cal" / "review"
out.mkdir(parents=True, exist_ok=True)

def fold(line):
    b = line.encode("utf-8")
    if len(b) <= 75: return line
    parts, cur = [], b""
    for ch in line:
        c = ch.encode("utf-8")
        if len(cur) + len(c) > (75 if not parts else 74):
            parts.append(cur.decode("utf-8")); cur = b""
        cur += c
    parts.append(cur.decode("utf-8"))
    return "\r\n ".join(parts)

for gid in groups:
    page = "https://learn.sutadhana.com/#/review" if gid == "open" else f"https://learn.sutadhana.com/#/{gid}/review"
    for h in range(24):
        for m in (0, 30):
            hm = f"{h:02d}{m:02d}"
            em = m + 5
            lines = [
                "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Sutadhana//Pali course//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
                "BEGIN:VEVENT",
                f"UID:{gid}-review-{hm}@learn.sutadhana.com",
                "DTSTAMP:20261202T000000Z",
                f"DTSTART:20261202T{hm}00",
                f"DTEND:20261202T{h:02d}{em:02d}00",
                "RRULE:FREQ=DAILY",
                "SUMMARY:Pāḷi word review (5 minutes)",
                f"DESCRIPTION:A few minutes of word review keeps the new words fresh: {page}",
                f"URL:{page}",
                "TRANSP:TRANSPARENT",
                "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Pāḷi word review", "TRIGGER:PT0M", "END:VALARM",
                "END:VEVENT", "END:VCALENDAR",
            ]
            (out / f"{gid}-{hm}.ics").write_bytes(("\r\n".join(fold(l) for l in lines) + "\r\n").encode("utf-8"))
print(len(groups) * 48, "files in", out.relative_to(ROOT))
