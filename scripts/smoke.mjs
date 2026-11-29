// Smoke test: boots the game in iPhone emulation, plays a little, captures screenshots + errors.
// Usage: node scripts/smoke.mjs [url] [outdir]
import { createRequire } from 'module';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const url = process.argv[2] || 'http://localhost:4173/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const iphone = devices['iPhone 15 Pro landscape'] || devices['iPhone 13 Pro landscape'];
const ctx = await browser.newContext({ ...iphone, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
await page.goto(url);
await page.waitForFunction(() => window.__game, null, { timeout: 30000 });
await page.waitForTimeout(1500);
await page.screenshot({ path: `${out}/01-title.png` });
await page.evaluate(() => document.getElementById('btn-start').click());
await page.waitForTimeout(1500);
// walk forward (toward first beacon) with keyboard, attack a few times
await page.keyboard.down('KeyW');
await page.waitForTimeout(2500);
await page.keyboard.up('KeyW');
await page.screenshot({ path: `${out}/02-explore.png` });
const info = await page.evaluate(() => {
  const g = window.__game;
  // spawn a fight near the player to exercise combat
  const p = g.player.pos;
  g.spawnEnemy('husk', p.x + 3, p.z - 3); g.spawnEnemy('brute', p.x - 4, p.z - 4); g.spawnEnemy('wisp', p.x, p.z - 8);
  return { pos: [p.x.toFixed(1), p.y.toFixed(1), p.z.toFixed(1)], enemies: g.enemies.length };
});
await page.waitForFunction(() => window.__game.enemies.every((e) => e.state !== 'spawn'), null, { timeout: 30000 });
for (let i = 0; i < 9; i++) { await page.keyboard.press('KeyJ'); await page.waitForTimeout(250); }
await page.screenshot({ path: `${out}/03-combat.png` });
const s2 = await page.evaluate(() => { const g = window.__game; g.player.ember = 100; return { hp: g.player.hp, score: g.score, kills: g.kills, fps: document.getElementById('fps').textContent }; });
await page.keyboard.press('KeyE');
await page.waitForTimeout(250);
await page.screenshot({ path: `${out}/04-nova.png` });
// boon selection + relic pickup + flame wave
await page.evaluate(() => { const g = window.__game; g.offerBoons(); });
await page.waitForTimeout(600);
await page.screenshot({ path: `${out}/04b-boons.png` });
await page.evaluate(() => document.querySelector('#boon-cards .boon').click());
const boonInfo = await page.evaluate(() => { const g = window.__game; g.player.flameWave = 1; g.player.ignite = 1; const r = g.world.relics[0]; g.player.pos.set(r.x, g.world.height(r.x, r.z), r.z); return { boons: g.player.boons, state: g.state, relics: g.world.relics.length }; });
await page.waitForTimeout(500);
const relicInfo = await page.evaluate(() => window.__game.relicsFound);
// jump straight to the boss to exercise it
await page.evaluate(() => { const g = window.__game; g.world.beacons.forEach((b, i) => g.world.lightBeacon(i)); g.player.pos.set(0, 5, 14); g.player.hp = 999; g.player.maxHp = 999; });
await page.waitForFunction(() => window.__game.boss && window.__game.boss.state !== 'spawn', null, { timeout: 60000 });
await page.evaluate(() => { const g = window.__game, b = g.boss; b.hp = b.maxHp * 0.4; g.checkBossPhase(b); b.hp = b.maxHp * 0.2; g.checkBossPhase(b); const p = g.player.pos; g.spawnEnemy('shard', p.x + 3, p.z + 3); });
await page.waitForTimeout(3000);
await page.screenshot({ path: `${out}/05-boss.png` });
const s3 = await page.evaluate(() => { const g = window.__game; return { boss: !!g.boss, bossState: g.boss?.state, phase: g.boss?.phase, meteors: g.meteors.length, enemies: g.enemies.length, state: g.state }; });
console.log(JSON.stringify({ info, s2, boonInfo, relicInfo, s3, errors }, null, 1));
await browser.close();
process.exit(errors.length ? 1 : 0);
