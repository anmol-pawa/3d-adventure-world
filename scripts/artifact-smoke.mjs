// Tests the single-file artifact build the way claude.ai serves it: inside a sandboxed
// iframe (no same-origin, no storage, no extra files). Catches code-splitting and
// storage regressions that the normal dev-server smoke test can't see.
// Usage: npm run artifact && node scripts/artifact-smoke.mjs
import { createRequire } from 'module';
import fs from 'fs'; import http from 'http'; import os from 'os'; import path from 'path';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ember-art-'));
fs.writeFileSync(path.join(dir, 'page.html'), '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"></head><body>' + fs.readFileSync('artifact/emberfall.html', 'utf8') + '</body></html>');
fs.writeFileSync(path.join(dir, 'host.html'), '<!doctype html><html><body style="margin:0"><iframe src="page.html" sandbox="allow-scripts" style="border:0;width:100vw;height:100vh"></iframe></body></html>');
const server = http.createServer((q, r) => { const f = path.join(dir, path.basename(q.url)); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': 'text/html' }); r.end(fs.readFileSync(f)); }).listen(0);
const port = server.address().port;
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await (await b.newContext({ ...devices['iPhone 15 Pro landscape'], deviceScaleFactor: 1 })).newPage();
const errors = [];
p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); p.on('pageerror', (e) => errors.push(e.message));
await p.goto(`http://localhost:${port}/host.html`);
let f;
for (let i = 0; i < 60 && !f; i++) { await p.waitForTimeout(250); f = p.frames().find((x) => x.url().includes('page.html')); }
await f.waitForFunction(() => window.__game, null, { timeout: 30000 }).catch(() => errors.push('game did not boot'));
await f.evaluate(() => document.getElementById('btn-start').click());
await f.evaluate(() => document.querySelector('#slot-list .slot [data-a=new]').click());
await p.waitForTimeout(1500);
const state = await f.evaluate(() => window.__game?.state);
if (state !== 'playing') errors.push('expected state "playing" after New game, got ' + state);
console.log(JSON.stringify({ state, errors }));
await b.close(); server.close();
process.exit(errors.length ? 1 : 0);
