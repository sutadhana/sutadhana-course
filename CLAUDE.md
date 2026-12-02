# Sutadhana course learning platform

Static site on GitHub Pages (learn.sutadhana.com). See README.md for the content layout.

## Before every commit that changes the site

Run `python3 tools/stamp.py` and commit the updated `version.json` with the change.
Open tabs and installed apps check `version.json` (on open, on return, every 30 minutes)
and reload themselves at a quiet moment when it changes. Without a new stamp, students
who keep the platform open will not see the change.

Also bump the `?v=` number in `index.html` for any changed `css/app.css` or `js/*.js`,
and the `version` in `data/groups/index.json` when data changes.

## After each class: class notes (from Dec 2026)

When Mor sends a recording, also add **class notes** to the lesson (`recap` in `data/groups/<id>.json`):

    "recap": { "points": ["…", "…"], "questions": [["question", "answer"], …] }

- Source: the Zoom audio transcript (Zoom connector: `recordings_list` for the date, then
  `get_recording_resource` with the meeting uuid and `types: "transcript"`). "Create audio
  transcript" is on in Mor's Zoom settings since 2 Dec 2026; the transcript can take a while
  after class. If it isn't there yet, publish the lesson and add the notes later.
- 3–6 points (what Mor explained: grammar, words, the meaning of the passage) and up to 4
  questions students asked, with Mor's answer. Short, plain English, for someone revising.
- Only what Mor actually said in class; leave out anything unclear. No student names.
- Pāḷi words in `{braces}` (shown in the accent colour), spelled by the platform's rules
  (lower case, hyphenated compounds, ’ for sandhi, ṅ in saṅgha, no circumflex vowels).
- Shown on the lesson page ("Class notes") and as a button on the lesson card.

## Other builders

- New audio for a text: `python3 tools/build_readalong.py <text id>` makes the read-along
  timings (`data/sync/<text>.json`); look at any lines it reports.
- New texts in the library: `python3 tools/build_freq.py <dpd-db>/db/backup_tsv` (which words
  the review shows first, and the next lesson's key words).
- New group: `python3 tools/build_review_cal.py` (calendar files for the daily review reminder).

## Mor's page

`learn.sutadhana.com/#/<group>/teacher` (not linked anywhere): totals of the signed-in students'
review, no names, and the words the group forgets most. Only Mor's account (moris91@gmail.com)
can read the students' progress: Firestore rule `allow read: if isMor();` on `/users/{uid}`.
