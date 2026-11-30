// Balance model: simulates expected hero vs Hollow numbers floor by floor using src/balance.js.
// Usage: node scripts/balance.mjs   (targets: huskHits ~2-3, bossSec 30-45, bruteHitPct 15-25)
import { BAL } from '../src/balance.js';
const ENEMY = { husk: { hp: 45, dmg: 10, exp: 20 }, brute: { hp: 160, dmg: 22, exp: 60 }, wisp: { hp: 32, dmg: 12, exp: 26 }, warden: { hp: 2200, dmg: 28, exp: 600 } };
const COMBO_DPS = (18 + 20 + 38) / (0.3 + 0.3 + 0.42 + 0.2);
let lv = 1, exp = 0, dmgMul = 1, maxHp = 100, weaponAtk = 0;
const rows = [];
for (let floor = 1; floor <= 8; floor++) {
  const enemyHp = (t, tier) => ENEMY[t].hp * (1 + tier * 0.35) * BAL.enemyHp(floor);
  const enemyDmg = (t, tier) => ENEMY[t].dmg * (1 + tier * 0.2) * BAL.enemyDmg(floor);
  const expOf = (t, tier) => ENEMY[t].exp * BAL.enemyExp(floor) * (1 + tier * 0.25);
  const s = { lv, dps: COMBO_DPS * dmgMul * (1 + weaponAtk / 100) * 1.12, hp: maxHp };
  let gained = 0;
  for (let tier = 0; tier < 3; tier++) for (let w = 0; w < 3; w++)
    gained += (3 + w + tier) * expOf('husk', tier) + ((w > 0 ? 1 : 0) + tier) * expOf('wisp', tier) + ((w === 2 ? 1 : 0) + (tier >= 1 && w >= 1 ? 1 : 0)) * expOf('brute', tier);
  gained += 20 * expOf('husk', 1) + expOf('warden', 0);
  exp += gained;
  while (exp >= BAL.expToNext(lv)) { exp -= BAL.expToNext(lv); lv++; maxHp += BAL.levelHp; dmgMul += BAL.levelDmg; }
  dmgMul += 0.45 + 0.25; maxHp += 45 + 15;
  weaponAtk = Math.round((6 + floor * 7) * 1.5);
  rows.push({ floor, startLv: s.lv, endLv: lv, heroDps: Math.round(s.dps), heroHp: s.hp,
    huskHits: (enemyHp('husk', 1) / (s.dps / 2.6)).toFixed(1), bruteSec: (enemyHp('brute', 1) / s.dps).toFixed(1),
    bossSec: Math.round(enemyHp('warden', 0) / s.dps), bruteHitPct: Math.round(enemyDmg('brute', 1) / s.hp * 100), bossHitPct: Math.round(enemyDmg('warden', 0) / s.hp * 100) });
}
console.table(rows);
