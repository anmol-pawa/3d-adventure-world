# Emberfall

A 3D action-adventure game built for iPhone (tuned for the iPhone 17 Pro; it also runs on other modern phones and on desktop).

The Hollow, creatures of living obsidian, have smothered the island's flames. You play a hooded wanderer with an ember blade. Relight the three beacons, survive the trials at each one, then return to the central altar to face **the Warden**.

## Features
- **3D world.** A procedurally generated, flat-shaded low-poly island with mountains, a forest, shoreline water with animated waves and foam, a dusk sky with a sun glow and stars, and drifting embers.
- **Rendering.** Three.js (WebGL2) with dynamic soft shadows, ACES tone mapping, HDR bloom and 4× MSAA. Trees and pillars between the camera and the hero fade out with a dither.
- **Combat.**
  - A 3-hit sword combo with a lunge and aim assist, and a glowing sword trail.
  - Hit-stop, screen shake, crits, and parrying projectiles by swinging at them.
  - A dash with invulnerability frames, a jump, and **Ember Nova**, an area attack charged by hits and ember shards.
- **Enemies.** Husks (melee), Brutes (heavy ground slams), Wisps (ranged orbs), and the **Warden** boss. The Warden has 2 phases with slams, sweeps, orb barrages, charges, add summons and expanding shockwave rings you have to jump over.
- **Progression.** Each beacon is a 3-wave trial. Every beacon you light grants +15% damage and +15 max HP, and the world gets more dangerous. Roaming Hollow patrol the island between trials.
- **HUD.** HP and ember bars, beacon pips, an objective line, a waypoint marker, a minimap that rotates with the camera, a combo counter, a boss bar and floating damage numbers.
- **Audio.** Fully synthesized with WebAudio, so there are no asset files: sound effects plus a generative score whose combat pulse rises with the number of nearby threats.
- **Touch-first controls.** A floating left joystick, right-side drag to orbit the camera, tap to strike, and dedicated buttons. Keyboard and mouse also work.
- **iPhone details.** Safe-area insets for the Dynamic Island and home indicator, `viewport-fit=cover`, Add to Home Screen full-screen support, and a Graphics option (High / Battery).

## Controls
| Touch | Keyboard | Action |
|---|---|---|
| Left thumb drag | WASD / arrows | Move |
| Right side drag | Mouse drag, Q / R | Orbit camera |
| ⚔ or tap the right side | J / click | Attack (3-hit combo) |
| » | K / Shift | Dash (invulnerable) |
| ⤒ | Space | Jump |
| ✹ (when glowing) | E / L | Ember Nova |
| ❚❚ | Esc / P | Pause |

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
