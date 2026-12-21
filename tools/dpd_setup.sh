#!/usr/bin/env bash
# Prepare a Digital Pāḷi Dictionary build (dpd-db) for tools/build_dpd.py, then build the
# in-platform dictionary for every word in the texts.  About 3 minutes.
#   bash tools/dpd_setup.sh [dpd-db folder, default ~/dpd-db]
# It clones dpd-db if needed, makes DPD's database from its own TSV files, and runs DPD's own steps
# for the declension/conjugation tables and the word families.  (The Tipiṭaka word lists that grey out
# forms not found in the texts are not used: every form is shown plainly.)
set -euo pipefail
COURSE="$(cd "$(dirname "$0")/.." && pwd)"
DPD="${1:-$HOME/dpd-db}"
if [ ! -d "$DPD/.git" ]; then
  GIT_LFS_SKIP_SMUDGE=1 git clone --depth 1 https://github.com/digitalpalidictionary/dpd-db "$DPD"
fi
cd "$DPD"
command -v uv >/dev/null || pip install -q uv --break-system-packages
uv sync -q
export PYTHONPATH="$DPD"
if [ ! -s dpd.db ] || [ db/backup_tsv/dpd_headwords_part_001.tsv -nt dpd.db ]; then
  .venv/bin/python scripts/build/db_rebuild_from_tsv.py
  .venv/bin/python db/inflections/create_inflection_templates.py
  .venv/bin/python - <<'PY'
import runpy, sys, tools.all_tipitaka_words as t
t.make_all_tipitaka_word_set = lambda: None   # no Tipiṭaka word lists here: no greyed-out forms
sys.argv = ["x"]
runpy.run_path("db/inflections/generate_inflection_tables.py", run_name="__main__")
PY
  for s in scripts/build/root_has_verb_updater.py db/families/family_root.py db/families/family_word.py \
           db/families/family_compound.py db/families/family_set.py db/families/family_idiom.py; do
    .venv/bin/python "$s"
  done
fi
.venv/bin/python "$COURSE/tools/build_dpd.py" "$COURSE"
