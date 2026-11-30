// Smoke test: boots the game in iPhone emulation and exercises the main flows:
// slots/new game, combat, sword skills, boons, relics, save + reload + continue, boss, floor ascent.
// Usage: node scripts/smoke.mjs [url] [outdir]   (run `npm run preview` first)
import { createRequire } from 'module';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const url = process.argv[2] || 'http://localhost:4173/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ ...devices['iPhone 15 Pro landscape'], deviceScaleFactor: 1 });
const page = await ctx.newPage();
const errors = [];
const results = {};
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
const G = (fn, arg) => page.evaluate(fn, arg);
const ready = () => page.waitForFunction(() => window.__game, null, { timeout: 30000 });
const click = (sel) => G((s) => document.querySelector(s).click(), sel);
const shot = (n) => page.screenshot({ path: `${out}/${n}.png` });

await page.goto(url); await ready();
await G(() => localStorage.clear());
await page.reload(); await ready();
await page.waitForTimeout(800); await shot('01-title');
await click('#btn-start'); await page.waitForTimeout(300); await shot('02-slots');
await G(() => { document.querySelector('#slot-name-1').value = 'Kirin'; });
await click('#slot-list .slot:nth-child(2) [data-a=new]');
await page.waitForTimeout(600);
results.newGame = await G(() => ({ slot: window.__game.slot, name: window.__game.player.name, state: window.__game.state }));
await page.waitForTimeout(600); await shot('02b-briefing');
results.evade = await G(() => { const g = window.__game, p = g.player; p.dashT = 0.1; p.invuln = 0.3; const hp = p.hp; g.hurtPlayer(20, p.pos.clone().add({ x: 1, y: 0, z: 0 })); const r = { slowmo: g.slowmo > 0, hpKept: p.hp === hp, ember: p.ember }; p.dashT = 0; return r; });

