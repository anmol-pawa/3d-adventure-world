// The merchant's wares. Prices scale with the floor and with how many you've already bought.
import { rollWeapon } from './loot.js';

export const SHOP = [
  { id: 'potion', name: 'Healing Draught', desc: 'Restores 50% HP. Carry up to 5. Quick-use with the ✚ button (H).', icon: '✚', price: (g) => 40 + g.floor * 20,
    can: (g) => g.player.potions < 5, buy: (g) => { g.player.potions++; } },
  { id: 'tonic', name: 'Ember Tonic', desc: 'Fills the Ember Nova meter right away.', icon: '✹', price: (g) => 60 + g.floor * 20,
    can: (g) => g.player.ember < g.player.maxEmber, buy: (g) => { g.player.ember = g.player.maxEmber; } },
  { id: 'whet', name: 'Whetstone', desc: 'Permanently +4% attack.', icon: '⚒', price: (g) => Math.round(150 * Math.pow(1.45, g.player.upgrades.whet || 0)),
    can: () => true, buy: (g) => { g.player.damageMul += 0.04; g.player.upgrades.whet = (g.player.upgrades.whet || 0) + 1; } },
  { id: 'charm', name: 'Vital Charm', desc: 'Permanently +15 max HP.', icon: '♥', price: (g) => Math.round(120 * Math.pow(1.45, g.player.upgrades.charm || 0)),
    can: () => true, buy: (g) => { g.player.maxHp += 15; g.player.hp += 15; g.player.upgrades.charm = (g.player.upgrades.charm || 0) + 1; } },
  { id: 'blade', name: 'Smith’s Commission', desc: 'A freshly forged blade for this floor, Rare or better.', icon: '⚔', price: (g) => 350 * g.floor,
    can: (g) => g.player.inventory.length < 12, buy: (g) => { const w = rollWeapon(g.floor, { minRarity: 1, luck: 0.5 }); g.player.inventory.push(w); g.lootToast(w); } },
];
