// Ember Boons: pick 1 of 3 after each beacon. Each boon mutates player stats.
export const BOONS = [
  { id: 'blade', name: 'Searing Blade', icon: '🗡', desc: '+25% damage', apply: (p) => { p.damageMul += 0.25; } },
  { id: 'heart', name: 'Ember Heart', icon: '♥', desc: '+30 max HP and full heal', apply: (p) => { p.maxHp += 30; p.hp = p.maxHp; } },
  { id: 'fleet', name: 'Fleet Step', icon: '»', desc: '+15% speed, dash recharges 35% faster', apply: (p) => { p.speedMul += 0.15; p.dashCdMul *= 0.65; } },
  { id: 'kindle', name: 'Kindling', icon: '✹', desc: 'Ember Nova charges 60% faster', apply: (p) => { p.emberMul += 0.6; } },
  { id: 'leech', name: 'Hungry Flame', icon: '✚', desc: 'Heal 2 HP with every hit', apply: (p) => { p.lifesteal += 2; } },
  { id: 'phoenix', name: 'Phoenix Ash', icon: '☀', desc: 'Once, rise again at half HP when you fall', apply: (p) => { p.revive += 1; }, once: true },
  { id: 'wave', name: 'Flame Wave', icon: '〰', desc: 'Your 3rd combo strike sends a wave of fire forward', apply: (p) => { p.flameWave += 1; } },
  { id: 'ward', name: 'Ember Ward', icon: '⛨', desc: 'Take 20% less damage', apply: (p) => { p.armor = Math.min(0.6, p.armor + 0.2); } },
  { id: 'ignite', name: 'Wildfire', icon: '🔥', desc: 'Strikes set the Hollow ablaze (damage over time)', apply: (p) => { p.ignite += 1; } },
];

export function rollBoons(taken, n = 3) {
  const pool = BOONS.filter((b) => !(b.once && taken.includes(b.id)));
  const out = [];
  while (out.length < n && pool.length) out.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  return out;
}