// combat + exp
await G(() => { const g = window.__game, p = g.player.pos; g.spawnEnemy('husk', p.x + 3, p.z - 3); g.spawnEnemy('brute', p.x - 4, p.z - 4); g.spawnEnemy('wisp', p.x, p.z - 8); });
await page.waitForFunction(() => window.__game.enemies.every((e) => e.state !== 'spawn'), null, { timeout: 30000 });
await page.waitForTimeout(300);
await page.keyboard.press('KeyT'); await page.waitForTimeout(300);
results.lock = await G(() => ({ locked: !!window.__game.lockTarget, name: window.__game.lockTarget?.name }));
await shot('03-nameplates');
for (let i = 0; i < 6; i++) { await page.keyboard.press('KeyJ'); await page.waitForTimeout(250); }
await page.keyboard.press('KeyU'); await page.waitForTimeout(250); await shot('04-skill');
results.combat = await G(() => ({ score: window.__game.score, kills: window.__game.kills, exp: window.__game.player.exp }));
// level up to unlock skills
await G(() => window.__game.gainExp(2000));
results.level = await G(() => ({ level: window.__game.player.level, slots: window.__game.player.skillSlots }));
await page.keyboard.press('KeyI'); await page.waitForTimeout(400);
// menu
await page.keyboard.press('Escape'); await page.waitForTimeout(200);
await G(() => window.__game.menuTab('skills')); await page.waitForTimeout(150); await shot('05-menu-skills');
await click('#btn-resume');
// gamepad: fake a controller pushing the left stick forward and pressing X (attack)
const padStart = await G(() => window.__game.player.pos.clone());
await G(() => {
  const btn = (p) => ({ pressed: p, value: p ? 1 : 0 });
  window.__pad = { connected: true, axes: [0, -1, 0, 0], buttons: Array.from({ length: 16 }, () => btn(false)) };
  navigator.getGamepads = () => [window.__pad];
});
await page.waitForTimeout(1500);
await G(() => { window.__pad.axes = [0, 0, 0, 0]; window.__pad.buttons[2] = { pressed: true, value: 1 }; });
await page.waitForTimeout(200);
results.gamepad = await G((s0) => { const g = window.__game; const d = Math.hypot(g.player.pos.x - s0.x, g.player.pos.z - s0.z); window.__pad.connected = false; return { moved: d.toFixed(1), attacking: !!g.player.attack || g.player.comboWindow > 0, padClass: document.body.classList.contains('pad') }; }, padStart);
await G(() => { document.body.classList.remove('pad'); });
// merchant: walk up, trade, buy, drink a potion
await G(() => { const g = window.__game, m = g.world.merchant; g.player.gold = 2000; g.player.hp = 10; g.player.pos.set(m.x - 2, g.world.height(m.x - 2, m.z), m.z); });
await page.waitForFunction(() => !document.getElementById('btn-trade').hidden, null, { timeout: 30000 });
await shot('05c-merchant');
await page.keyboard.press('KeyF'); await page.waitForTimeout(300);
await shot('05d-shop');
await click('#shop-items .ware:nth-child(1) button'); await click('#shop-items .ware:nth-child(3) button');
await click('#btn-shop-close'); await page.waitForTimeout(100);
const hpBefore = await G(() => window.__game.player.hp);
await page.keyboard.press('KeyH'); await page.waitForTimeout(300);
results.shop = await G((hb) => { const p = window.__game.player; return { gold: p.gold, potions: p.potions, whet: p.upgrades.whet, healed: p.hp > hb }; }, hpBefore);
// beacon + boon + relic, then manual save
await G(() => { const g = window.__game; g.world.lightBeacon(0); g.offerBoons(); });
await page.waitForTimeout(300);
await click('#boon-cards .boon');
await G(() => { const g = window.__game, r = g.world.relics[0]; g.player.pos.set(r.x, g.world.height(r.x, r.z), r.z); });
await page.waitForTimeout(800);
// weapon drop -> pickup -> equip via menu
await G(() => { const g = window.__game, p = g.player.pos; g.dropWeapon({ pos: p.clone().add({ x: 0.5, y: 0, z: 0 }), cfg: { boss: true }, type: 'warden' }); });
await page.waitForFunction(() => window.__game.player.inventory.length > 0, null, { timeout: 30000 });
await page.keyboard.press('Escape'); await page.waitForTimeout(150);
await G(() => window.__game.menuTab('gear')); await page.waitForTimeout(150); await shot('05b-equipment');
await click('#tab-gear .gear [data-a=eq]');
results.loot = await G(() => ({ weapon: window.__game.player.weapon.name, rarity: window.__game.player.weapon.rarity, atkMul: window.__game.player.atkMul.toFixed(2) }));
await click('#btn-resume');
for (let i = 0; i < 9; i++) { await G(() => { window.__game.player.skillCd = {}; window.__game.player.skill = null; window.__game.player.postDelay = 0; }); await page.keyboard.press('KeyU'); await page.waitForTimeout(120); }
results.mastery = await G(() => ({ uses: window.__game.player.mastery.sweep, rank: window.__game.player.masteryRank('sweep') }));
const before = await G(() => { const g = window.__game; g.save('manual'); return { lv: g.player.level, boons: g.player.boons.length, relics: g.relicsFound, beacons: g.tier, x: g.player.pos.x.toFixed(1), weapon: g.player.weapon.name, mastery: g.player.mastery.sweep }; });

// reload -> continue
await page.reload(); await ready(); await page.waitForTimeout(400);
results.continueVisible = await G(() => !document.getElementById('btn-continue').hidden);
await click('#btn-continue'); await page.waitForTimeout(600);
const after = await G(() => { const g = window.__game; return { lv: g.player.level, boons: g.player.boons.length, relics: g.relicsFound, beacons: g.tier, x: g.player.pos.x.toFixed(1), weapon: g.player.weapon.name, mastery: g.player.mastery.sweep, name: g.player.name, state: g.state }; });
results.saveLoad = { before, after, match: before.lv === after.lv && before.boons === after.boons && before.relics === after.relics && before.beacons === after.beacons && before.weapon === after.weapon && before.mastery === after.mastery };

