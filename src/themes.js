// Visual themes for each floor of the ascent. Floors cycle through these with rising difficulty.
export const THEMES = [
  {
    name: 'Emberfall Isle', lore: 'The first floor of the drifting archipelago. Its beacons once burned so bright that sailors steered by them. Now the Hollow sleep in their ashes.',
    palettes: [
      { top: 0x1b1440, mid: 0x8a3a6a, horizon: 0xff9a5a, fog: 0x9a4f6a, density: 0.0062, hemi: 0.9, sun: 2.6 },
      { top: 0x3a5aa8, mid: 0xd98a8a, horizon: 0xffd8a0, fog: 0xd8a090, density: 0.0042, hemi: 1.25, sun: 3.2 },
    ],
    sunColor: 0xffb070, ground: { sand: 0xe0b080, grassA: 0x4f8a3c, grassB: 0x7aa83f, dry: 0xb08a48, rock: 0x6e5a66, snow: 0xf4eef8 },
    pine: [0x5a3a2a, 0x2f6a3a, 0x3a7c40, 0x4a8c48], round: [0x4a3024, 0xd9733a], grass: 0x8fbf4a, water: 0x3b6e9a, motes: 0xffa060,
  },
  {
    name: 'Frostveil Reach', weather: 'snow', special: 'rime', lore: 'Snow that never melts and a wind that whispers names. The Rimebound Sentinel guards the way up, and it has never been asked to step aside.',
    palettes: [
      { top: 0x0c1430, mid: 0x3a4a8a, horizon: 0x9ab0ff, fog: 0x5a6a9a, density: 0.0068, hemi: 0.85, sun: 2.2 },
      { top: 0x4a7ad0, mid: 0xa8c8f0, horizon: 0xfff0e0, fog: 0xb8cce8, density: 0.0045, hemi: 1.3, sun: 3.0 },
    ],
    sunColor: 0xcfe0ff, ground: { sand: 0xc8d0e0, grassA: 0xdce8f4, grassB: 0xb8cce0, dry: 0x8aa0b8, rock: 0x5a6680, snow: 0xffffff },
    pine: [0x3a3040, 0x1f4a4a, 0x2a5a5a, 0x3a6a6a], round: [0x3a3040, 0xa8d8ff], grass: 0xc0d8e8, water: 0x2a4a7a, motes: 0xcfe8ff,
  },
  {
    name: 'Verdant Hollow', weather: 'petals', special: 'thorn', lore: 'A forest grown over a fallen city. Every blossom is beautiful, and some of them are watching you.',
    palettes: [
      { top: 0x0a2020, mid: 0x2a6a5a, horizon: 0xd0e070, fog: 0x3a6a50, density: 0.0072, hemi: 0.9, sun: 2.4 },
      { top: 0x2a8ab0, mid: 0x9ad0a0, horizon: 0xfff0a0, fog: 0x9ac8a0, density: 0.0046, hemi: 1.3, sun: 3.2 },
    ],
    sunColor: 0xfff0a0, ground: { sand: 0xd8c890, grassA: 0x2f7a2c, grassB: 0x5aa83a, dry: 0x6a8a30, rock: 0x4a5a50, snow: 0xe8f0d8 },
    pine: [0x4a3020, 0x1a5a2a, 0x2a6a30, 0x3a7a38], round: [0x4a3020, 0xe060a8], grass: 0x6acf4a, water: 0x2a7a7a, motes: 0xc0ff80,
  },
  {
    name: 'Ashen Caldera', weather: 'ash', special: 'imp', lore: 'The island sits on a sleeping volcano. Its fire is older than the beacons, and the Cinder Tyrant wants it back.',
    palettes: [
      { top: 0x140808, mid: 0x5a1a1a, horizon: 0xff5a20, fog: 0x4a2020, density: 0.0075, hemi: 0.8, sun: 2.4 },
      { top: 0x4a3a6a, mid: 0xc06a5a, horizon: 0xffc080, fog: 0xa87060, density: 0.0048, hemi: 1.2, sun: 3.0 },
    ],
    sunColor: 0xff9050, ground: { sand: 0x5a4a48, grassA: 0x4a4040, grassB: 0x6a5048, dry: 0x8a3a20, rock: 0x2a2228, snow: 0xff8040 },
    pine: [0x2a1a1a, 0x3a2a2a, 0x4a3030, 0x5a3a3a], round: [0x2a1a1a, 0xff4a2a], grass: 0x7a5a40, water: 0x5a2a2a, motes: 0xff6a30,
  },
  {
    name: 'Starfall Steppe', weather: 'stars', special: 'star', lore: 'The highest plain anyone has charted. The stars fall so close here that you can hear them land.',
    palettes: [
      { top: 0x060818, mid: 0x2a1a5a, horizon: 0xc060ff, fog: 0x3a2a6a, density: 0.0064, hemi: 0.85, sun: 2.2 },
      { top: 0x2a3a90, mid: 0x9a7ad0, horizon: 0xffc0f0, fog: 0xa890d0, density: 0.0044, hemi: 1.25, sun: 3.0 },
    ],
    sunColor: 0xe0b0ff, ground: { sand: 0xc0a8d0, grassA: 0x5a6aa0, grassB: 0x7a80c0, dry: 0x9a70b0, rock: 0x3a3060, snow: 0xf0e8ff },
    pine: [0x2a2040, 0x3a3a7a, 0x4a4a8a, 0x5a5a9a], round: [0x2a2040, 0x60e0ff], grass: 0x8a90e0, water: 0x2a2a6a, motes: 0xd0a0ff,
  },
  {
    name: 'Tidewrack Shoals', lagoons: true, weather: 'bubbles', special: 'lurker', lore: 'A drowned city that the sea gave back. Coral grows over the old beacon stones, and something under the sand is listening.',
    palettes: [
      { top: 0x041a24, mid: 0x0c4a5a, horizon: 0x40d0c0, fog: 0x10505a, density: 0.0072, hemi: 0.85, sun: 2.2 },
      { top: 0x1a70a0, mid: 0x60c8c8, horizon: 0xfff0c0, fog: 0x80c8c0, density: 0.0046, hemi: 1.3, sun: 3.0 },
    ],
    sunColor: 0xc0fff0, ground: { sand: 0xe8d8a8, grassA: 0x3a8a7a, grassB: 0x5ab0a0, dry: 0xd08a70, rock: 0x406070, snow: 0xf0fff8 },
    pine: [0x3a4a50, 0x2a7a6a, 0x3a8a7a, 0x4a9a8a], round: [0x5a3a40, 0xff7a8a], grass: 0x60c0a8, water: 0x1a7a8a, motes: 0x90fff0,
  },
];
export const themeFor = (floor) => THEMES[(floor - 1) % THEMES.length];
