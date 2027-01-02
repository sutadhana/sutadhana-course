# Sutadhana course learning platform

Static site on GitHub Pages (learn.sutadhana.com). See README.md for the content layout.

## Before every commit that changes the site

Run `python3 tools/stamp.py` and commit the updated `version.json` with the change.
Open tabs and installed apps check `version.json` (on open, on return, every 30 minutes)
and reload themselves at a quiet moment when it changes. Without a new stamp, students
who keep the platform open will not see the change.

Also bump the `?v=` number in `index.html` for any changed `css/app.css` or `js/*.js`,
and the `version` in `data/groups/index.json` when data changes.

## Check for mistakes: after every new lesson, new text or any other change (Mor, January 2027)

`python3 tools/check_texts.py` looks for every kind of mistake found in the full review of January 2027:
spelling (vīriya, saṅkhitta, a comma after yadidaṃ and yathayidaṃ, m’pi …), one word spelled or divided
in two ways, a case that doesn't fit its meaning, the same sentence labelled differently in two texts, a
label that isn't in the dictionary's table, words without a dictionary entry, British spelling, booklet
page numbers in the grammar guide, a label with two possibilities, a noun and the word beside it that do not
agree, read-along lines that are too short, lessons, "also found in".
`stamp.py` runs it and refuses to stamp while there is a new finding.

- For every new or changed Pāḷi text also run `python3 tools/check_texts.py --canon`: it compares the text
  letter by letter with the canon (Mahāsaṅgīti edition). The Pāḷi must follow the canon, but a reading
  that stands in another edition (Sinhala, Thai, PTS …; see bilara-data `variant/pli/ms` and the notes in
  VipassanaTech/tipitaka-xml `romn/`) stays as Mor has it (2 January 2027). Look the variant up first; show
  him only a difference that no edition has, and never change his text before he says so.
- Read the sentence before deciding. A mistake: correct it, and look for the same one in all the texts.
  Right as it is: `--accept` (with `--canon` if you ran that), which files it in `tools/check_known.json`.
  Never accept a finding unread, and only correct what is really a mistake.
- One case, one gender, one number for every word (Mor, 2 January 2027): a label never says "nominative or
  accusative" or "feminine or masculine". The sentence decides; where one form stands in two functions
  (sā vo pahīnā, te vo pahīnā), split it with `SP` in `tools/review_ops.py`.
- After a text changes: `python3 tools/build_concordance.py` ("also found in").
- The agreed spellings are in `tools/spelling.py`; corrections to word analyses go in `tools/review_ops.py`.
- The checker can't judge everything. For a new text also read every word's case, meaning and dictionary
  sense against its sentence.

## Builders

- New audio for a text: first make it the size of the others (speech at 64k keeps the page quick; Mor's
  originals are about three times bigger and took seconds to load):
  `ffmpeg -i <his file> -c:a aac -b:a 64k -ac 1 -ar 48000 -movflags +faststart audio/<text id>.m4a`.
  Then `python3 tools/level_audio.py audio/<text id>.m4a` (same even loudness as all the other
  recordings, about -16.5 LUFS, gentle 1.5:1 compression and a limiter; quality before volume).
  Then cut what Mor says before the Pāḷi (lesson and reading number, the title, "Dhammapada 78",
  also verse numbers he says between verses): no box may play anything but its own Pāḷi.
  `python3 tools/cut_audio.py audio/<text id>.m4a 0-<first Pāḷi − 0.35 s> [<start>-<end> …]`
  (lossless: whole AAC frames are left out, in the pauses; find the spots with a Whisper pass).
  Then `python3 tools/build_readalong.py <text id>` makes the read-along
  timings (`data/sync/<text>.json`); look at any lines it reports.
  Then `python3 tools/snap_boxes.py <text id>` puts each box's start in the pause before it, and
  `python3 tools/check_boxes.py <text id>` listens to every box boundary and reports low scores.
- Mouth sounds between boxes (lip smacks, saliva clicks, breaths after a verse):
  `python3 tools/mute_audio.py audio/<text id>.m4a --gaps <text id>` silences each pause from the
  end of the last word to just before the next box (lossless: only whole AAC frames inside the
  pause are swapped for silent ones, so the reading and the timings stay exactly as they are).
- Long passages are split into boxes in `tools/boxes.py` (question ends the first box, examples,
  conclusion); `d["boxOf"]` lets "My translation" follow. Rebuild the read-along after a split.
- The DPD sense shown for a word must fit the text: `tools/sense_fixes.json` (applied by
  `tools/corrections.py`) holds the checked choices; check every new text's words the same way.
- New texts in the library: `python3 tools/build_freq.py <dpd-db>/db/backup_tsv` (which words
  the review shows first, and the next lesson's key words).
- New texts in the library, every time: `bash tools/dpd_setup.sh` (about 3 minutes) builds the
  in-platform dictionary for every word in the texts: the "Full dictionary entry" link under the word
  opens a pop-up with the word's Digital Pāḷi Dictionary entries, made with DPD's own website templates
  and styles (`data/dpd/`, `css/dpd.css`; see `tools/build_dpd.py`). New words get their entries and
  entries no longer used are removed. A word it can't find (it lists them) shows no link.
- A group whose course is over: in its file `"next": null` (no "Prepare for next lesson") and
  `"ended": true` (no class times or calendar links on the class page).
- New group: `python3 tools/build_review_cal.py` (calendar files for the daily review reminder)
  and `python3 tools/build_manifests.py` (its own app manifest, so the app saved to a phone's
  home screen from the class page opens that class page).

## Mor's page

`learn.sutadhana.com/#/<group>/teacher` (not linked anywhere): totals of the signed-in students'
review, no names, and the words the group forgets most. Only Mor's account (moris91@gmail.com)
can read the students' progress: Firestore rule `allow read: if isMor();` on `/users/{uid}`.
