# Sutadhana course learning platform

Static site on GitHub Pages (learn.sutadhana.com). See README.md for the content layout.

## Before every commit that changes the site

Run `python3 tools/stamp.py` and commit the updated `version.json` with the change.
Open tabs and installed apps check `version.json` (on open, on return, every 30 minutes)
and reload themselves at a quiet moment when it changes. Without a new stamp, students
who keep the platform open will not see the change.

Also bump the `?v=` number in `index.html` for any changed `css/app.css` or `js/*.js`,
and the `version` in `data/groups/index.json` when data changes.
