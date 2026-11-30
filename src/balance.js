// Single source of truth for progression curves (used by the game and scripts/balance.mjs).
export const BAL = {
  enemyHp: (floor) => Math.pow(1 + 0.6 * (floor - 1), 1.55),   // enemy HP multiplier per floor
  enemyDmg: (floor) => Math.pow(1 + 0.42 * (floor - 1), 1.35), // enemy damage multiplier per floor
  enemyExp: (floor) => 1 + (floor - 1) * 0.5,
  expToNext: (lv) => Math.round(80 + lv * 55 + lv * lv * 7),
  levelHp: 8, levelDmg: 0.04,
};
