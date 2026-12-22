// Prints the publish_files `files` list for the Emberfall artifact: the game page as index.html,
// plus a backup of every git-tracked file under source/.
// Non-web file types get a .txt suffix (restore by stripping it); see NOTES/RESTORE.md.
// .npmrc is skipped: the publishing client refuses credential-style filenames (it holds no secrets).
import { execSync } from 'child_process';
const web = /\.(js|css|json|md|png|svg)$/;
const skip = (f) => f === 'package-lock.json' || f === '.npmrc' || f.endsWith('splash-2732x2732-1.png') || f.endsWith('splash-2732x2732-2.png');
const files = [{ as: 'index.html', path: process.cwd() + '/artifact/emberfall.html' }];
for (const f of execSync('git ls-files', { encoding: 'utf8' }).trim().split('\n')) {
  if (skip(f)) continue;
  files.push({ as: 'source/' + f.replace(/(^|\/)\./g, '$1_dot_') + (web.test(f) && !f.endsWith('.mjs') && !f.endsWith('.cjs') ? '' : '.txt'), path: process.cwd() + '/' + f });
}
console.log(JSON.stringify(files));
