# Restoring from the Artifact backup
Every git-tracked file is published under `source/` in the Artifact (https://claude.ai/artifact/9xsv3S1diuSZUZ29YECyyh).
- Names ending in `.txt` that aren't really .txt files: strip the trailing `.txt` (e.g. `index.html.txt`, `smoke.mjs.txt`, `Info.plist.txt`).
- `_dot_` at the start of a path segment means a leading dot (`_dot_gitignore.txt` → `.gitignore`).
- The splash `-1`/`-2` copies are omitted; copy `splash-2732x2732.png` to both.
- `.npmrc` is not in the backup (the publishing client refuses that filename). Recreate it with two lines: `ignore-scripts=true` and `min-release-age=7`.
- Then: `npm i three@0.170.0 @capacitor/core@6.2.0 && npm i -D vite@6.4.6 @capacitor/cli@6.2.0 @capacitor/ios@6.2.0` (package.json also pins overrides for tar and plist).
- The playable page is `index.html` in the same artifact (built by `npm run artifact`; publish with the list from `node scripts/artifact-files.mjs`).
