// Prints the Artifact `files` map that backs up every git-tracked file under source/.
// Non-web file types get a .txt suffix (restore by stripping it); see NOTES/RESTORE.md.
import { execSync } from 'child_process';
const web = /\.(js|css|json|md|png|svg)$/;
const map = {};
for (const f of execSync('git ls-files', { encoding: 'utf8' }).trim().split('\n')) {
  if (f === 'package-lock.json' || f.endsWith('splash-2732x2732-1.png') || f.endsWith('splash-2732x2732-2.png')) continue;
  map['source/' + f.replace(/(^|\/)\./g, '$1_dot_') + (web.test(f) && !f.endsWith('.mjs') && !f.endsWith('.cjs') ? '' : '.txt')] = process.cwd() + '/' + f;
}
console.log(JSON.stringify(map));
