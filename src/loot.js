// Weapon loot: rarity-tiered blades with rolled stats. Saved per slot.
import { mulberry32 } from './noise.js';

export const RARITIES = [
  { id: 'common', name: 'Common', color: 0xc8c8d0, css: '#c8c8d0', mult: 1, weight: 60 },
  { id: 'rare', name: 'Rare', color: 0x40a0ff, css: '#40a0ff', mult: 1.5, weight: 28 },
  { id: 'epic', name: 'Epic', color: 0xb050ff, css: '#c070ff', mult: 2.1, weight: 10 },
  { id: 'legendary', name: 'Legendary', color: 0xffa020, css: '#ffb040', mult: 3, weight: 2 },
];
const PREFIX = {
  common: ['Iron', 'Worn', 'Steel', 'Traveler’s'],
  rare: ['Tempered', 'Keen', 'Frost-kissed', 'Gleaming'],
  epic: ['Duskforged', 'Stormcall', 'Ember-etched', 'Moonlit'],
  legendary: ['Sunbreaker', 'Nightfall', 'Aetherbrand', 'Starsong'],
};
const BASES = {
  sword: ['Blade', 'Sabre', 'Longsword', 'Edge', 'Fang', 'Brand'],
  rapier: ['Rapier', 'Estoc', 'Needle', 'Foil'],
  greatsword: ['Greatsword', 'Claymore', 'Cleaver', 'Warblade'],
  dual: ['Twinfangs', 'Gemini Edges', 'Paired Sabres', 'Mirrorblades'],
};
export const STARTER = { uid: 'starter', name: 'Ember Blade', rarity: 'common', atk: 0, crit: 0, cdr: 0, floor: 1, color: 0xff7a20, cls: 'sword' };
export const CLASS_NAMES = { sword: 'Sword', rapier: 'Rapier', greatsword: 'Greatsword', dual: 'Dual Blades' };

export const rarityOf = (w) => RARITIES.find((r) => r.id === w.rarity) || RARITIES[0];

export function rollWeapon(floor, { minRarity = 0, luck = 0, rarity = null } = {}) {
  const rand = mulberry32((Math.random() * 2 ** 31) | 0);
  const weights = RARITIES.map((r, i) => (i < minRarity ? 0 : r.weight * (i > 0 ? 1 + luck + floor * 0.15 : 1)));
  let x = rand() * weights.reduce((a, b) => a + b, 0), ri = 0;
  while (x > weights[ri]) { x -= weights[ri]; ri++; }
  if (rarity !== null) ri = rarity;
  const r = RARITIES[ri];
  const pick = (a) => a[Math.floor(rand() * a.length)];
  const atk = Math.round((6 + floor * 7) * r.mult * (0.8 + rand() * 0.4));
  // extra stats appear on rarer blades
  const crit = ri >= 1 ? Math.round((2 + rand() * 6) * (ri)) : 0;
  const cdr = ri >= 2 ? Math.round(4 + rand() * 8 * (ri - 1)) : 0;
  const colors = { common: 0xff8a40, rare: 0x40b0ff, epic: 0xc060ff, legendary: 0xffd040 };
  // dual blades are a late find: Floor 4+, Epic or better
  const roll = rand(), cls = (floor >= 4 && ri >= 2 && rand() < 0.35) ? 'dual' : roll < 0.5 ? 'sword' : roll < 0.75 ? 'rapier' : 'greatsword';
  return { uid: Date.now().toString(36) + Math.floor(rand() * 1e6).toString(36), name: `${pick(PREFIX[r.id])} ${pick(BASES[cls])}`, rarity: r.id, atk, crit, cdr: Math.min(30, cdr), floor, color: colors[r.id], cls };
}

export function dropChance(type) { return { husk: 0.05, wisp: 0.06, shard: 0.05, brute: 0.18, warden: 1 }[type] ?? 0.05; }
