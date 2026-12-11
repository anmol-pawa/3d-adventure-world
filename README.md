# Emberfall

A 3D action-adventure game built for iPhone (tuned for the iPhone 17 Pro; it also runs on other modern phones and on desktop).

The Hollow, creatures of living obsidian, have smothered the island's flames. You play a hooded wanderer with an ember blade. Relight the three beacons, survive the trials at each one, then return to the central altar to face **the Warden**.

## Features
- **3D world.** Procedurally generated low-poly floating islands across 6 themed floors (Emberfall Isle, Frostveil Reach, Verdant Hollow, Ashen Caldera, Starfall Steppe, Tidewrack Shoals), cycling with rising difficulty.
- **Rendering.** Dynamic soft shadows, HDR bloom, ACES tone mapping, MSAA, a sun lens flare, wind-swayed grass and trees, animated water, and a sky that brightens as you relight the beacons. Trees and pillars between the camera and the hero fade out with a dither.
- **Combat.**
  - A 3-hit combo with aim assist and lock-on, plus dash, jump and Ember Nova.
  - Perfect Evade: dashing through an attack slows the world for a moment.
  - Swinging at projectiles parries them, and hits feel heavy (hit-stop, screen shake).
- **Sword Skills.** Inspired by SAO, with original names: Horizon Sweep, Rising Arc, Lancer's Rush and Ember Cascade.
  - Each has a glowing blade, a cooldown and a short recovery pause afterwards.
  - Skills unlock by level, and you equip two at a time.
  - Mastery stars rise with use (up to 5), adding damage and cutting the cooldown.
- **Progression.**
  - Character levels and EXP. Enemies show name, level and HP plates.
  - 9 Ember Boons to choose from, plus 6 hidden relics per floor.
  - Weapon loot in 4 rarities (attack, crit and skill-cooldown rolls), equipped from the menu.
  - Gold, and a merchant in each floor's safe zone selling potions and upgrades.
- **Floors.** Each floor has 3 beacon trials, then a named floor boss with 3 stacked HP bars and a signature attack. Beating it opens a gate to the next floor.
- **Enemies.** Husks, Brutes, Wisps and Shardlings everywhere, plus one special per floor:
  - Rime Stalker (slows you)
  - Thornling (root spikes)
  - Cinder Imp (fire trail)
  - Star Wisp (blinks away)
- **Companion.** From Floor 2, the AI ally Seren fights beside you. Hitting an enemy your partner just struck is a SWITCH for +50% damage.
- **Saves.**
  - 3 named save slots with autosave at checkpoints, when the app goes to the background, and periodically when it's calm.
  - Continue from the title screen, or from your last save after dying.
  - Portable `EMBER1:` save codes for moving a save to another device.
  - Optional **Iron Oath** one-life slots, with a Hall of the Fallen on the title screen.
- **Extras.** 15 achievements, a status menu (Status / Sword Skills / Equipment / Records / Settings) and a **Daily Trial** with a date-seeded island and a daily modifier.
- **Audio.** Fully synthesized with WebAudio: sound effects plus a generative score that builds with combat.
- **Input.** Touch (floating joystick, camera drag, two-finger swipe down for the menu), keyboard and mouse, and **game controllers** (Xbox, PlayStation, MFi).
- **iPhone.** Safe-area insets, 120 Hz ProMotion in the native app, Taptic haptics, adaptive resolution, and accessibility options (reduce motion, large text, high-contrast warnings).

## Controls
| Touch | Keyboard | Action |
|---|---|---|
| Left thumb drag | WASD / arrows | Move |
| Right side drag | Mouse drag, Q / R | Orbit camera |
| ⚔ or tap the right side | J / click | Attack (3-hit combo) |
| » | K / Shift | Dash (invulnerable) |
| ⤒ | Space | Jump |
| ✹ (when glowing) | E / L | Ember Nova |
| Sword Skill 1 / 2 | U / I | Sword Skills |
| ⌖ | T | Lock on |
| ✚ | H | Drink a healing draught |
| Trade button | F | Talk to the merchant |
| Two-finger swipe down / ❚❚ | Esc / P / Tab | Menu |

## Run it
```bash
npm install
npm run dev        # http://localhost:5173. Open from your iPhone on the same Wi-Fi via the Network URL
npm run build      # static site in dist/, deployable to any HTTPS host
npm run smoke      # headless iPhone-emulated smoke test (needs `npm run preview` running)
npm run artifact   # single-file build used for the claude.ai artifact
```
On iPhone, open the hosted URL in Safari, tap **Share → Add to Home Screen**, and launch it from the home screen to play full-screen in landscape.

## Native iPhone app (App Store / TestFlight)
The `ios/` folder holds a Capacitor Xcode project that wraps the game in a native app. It is landscape-only, full-screen with no status bar, and has 120 Hz ProMotion enabled (`CADisableMinimumFrameDurationOnPhone`). It includes the app icon and a launch screen.

On a Mac with Xcode 16 or later:
```bash
npm install
npm run ios        # builds the web game and copies it into ios/App/App/public
npm run ios:open   # opens Xcode
```
In Xcode, select the **App** target. Under **Signing & Capabilities**, pick your team and change the bundle id (`com.emberfall.game`) to one you own. Then plug in the iPhone 17 Pro and press **Run**. For TestFlight, use **Product → Archive → Distribute App**.

## Code map
- `src/main.js`: game loop, states, progression (trials, spawns, boss), camera, HUD, minimap
- `src/world.js`: terrain generation, sky, water, foliage, altar, beacons, collisions
- `src/player.js`: hero model, animation, movement, combo, dash, sword trail
- `src/enemies.js`: enemy models and AI, including the Warden boss
- `src/fx.js`: pooled GPU particles, shockwaves, damage numbers
- `src/input.js`: touch joystick, camera drag and buttons, plus keyboard and mouse
- `src/audio.js`: synthesized sound effects and generative music
- `src/occlusion.js`: dithered see-through for props blocking the camera
