// Merchant side quests: hunting contracts and lost satchels. Up to 3 per floor.
const HUNT_NAMES = { husk: 'Hollow Husks', wisp: 'Gloom Wisps', brute: 'Obsidian Brutes', shard: 'Shardlings', rime: 'Rime Stalkers', thorn: 'Thornlings', imp: 'Cinder Imps', star: 'Star Wisps', lurker: 'Brine Lurkers', guard: 'Bulwark Husks' };

export function makeQuest(game, n) {
  const floor = game.floor, sp = game.world.theme.special;
  const reward = { gold: Math.round((120 + n * 60) * (1 + (floor - 1) * 0.5)), exp: Math.round((80 + n * 40) * (1 + (floor - 1) * 0.6)) };
  if (n % 2 === 1) {
    // lost satchel somewhere on the island
    const r = game.world.rand;
    let x = 0, z = 0;
    for (let i = 0; i < 200; i++) {
      const a = r() * Math.PI * 2, d = 35 + r() * 70;
      x = Math.cos(a) * d; z = Math.sin(a) * d;
      if (game.world.height(x, z) > 2 && game.world.height(x, z) < 14) break;
    }
    return { kind: 'fetch', title: 'A lost satchel', desc: 'A courier dropped their satchel somewhere on the island. Bring it back to the merchant.', x, z, need: 1, have: 0, reward };
  }
  const pool = ['husk', 'wisp', sp || 'shard', 'brute'];
  const type = pool[(n + floor) % pool.length];
  // floor specials only come from the husk/wisp share of spawns, so cap their contracts (~24 appear per floor)
  const need = type === 'brute' ? 3 : type === sp ? Math.min(6 + floor, 10) : 6 + floor;
  return { kind: 'hunt', type, title: `Cull the ${HUNT_NAMES[type]}`, desc: `Slay ${need} ${HUNT_NAMES[type]} and report back.`, need, have: 0, reward };
}

export function questLine(q) {
  if (!q) return '';
  if (q.have >= q.need) return `✦ ${q.title}: done! Return to the merchant`;
  return q.kind === 'hunt' ? `✦ ${q.title} ${q.have}/${q.need}` : `✦ ${q.title}: search the island (green ◆ on the map)`;
}
