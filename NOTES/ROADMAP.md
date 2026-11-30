# Roadmap (auto-resume reads this; check items off as they land)

## Done
- [x] Core game: world, hero, combat, enemy types, beacon trials, boss, HUD, audio
- [x] Camera occlusion dither, lunge/aim assist, adaptive resolution
- [x] PWA (icons, manifest, offline SW) + native iOS Capacitor project
- [x] Ember Boons, flame wave, wildfire, relics, sky restoration, tutorial hints
- [x] Shardlings, boss phase 3 meteor storm, settings (camera speed, invert Y, left-handed)
- [x] Save slots (3, named): autosave on beacon/boon/relic/level/ascend/background + every 30 s when calm; Continue on title; continue-from-save after death
- [x] MMO-style progression (inspired by SAO, original content): levels + EXP, enemy nameplates with Lv/HP, Sword Skills (Horizon Sweep, Rising Arc, Lancer's Rush, Ember Cascade) with cooldowns + post-motion delay, 2 equip slots
- [x] Floor ascent: 5 themed floors cycling with rising difficulty, each with its own named floor boss
- [x] Status menu (Status / Sword Skills / Settings, Save, Save & quit) — opens with two-finger swipe down

## Next (in priority order)
- [x] Skill mastery: skills rank up every 8 uses (max ★5): +8% dmg, −6% cooldown per rank
- [x] Weapon loot (Common/Rare/Epic/Legendary; ATK, crit, skill-CD rolls), light-beam drops, Equipment tab with stat compare, 12-slot bag, saved per slot
- [x] Floor boss: 3 stacked HP bars (×3/×2/×1) + floor gate portal at the altar (persists in saves)
- [x] Companion ally Seren from Floor 2: AI fights, dodges telegraphs, revives after 12 s; SWITCH bonus (+50%) for alternating hits; enemies target either
- [x] Safe-zone altar plaza on every floor (enemies kept out) with a merchant: potions, ember tonic, whetstone/charm upgrades, smith blades; gold from kills + scrapping; quick-use potion button
- [x] Wind sway for grass + trees (vertex shader, instanced)
- [x] Game controller support (Gamepad API: Xbox/PlayStation/MFi), touch buttons auto-hide
- [x] Native haptics via @capacitor/haptics (Taptic Engine), toggle in Settings
- [x] Lighting/juice pass: sun lens flare (procedural textures), footstep dust, water splashes
- [x] Lock-on (T / ⌖ button): reticle, camera framing, aim + skills target the lock, auto-advance on kill
- [x] 14 achievements per slot with unlock toasts + Records tab
- [x] Save codes: export a slot as EMBER1: code (copy), import into any slot on another device
- [x] Floor-specific enemies: Rime Stalker (slows), Thornling (burrows, root spikes), Cinder Imp (fire trail), Star Wisp (blinks); SLOWED/ROOTED status
- [x] Floor boss signatures: Frost Breath (slow cone), Bramble Chase (root spikes), Eruption (fire field + meteors), Starfall Blink (teleport + star ring); boss tinted per floor
- [x] Floor briefing lore card on arrival (+ Seren intro on Floor 2)
- [x] Perfect Evade: dash through an attack → 1.4 s world slow-mo, +20 ember, achievement
- [ ] Balance pass (needs real-device playtesting): HP/damage curves, drop rates, EXP pacing
- [x] Perf: merged static character meshes per material → busy-scene draw calls −42% (932→544 over 2 frames)
- [x] Accessibility: reduce motion (defaults to iOS setting), large text, high-contrast striped telegraphs
- [x] Iron Oath one-life slots: +50% gold/drops, save deleted on death, Hall of the Fallen on title
- [x] Daily Trial: date-seeded island + floor theme + modifier (Glass Cannon / Swarm / Kindled / Ironhide), preset Lv10 hero, per-day best score
- [x] Weapon classes: Sword (balanced), Rapier (fast thrusts, +10% crit), Greatsword (slow, wide, heavy) — blade shape + combo poses per class
- [x] Dual Blades class (Floor 4+, Epic+): off-hand blade, mirrored combo, exclusive Twin Tempest skill (11 hits), achievement
- [x] Per-floor music moods (chord progression, pad brightness, sparkle octave)
- [x] Merchant side quests (3 per floor): hunting contracts + lost satchel fetch, gold + EXP rewards, saved per slot
- [x] Photo mode: frozen world, hidden HUD, orbit + zoom camera
- [x] Native app mirrors saves to Capacitor Preferences (UserDefaults, never evicted) and restores at launch — needs on-device verification
- [ ] Weather per floor: snowfall (Frostveil), drifting petals (Verdant), ash + embers (Ashen), shooting stars (Starfall)
- [ ] Forge at the merchant: fuse 3 weapons of one rarity into one of the next rarity
- [ ] Bestiary tab in Records: enemies met/slain, lore line, weaknesses
- [ ] Boss Rush mode (unlocked after Floor 5): fight all floor bosses back to back
- [ ] Frame-rate option (60 / 120) and a battery-saver particle cap
- [ ] Seren banter lines (floor arrival, low HP, boss phase) and a Seren-specific Sword Skill
