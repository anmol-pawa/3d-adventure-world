# Restoring from the Artifact backup
Every git-tracked file is published under `source/` in the Artifact (https://claude.ai/artifact/9xsv3S1diuSZUZ29YECyyh).
- Names ending in `.txt` that aren't really .txt files: strip the trailing `.txt` (e.g. `index.html.txt`, `smoke.mjs.txt`, `Info.plist.txt`).
- `_dot_` at the start of a path segment means a leading dot (`_dot_gitignore.txt` → `.gitignore`).
- The splash `-1`/`-2` copies are omitted; copy `splash-2732x2732.png` to both.
- Then: `npm i three@0.170.0 @capacitor/core@6.2.0 && npm i -D vite@5.4.11 @capacitor/cli@6.2.0 @capacitor/ios@6.2.0`