// boss -> victory -> ascend
await G(() => { const g = window.__game; g.world.beacons.forEach((b, i) => g.world.lightBeacon(i)); g.player.pos.set(0, 5, 14); g.player.hp = 9999; g.player.maxHp = 9999; });
await page.waitForFunction(() => window.__game.boss && window.__game.boss.state !== 'spawn', null, { timeout: 60000 });
await shot('06-boss');
await G(() => { const g = window.__game, b = g.boss; b.hp = b.maxHp * 0.5; });
await page.waitForTimeout(200); await shot('06b-bossbar');
await G(() => { const g = window.__game, b = g.boss; b.takeHit(b.hp + 1, { x: 0, z: 1 }, 0); });
await page.waitForFunction(() => !!window.__game.gate, null, { timeout: 60000 });
await G(() => { const g = window.__game; g.player.pos.set(6, g.world.height(6, 6), 6); });
await page.waitForTimeout(800); await shot('06c-gate');
// gate persists across save/reload
await page.reload(); await ready(); await click('#btn-continue'); await page.waitForTimeout(500);
results.gateAfterReload = await G(() => ({ cleared: window.__game.cleared, gate: !!window.__game.gate, boss: !!window.__game.boss }));
await page.waitForTimeout(1200);
await G(() => { const g = window.__game; g.player.pos.set(0, g.world.altarY, 0.5); });
await page.waitForFunction(() => window.__game.state === 'victory', null, { timeout: 60000 });
await page.waitForTimeout(300); await shot('07-victory');
await click('#btn-again'); await page.waitForTimeout(1500); await shot('08-floor2');
results.floor2 = await G(() => ({ floor: window.__game.floor, theme: window.__game.world.theme.name, lit: window.__game.tier, ally: window.__game.ally.active }));
// the ally should fight on its own: spawn a husk next to it and let time pass without the hero attacking
await G(() => { const g = window.__game, a = g.ally.body.pos; g.player.invuln = 999; g.allyTest = g.spawnEnemy('husk', a.x + 2, a.z + 2); });
await page.waitForFunction(() => { const e = window.__game.allyTest; return e.dead || e.hp < e.maxHp; }, null, { timeout: 60000 });
await shot('08b-ally');
await G(() => { const g = window.__game, p = g.player.pos; g.player.invuln = 0; g.player.hp = g.player.maxHp = 99999; ['rime', 'imp', 'thorn', 'star'].forEach((t, i) => g.spawnEnemy(t, p.x + 6 * Math.cos(i * 1.6), p.z + 6 * Math.sin(i * 1.6), { noSpecial: true })); });
await page.waitForFunction(() => window.__game.enemies.filter((e) => ['rime', 'imp', 'thorn', 'star'].includes(e.type)).every((e) => e.state !== 'spawn'), null, { timeout: 60000 });
await page.waitForTimeout(6000);
await shot('08c-specials');
results.specials = await G(() => { const g = window.__game; return { types: g.enemies.filter((e) => !e.dead).map((e) => e.type).join(','), props: g.props.length, hurt: g.player.hp < g.player.maxHp, slow: g.player.slowT > 0 || g.player.rootT > 0 }; });
results.allyFights = await G(() => ({ enemyHp: window.__game.allyTest.hp, max: window.__game.allyTest.maxHp }));
await page.reload(); await ready();
await click('#btn-continue'); await page.waitForTimeout(500);
results.floor2AfterReload = await G(() => ({ floor: window.__game.floor, level: window.__game.player.level }));
// achievements + records tab
results.ach = await G(() => Object.keys(window.__game.ach.got));
await page.keyboard.press('Escape'); await G(() => window.__game.menuTab('records')); await page.waitForTimeout(200); await shot('09-records');
await click('#btn-resume');
// save code: export slot 1, import into slot 3, load it
await G(() => { window.__game.save('manual'); window.__game.toTitle(); });
await click('#btn-start'); await page.waitForTimeout(200);
await click('#slot-list .slot:nth-child(2) [data-a=exp]');
const code = await G(() => document.getElementById('code-text').value);
await shot('10-export');
await click('#code-close'); await click('#btn-import');
await G((c) => { document.getElementById('code-text').value = c; }, code);
await click('#code-actions [data-slot="2"]'); await page.waitForTimeout(200);
await click('#slot-list .slot:nth-child(3) [data-a=load]'); await page.waitForTimeout(500);
results.importCode = await G((c) => ({ codeLen: c.length, prefix: c.slice(0, 7), slot: window.__game.slot, floor: window.__game.floor, name: window.__game.player.name }), code);
// bad code is rejected
// game over -> continue from save
await G(() => { const g = window.__game; g.player.invuln = 0; g.player.revive = 0; g.player.dashT = 0; g.hurtPlayer(1e7, g.player.pos.clone().add({ x: 1, y: 0, z: 0 })); });
await page.waitForFunction(() => window.__game.state === 'gameover', null, { timeout: 60000 });
await click('#btn-retry'); await page.waitForTimeout(400);
results.afterDeath = await G(() => ({ state: window.__game.state, floor: window.__game.floor, hp: window.__game.player.hp > 0 }));

console.log(JSON.stringify({ results, errors }, null, 1));
await browser.close();
process.exit(errors.length ? 1 : 0);
