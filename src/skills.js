// Sword Skills: named special techniques with a glowing blade, cooldown and a short post-motion delay.
// Unlocked by character level; two can be equipped at once.
export const SKILLS = {
  sweep: {
    id: 'sweep', name: 'Horizon Sweep', unlock: 1, cd: 5, color: 0x40e0ff, dur: 0.55, delay: 0.25, pose: 'spin',
    desc: 'A full-circle slash that hits everything around you.',
    hits: [{ t: 0.28, dmg: 42, range: 3.9, arc: 6.3, kb: 11 }],
  },
  arc: {
    id: 'arc', name: 'Rising Arc', unlock: 3, cd: 6, color: 0x60ff90, dur: 0.5, delay: 0.3, pose: 'rise', lunge: 7,
    desc: 'An upward cut that stuns its target.',
    hits: [{ t: 0.22, dmg: 64, range: 3.4, arc: 2.0, kb: 4, stun: 1.4 }],
  },
  lance: {
    id: 'lance', name: "Lancer's Rush", unlock: 5, cd: 7, color: 0xc070ff, dur: 0.5, delay: 0.3, pose: 'thrust', dash: 28, dashT: 0.3,
    desc: 'A piercing charge through every foe in a line. Invulnerable while dashing.',
    hits: [0.08, 0.16, 0.24, 0.32].map((t) => ({ t, dmg: 26, range: 2.8, arc: 3.2, kb: 3 })),
  },
  cascade: {
    id: 'cascade', name: 'Ember Cascade', unlock: 8, cd: 12, color: 0xffd040, dur: 1.25, delay: 0.4, pose: 'flurry',
    desc: 'Six lightning strikes, then a finishing blow.',
    hits: [0.1, 0.24, 0.38, 0.52, 0.66, 0.8].map((t) => ({ t, dmg: 20, range: 3.2, arc: 2.6, kb: 1 })).concat([{ t: 1.02, dmg: 70, range: 3.6, arc: 2.6, kb: 14, slam: true }]),
  },
  tempest: {
    id: 'tempest', name: 'Twin Tempest', unlock: 1, requires: 'dual', cd: 16, color: 0x9ad8ff, dur: 1.5, delay: 0.5, pose: 'flurry',
    desc: 'Dual blades only: a ten-strike storm ending in a cross-slash.',
    hits: [0.08, 0.18, 0.28, 0.38, 0.48, 0.58, 0.68, 0.78, 0.88, 0.98].map((t) => ({ t, dmg: 17, range: 3.3, arc: 3.0, kb: 1 })).concat([{ t: 1.25, dmg: 80, range: 3.8, arc: 3.0, kb: 16, slam: true }]),
  },
  // Seren only (not in SKILL_ORDER, so it never shows in the hero's menu)
  tidal: {
    id: 'tidal', name: 'Tidal Lance', unlock: 1, cd: 22, color: 0x40f0ff, dur: 0.55, delay: 0.3, pose: 'thrust', dash: 30, dashT: 0.3,
    desc: 'Seren lunges to the rescue when her partner is in danger.',
    hits: [0.08, 0.16, 0.24, 0.32].map((t) => ({ t, dmg: 34, range: 3, arc: 3.4, kb: 9 })),
  },
};
export const SKILL_ORDER = ['sweep', 'arc', 'lance', 'cascade', 'tempest'];
export const unlockedSkills = (level, cls) => SKILL_ORDER.filter((id) => SKILLS[id].unlock <= level && (!SKILLS[id].requires || SKILLS[id].requires === cls));
