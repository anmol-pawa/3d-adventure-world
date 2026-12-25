import * as THREE from 'three';
import { createNoise2D, fbm, mulberry32, smoothstep, lerp } from './noise.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeOccluder, makeWindy, occluderUniforms } from './occlusion.js';

export const WORLD_SIZE = 340;
export const ISLAND_R = 150;

import { themeFor, THEMES } from './themes.js';
import { Lensflare, LensflareElement } from 'three/addons/objects/Lensflare.js';

// Beacon sites on a ring around the central altar; rotated per floor
function beaconSites(rand) {
  const rot = rand() * Math.PI * 2;
  return [
    { name: 'Beacon of Dawn', angle: -Math.PI / 2 + 0.3 + rot, dist: 76 + rand() * 10 },
    { name: 'Beacon of Tides', angle: Math.PI / 2 + 1.9 + rot, dist: 80 + rand() * 12 },
    { name: 'Beacon of Embers', angle: Math.PI * 0.15 + 0.4 + rot, dist: 84 + rand() * 12 },
  ].map((b) => ({ ...b, x: Math.cos(b.angle) * b.dist, z: Math.sin(b.angle) * b.dist }));
}

export class World {
  constructor(scene, floor = 1, seedOverride = null, festive = false) {
    const seed = seedOverride ?? (floor === 1 ? 7 : 7 + floor * 101);
    this.seed = seed;
    this.scene = scene; this.floor = floor;
    this.theme = themeFor(floor);
    // December on Emberfall Isle: snow and plaza lanterns
    this.festiveWanted = !!festive;
    // December decorations dress Emberfall Isle on every cycle (floors 1, 7, 13, ...)
    this.festive = festive && (floor - 1) % THEMES.length === 0;
    if (this.festive) this.theme = { ...this.theme, weather: 'snow' };
    this.root = new THREE.Group(); scene.add(this.root);
    this.noise = createNoise2D(seed);
    this.noise2 = createNoise2D(seed * 31 + 5);
    this.rand = mulberry32(seed * 977);
    this.colliders = [];
    this.sites = beaconSites(mulberry32(seed * 13 + 1));
    this.flats = [{ x: 0, z: 0, r: 16, h: 4.5 }, ...this.sites.map((b) => ({ x: b.x, z: b.z, r: 11, h: 0 }))];
    // beacon flats take the natural height at their location (but at least above water)
    for (let i = 1; i < this.flats.length; i++) {
      const f = this.flats[i];
      f.h = Math.max(2.6, this.rawHeight(f.x, f.z));
    }
    this.time = 0;
    this.buildSky();
    this.buildLights();
    this.buildTerrain();
    this.buildWater();
    this.buildFoliage();
    this.buildAltar();
    this.buildBeacons();
    this.buildMotes();
    this.buildRelics();
    this.buildTablets();
    this.buildUpdrafts();
    this.buildChests();
    this.buildNightLife();
    this.buildDock();
    this.buildSunkenRelic();
    this.buildShells();
    this.restoreTarget = 0; this.restore = 0;
    this.palettes = this.theme.palettes;
    this.applyPalette(0);
  }

  dispose() {
    this.scene.remove(this.root);
    this.root.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose());
    });
    if (this.sun.shadow.map) this.sun.shadow.map.dispose();
  }

  buildRelics() {
    const rand = this.rand;
    const geo = new THREE.OctahedronGeometry(0.5, 0);
    const mat = new THREE.MeshStandardMaterial({ color: 0x40e0ff, emissive: 0x30c0ff, emissiveIntensity: 2.5, flatShading: true, metalness: 0.4, roughness: 0.2 });
    const ringGeo = new THREE.TorusGeometry(0.8, 0.05, 6, 24);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xffd080 });
    this.relics = [];
    let tries = 0;
    while (this.relics.length < 6 && tries++ < 5000) {
      const a = rand() * Math.PI * 2, r = 30 + rand() * 95;
      const x = Math.cos(a) * r, z = Math.sin(a) * r, h = this.height(x, z);
      if (h < 2.5 || h > 17) continue;
      if (this.sites.some((b) => Math.hypot(b.x - x, b.z - z) < 18)) continue;
      if (this.relics.some((o) => Math.hypot(o.x - x, o.z - z) < 38)) continue;
      if (this.colliders.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + 1.2)) continue;
      const g = new THREE.Group();
      const gem = new THREE.Mesh(geo, mat); gem.scale.y = 1.5; gem.castShadow = true; g.add(gem);
      const ring = new THREE.Mesh(ringGeo, ringMat); g.add(ring);
      g.position.set(x, h + 1.4, z);
      this.root.add(g);
      this.relics.push({ x, z, y: h + 1.4, group: g, gem, ring, taken: false });
    }
  }

  buildTablets() {
    const rand = this.rand, mat = new THREE.MeshStandardMaterial({ color: 0x8a8098, flatShading: true, roughness: 0.8 });
    const rune = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0x80d0ff, emissiveIntensity: 2 });
    this.tablets = [];
    let tries = 0;
    while (this.tablets.length < 2 && tries++ < 3000) {
      const a = rand() * Math.PI * 2, r = 25 + rand() * 90, x = Math.cos(a) * r, z = Math.sin(a) * r, h = this.height(x, z);
      if (h < 2 || h > 15 || this.colliders.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + 2)) continue;
      if (this.relics.some((o) => Math.hypot(o.x - x, o.z - z) < 20) || this.tablets.some((o) => Math.hypot(o.x - x, o.z - z) < 40)) continue;
      const g = new THREE.Group();
      const stone = new THREE.Mesh(new THREE.BoxGeometry(1.3, 2.2, 0.35), mat); stone.position.y = 1.1; stone.castShadow = true; g.add(stone);
      const glyph = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 1.2), rune); glyph.position.set(0, 1.2, 0.18); g.add(glyph);
      g.position.set(x, h - 0.1, z); g.rotation.y = rand() * Math.PI * 2;
      this.root.add(g);
      this.colliders.push({ x, z, r: 0.8 });
      this.tablets.push({ x, z, idx: this.tablets.length, glyph });
    }
  }

  // warm air columns that lift a gliding hero, plus a relic floating above the highest peak
  buildUpdrafts() {
    this.updrafts = [];
    const mat = new THREE.MeshBasicMaterial({ color: 0xffc080, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const add = (x, z, h) => {
      const y = this.height(x, z);
      const col = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.2, h, 16, 1, true), mat);
      col.position.set(x, y + h / 2, z); this.root.add(col);
      this.updrafts.push({ x, z, y, top: y + h, mesh: col });
    };
    for (const b of this.sites) { const a = b.angle + 0.7; add(b.x + Math.cos(a) * 10, b.z + Math.sin(a) * 10, 30); }
    // find the highest point on the island
    let best = { h: -1e9, x: 0, z: 0 };
    for (let i = 0; i < 900; i++) { const a = this.rand() * Math.PI * 2, r = 20 + this.rand() * 110, x = Math.cos(a) * r, z = Math.sin(a) * r, h = this.height(x, z); if (h > best.h) best = { h, x, z }; }
    this.peak = best;
    // the peak updraft sits a little downhill so you glide into it
    const dx = -best.x, dz = -best.z, dl = Math.hypot(dx, dz) || 1;
    add(best.x + (dx / dl) * 9, best.z + (dz / dl) * 9, best.h - this.height(best.x + (dx / dl) * 9, best.z + (dz / dl) * 9) + 26);
    const g = new THREE.Group();
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.75, 0), new THREE.MeshStandardMaterial({ color: 0xffe0a0, emissive: 0xffb040, emissiveIntensity: 3, flatShading: true }));
    gem.scale.y = 1.6; g.add(gem);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.3, 0.06, 6, 32), new THREE.MeshBasicMaterial({ color: 0xfff0c0 })); g.add(ring);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 60, 6, 1, true), new THREE.MeshBasicMaterial({ color: 0xffd080, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    beam.position.y = 30; g.add(beam);
    g.position.set(best.x, best.h + 16, best.z); this.root.add(g);
    this.skyRelic = { x: best.x, y: best.h + 16, z: best.z, group: g, gem, ring, taken: false };
  }

  // Tidewrack: a relic resting on the deepest lagoon bed — swim over it and dive (jump) to collect
  buildSunkenRelic() {
    this.sunkenRelic = null;
    if (!this.theme.lagoons) return;
    let best = null;
    for (let i = 0; i < 1500; i++) {
      const a = this.rand() * Math.PI * 2, r = 15 + this.rand() * (ISLAND_R * 0.8 - 25), x = Math.cos(a) * r, z = Math.sin(a) * r, h = this.height(x, z);
      if (h < -1.4 && (!best || h < best.h)) best = { x, z, h };
    }
    if (!best) return;
    const g = new THREE.Group();
    const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.45, 12, 10), new THREE.MeshStandardMaterial({ color: 0xe8fbff, emissive: 0x60e0ff, emissiveIntensity: 2.4, roughness: 0.15, metalness: 0.3 }));
    pearl.position.y = 0.7; g.add(pearl);
    const shellMat = new THREE.MeshStandardMaterial({ color: 0xf0b0c0, roughness: 0.5, flatShading: true, side: THREE.DoubleSide });
    const lower = new THREE.Mesh(new THREE.SphereGeometry(0.9, 10, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), shellMat); lower.position.y = 0.55; g.add(lower);
    const lid = new THREE.Group(); lid.position.set(0, 0.55, -0.85); g.add(lid);
    const top = new THREE.Mesh(new THREE.SphereGeometry(0.9, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), shellMat); top.position.z = 0.85; lid.add(top);
    lid.rotation.x = -0.6;
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.6, 9, 8, 1, true), new THREE.MeshBasicMaterial({ color: 0x80e8ff, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    beam.position.y = 4.5; g.add(beam);
    g.position.set(best.x, best.h, best.z); this.root.add(g);
    this.sunkenRelic = { x: best.x, y: best.h, z: best.z, group: g, gem: pearl, lid, taken: false };
  }

  // Tidewrack: glowing tide shells drifting on the lagoons (swim through them to collect)
  buildShells() {
    this.shells = [];
    if (!this.theme.lagoons) return;
    const mat = new THREE.MeshStandardMaterial({ color: 0xffd8e0, emissive: 0xff90b0, emissiveIntensity: 1.6, roughness: 0.4, flatShading: true });
    const geo = new THREE.ConeGeometry(0.32, 0.55, 7); geo.rotateX(Math.PI / 2);
    let tries = 0;
    while (this.shells.length < 6 && tries++ < 4000) {
      const a = this.rand() * Math.PI * 2, r = 12 + this.rand() * (ISLAND_R * 0.8 - 20), x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (this.height(x, z) > -1.2 || this.shells.some((o) => Math.hypot(o.x - x, o.z - z) < 14)) continue;
      if (this.sunkenRelic && Math.hypot(this.sunkenRelic.x - x, this.sunkenRelic.z - z) < 6) continue;
      const m = new THREE.Mesh(geo, mat); m.position.set(x, 0.15, z); m.rotation.y = this.rand() * 6.28; this.root.add(m);
      this.shells.push({ x, z, mesh: m, taken: false, ph: this.rand() * 6.28 });
    }
  }

  // night life: glowing mushrooms + fireflies (both fade in with night)
  buildNightLife() {
    const rand = this.rand, dummy = new THREE.Object3D();
    const cap = new THREE.SphereGeometry(0.22, 7, 4, 0, Math.PI * 2, 0, Math.PI / 2); cap.translate(0, 0.18, 0);
    const stem = new THREE.CylinderGeometry(0.05, 0.07, 0.2, 5); stem.translate(0, 0.1, 0);
    const geo = mergeGeometries([cap.toNonIndexed(), stem.toNonIndexed()]);
    this.shroomMat = new THREE.MeshStandardMaterial({ color: 0x404060, emissive: 0x40e0ff, emissiveIntensity: 0.15, roughness: 0.6 });
    const N = 160, im = new THREE.InstancedMesh(geo, this.shroomMat, N);
    const col = new THREE.Color();
    let i = 0, tries = 0;
    while (i < N && tries++ < 6000) {
      const x = (rand() - 0.5) * WORLD_SIZE * 0.8, z = (rand() - 0.5) * WORLD_SIZE * 0.8, h = this.height(x, z);
      if (h < 1.8 || h > 11 || this.noise2(x * 0.03, z * 0.03) < 0.1) continue;
      for (let k = 0; k < 3 && i < N; k++) {
        const ox = x + (rand() - 0.5) * 1.5, oz = z + (rand() - 0.5) * 1.5;
        dummy.position.set(ox, this.height(ox, oz) - 0.02, oz); dummy.rotation.y = rand() * 6; dummy.scale.setScalar(0.6 + rand() * 0.9); dummy.updateMatrix();
        im.setMatrixAt(i, dummy.matrix); im.setColorAt(i, col.setHSL(rand() < 0.5 ? 0.52 : 0.8, 0.6, 0.7)); i++;
      }
    }
    im.count = i; this.root.add(im);
    const F = 140, fp = new Float32Array(F * 3);
    for (let j = 0; j < F; j++) { fp[j * 3] = (rand() - 0.5) * 50; fp[j * 3 + 1] = 0.5 + rand() * 3; fp[j * 3 + 2] = (rand() - 0.5) * 50; }
    const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.BufferAttribute(fp, 3));
    this.fireflies = new THREE.Points(fg, new THREE.PointsMaterial({ map: this.motes.material.map, color: 0xd8ff70, size: 0.28, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.fireflies.frustumCulled = false; this.root.add(this.fireflies);
  }

  // a little dock on the shore for fishing
  buildDock() {
    const rand = this.rand;
    for (let tries = 0; tries < 200; tries++) {
      const a = rand() * Math.PI * 2;
      let shore = null;
      for (let r = 60; r < ISLAND_R; r += 1.5) { const x = Math.cos(a) * r, z = Math.sin(a) * r; if (this.height(x, z) < 0.6) { shore = { x, z, r }; break; } }
      if (!shore || this.sites.some((b) => Math.hypot(b.x - shore.x, b.z - shore.z) < 25)) continue;
      const land = { x: Math.cos(a) * (shore.r - 3), z: Math.sin(a) * (shore.r - 3) };
      if (this.height(land.x, land.z) < 0.8) continue;
      const wood = new THREE.MeshStandardMaterial({ color: 0x7a5a3a, flatShading: true });
      const g = new THREE.Group();
      const deck = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.15, 6), wood); deck.position.set(0, 0.9, 2.5); deck.castShadow = true; deck.receiveShadow = true; g.add(deck);
      for (const sx of [-0.8, 0.8]) for (const sz of [0.5, 2.5, 4.8]) { const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 2.4, 5), wood); post.position.set(sx, 0, sz); g.add(post); }
      g.position.set(land.x, Math.max(0, this.height(land.x, land.z)) - 0.2, land.z); g.rotation.y = Math.atan2(Math.cos(a), Math.sin(a));
      this.root.add(g);
      const end = { x: land.x + Math.cos(a) * 4.8, z: land.z + Math.sin(a) * 4.8 };
      const bob = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), new THREE.MeshStandardMaterial({ color: 0xff3030, emissive: 0x401010 }));
      bob.position.set(land.x + Math.cos(a) * 9, 0.05, land.z + Math.sin(a) * 9); bob.visible = false; this.root.add(bob);
      this.dock = { x: land.x + Math.cos(a) * 2.5, z: land.z + Math.sin(a) * 2.5, deckY: g.position.y + 0.98, end, bob, a, lx: land.x, lz: land.z };
      return;
    }
  }

  // walkable surfaces: the dock deck sits above the shallows
  onDock(x, z) {
    const d = this.dock; if (!d) return false;
    const dx = x - d.lx, dz = z - d.lz, ca = Math.cos(d.a), sa = Math.sin(d.a);
    const along = dx * ca + dz * sa, side = -dx * sa + dz * ca;
    return along > -0.2 && along < 5.6 && Math.abs(side) < 0.95;
  }
  // deep water you may swim in (Tidewrack lagoons), vs. the open sea at the island edge
  swimmable(x, z) { return !!this.theme.lagoons && Math.hypot(x, z) < ISLAND_R * 0.8; }
  blocked(x, z) { return this.height(x, z) < -0.9 && !this.onDock(x, z) && !this.swimmable(x, z); }
  groundAt(x, z) { const h = Math.max(this.height(x, z), -0.6); return this.onDock(x, z) ? Math.max(h, this.dock.deckY) : h; }

  buildChests() {
    const rand = this.rand;
    const wood = new THREE.MeshStandardMaterial({ color: 0x6a4428, flatShading: true, roughness: 0.8 });
    const gold = new THREE.MeshStandardMaterial({ color: 0xe0b050, metalness: 0.8, roughness: 0.3, flatShading: true });
    this.chests = [];
    let tries = 0;
    while (this.chests.length < 2 && tries++ < 3000) {
      const a = rand() * Math.PI * 2, r = 40 + rand() * 80, x = Math.cos(a) * r, z = Math.sin(a) * r, h = this.height(x, z);
      if (h < 2 || h > 13 || this.colliders.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + 2)) continue;
      if (this.sites.some((b) => Math.hypot(b.x - x, b.z - z) < 22) || this.chests.some((o) => Math.hypot(o.x - x, o.z - z) < 50)) continue;
      const g = new THREE.Group();
      const base = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.8, 0.9), wood); base.position.y = 0.4; g.add(base);
      const lidPivot = new THREE.Group(); lidPivot.position.set(0, 0.8, -0.45); g.add(lidPivot);
      const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 1.4, 8, 1, false, 0, Math.PI), wood); lid.rotation.z = Math.PI / 2; lid.position.z = 0.45; lidPivot.add(lid);
      for (const sx of [-0.55, 0.55]) { const band = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.84, 0.94), gold); band.position.set(sx, 0.4, 0); g.add(band); }
      const lock = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.26, 0.08), gold); lock.position.set(0, 0.7, 0.47); g.add(lock);
      g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      g.position.set(x, h, z); g.rotation.y = rand() * Math.PI * 2;
      this.root.add(g);
      this.colliders.push({ x, z, r: 0.9 });
      this.chests.push({ x, z, idx: this.chests.length, group: g, lidPivot, woke: false, opened: false, hold: 0 });
    }
  }

  resetRelics() { for (const r of this.relics) { r.taken = false; r.group.visible = true; } if (this.skyRelic) { this.skyRelic.taken = false; this.skyRelic.group.visible = true; } if (this.sunkenRelic) { this.sunkenRelic.taken = false; this.sunkenRelic.group.visible = true; } for (const sh of this.shells || []) { sh.taken = false; sh.mesh.visible = true; } for (const c of this.chests || []) { c.woke = false; c.opened = false; c.hold = 0; c.lidPivot.rotation.x = 0; c.guards = null; } }

  rawHeight(x, z) {
    const d = Math.hypot(x, z) / ISLAND_R;
    const island = smoothstep(1.05, 0.55, d);
    const n = this.noise;
    const base = fbm(n, x * 0.011, z * 0.011, 4);
    const ridge = 1 - Math.abs(fbm(this.noise2, x * 0.008 + 10, z * 0.008 - 4, 3));
    const mountains = Math.pow(ridge, 3) * 22 * smoothstep(0.35, 0.75, d) * smoothstep(1.0, 0.8, d);
    let h = island * (3.5 + base * 5 + mountains) - (1 - island) * 7;
    // Tidewrack: inland lagoons where the noise dips
    if (this.theme?.lagoons) h -= island * Math.max(0, this.noise2(x * 0.018 + 40, z * 0.018 - 20) - 0.05) * 9;
    return h;
  }

  height(x, z) {
    let h = this.rawHeight(x, z);
    for (const f of this.flats) {
      const d = Math.hypot(x - f.x, z - f.z);
      if (d < f.r * 1.8) h = lerp(f.h, h, smoothstep(f.r * 0.7, f.r * 1.8, d));
    }
    return h;
  }

  normalAt(x, z, out = new THREE.Vector3()) {
    const e = 0.5;
    out.set(this.height(x - e, z) - this.height(x + e, z), 2 * e, this.height(x, z - e) - this.height(x, z + e));
    return out.normalize();
  }

  buildSky() {
    const geo = new THREE.SphereGeometry(900, 32, 16);
    this.skyUniforms = {
      top: { value: new THREE.Color(0x1b1440) },
      mid: { value: new THREE.Color(0x8a3a6a) },
      horizon: { value: new THREE.Color(0xff9a5a) },
      sunDir: { value: new THREE.Vector3(-0.6, 0.18, -0.78).normalize() },
      time: { value: 0 },
    };
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: this.skyUniforms,
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position.z = gl_Position.w; }`,
      fragmentShader: `
        uniform vec3 top; uniform vec3 mid; uniform vec3 horizon; uniform vec3 sunDir; uniform float time;
        varying vec3 vDir;
        float hash(vec3 p){ p = fract(p*0.3183099+.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
        void main(){
          vec3 d = normalize(vDir);
          float y = d.y;
          vec3 col = mix(horizon, mid, smoothstep(-0.05, 0.25, y));
          col = mix(col, top, smoothstep(0.2, 0.75, y));
          float s = max(dot(d, sunDir), 0.0);
          col += vec3(1.0,0.55,0.25) * pow(s, 8.0) * 0.6 + vec3(1.0,0.8,0.5) * pow(s, 400.0) * 6.0;
          // stars
          vec3 sp = floor(d * 300.0);
          float st = step(0.997, hash(sp)) * smoothstep(0.25, 0.7, y) * (0.6 + 0.4*sin(time*2.0 + hash(sp+1.0)*30.0));
          col += vec3(st);
          // below horizon fade to sea haze
          col = mix(col, vec3(0.25,0.14,0.22), smoothstep(0.0, -0.3, y));
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    this.sky = new THREE.Mesh(geo, mat);
    this.sky.frustumCulled = false;
    this.root.add(this.sky);
    this.scene.fog = new THREE.FogExp2(0x9a4f6a, 0.0062);
  }

  buildLights() {
    this.hemi = new THREE.HemisphereLight(0xffc6a0, 0x2a2050, 0.9);
    this.root.add(this.hemi);
    this.sun = new THREE.DirectionalLight(this.theme.sunColor, 2.6);
    this.sunOffset = this.skyUniforms.sunDir.value.clone().multiplyScalar(60);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const s = 34;
    Object.assign(this.sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 160 });
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.04;
    this.root.add(this.sun, this.sun.target);
    // lens flare at the sun (textures drawn on canvases, no image files)
    const tex = (size, draw) => { const c = document.createElement('canvas'); c.width = c.height = size; draw(c.getContext('2d'), size); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
    const glow = tex(256, (x, n) => { const g = x.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2); g.addColorStop(0, 'rgba(255,240,210,1)'); g.addColorStop(0.15, 'rgba(255,190,120,.6)'); g.addColorStop(1, 'rgba(255,120,60,0)'); x.fillStyle = g; x.fillRect(0, 0, n, n); });
    const ring = tex(128, (x, n) => { const g = x.createRadialGradient(n / 2, n / 2, n * 0.3, n / 2, n / 2, n / 2); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.7, 'rgba(255,200,160,.35)'); g.addColorStop(1, 'rgba(255,200,160,0)'); x.fillStyle = g; x.fillRect(0, 0, n, n); });
    const flare = new Lensflare();
    const sunCol = new THREE.Color(this.theme.sunColor);
    flare.addElement(new LensflareElement(glow, 380, 0, sunCol));
    flare.addElement(new LensflareElement(ring, 60, 0.6));
    flare.addElement(new LensflareElement(ring, 90, 0.75));
    flare.addElement(new LensflareElement(ring, 140, 0.95));
    this.flare = new THREE.Object3D(); this.flare.add(flare);
    this.root.add(this.flare);
  }

  buildTerrain() {
    const seg = 220;
    const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, seg, seg);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    const G = this.theme.ground;
    const sand = new THREE.Color(G.sand), grassA = new THREE.Color(G.grassA), grassB = new THREE.Color(G.grassB),
      dry = new THREE.Color(G.dry), rock = new THREE.Color(G.rock), snow = new THREE.Color(G.snow), seabed = new THREE.Color(0x3a4a6a);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const h = this.height(x, z);
      pos.setY(i, h);
    }
    geo.computeVertexNormals();
    const nrm = geo.attributes.normal;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i), h = pos.getY(i);
      const slope = 1 - nrm.getY(i);
      const v = this.noise(x * 0.05, z * 0.05) * 0.5 + 0.5;
      if (h < 0.2) c.copy(seabed).lerp(sand, smoothstep(-4, 0.2, h));
      else if (h < 1.4) c.copy(sand);
      else {
        c.copy(grassA).lerp(grassB, v);
        c.lerp(dry, smoothstep(0.3, 0.9, this.noise2(x * 0.02, z * 0.02)) * 0.6);
        c.lerp(rock, smoothstep(0.18, 0.4, slope));
        c.lerp(rock, smoothstep(9, 13, h));
        c.lerp(snow, smoothstep(16, 19, h) * (1 - smoothstep(0.35, 0.6, slope)));
      }
      // subtle per-vertex jitter for the faceted low-poly look
      const j = (this.rand() - 0.5) * 0.06;
      colors[i * 3] = c.r + j; colors[i * 3 + 1] = c.g + j; colors[i * 3 + 2] = c.b + j;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.92, metalness: 0 });
    this.terrain = new THREE.Mesh(geo, mat);
    this.terrain.receiveShadow = true;
    this.root.add(this.terrain);
  }

  buildWater() {
    const geo = new THREE.PlaneGeometry(1600, 1600, 1, 1);
    geo.rotateX(-Math.PI / 2);
    this.waterUniforms = { uTime: { value: 0 } };
    const mat = new THREE.MeshStandardMaterial({ color: this.theme.water, roughness: 0.15, metalness: 0.2, transparent: true, opacity: 0.82 });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.waterUniforms.uTime;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWPos = (modelMatrix * vec4(transformed,1.0)).xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWPos; uniform float uTime;')
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          {
            vec2 p = vWPos.xz;
            float a = sin(p.x*0.35 + uTime*1.3) * cos(p.y*0.3 - uTime*1.1);
            float b = sin(p.x*0.9 - p.y*0.7 + uTime*2.1) * 0.5;
            vec3 pn = normalize(vec3(a*0.18 + b*0.1, 1.0, cos(p.x*0.4 - uTime)*0.12 + b*0.1));
            normal = normalize((viewMatrix * vec4(pn, 0.0)).xyz);
          }`)
        .replace('#include <dithering_fragment>', `#include <dithering_fragment>
          float r = length(vWPos.xz) / ${ISLAND_R.toFixed(1)};
          float shore = smoothstep(0.92, 0.7, r) * smoothstep(0.35, 0.55, r);
          float foam = shore * smoothstep(0.75, 1.0, sin(r*90.0 - uTime*1.6)*0.5+0.5);
          gl_FragColor.rgb += vec3(foam * 0.35);`);
    };
    this.water = new THREE.Mesh(geo, mat);
    this.water.position.y = 0;
    this.water.receiveShadow = true;
    this.root.add(this.water);
  }

  canPlace(x, z, minH, maxH, clear = 0) {
    const h = this.height(x, z);
    if (h < minH || h > maxH) return false;
    for (const f of this.flats) if (Math.hypot(x - f.x, z - f.z) < f.r + clear) return false;
    // avoid paths between altar and beacons
    for (const b of this.sites) {
      const t = Math.max(0, Math.min(1, (x * b.x + z * b.z) / (b.x * b.x + b.z * b.z)));
      if (Math.hypot(x - b.x * t, z - b.z * t) < 4.5) return false;
    }
    return true;
  }

  buildFoliage() {
    const rand = this.rand;
    const dummy = new THREE.Object3D();
    // --- pine trees: two-tier cones + trunk, merged into one geometry with vertex colors
    const trunk = new THREE.CylinderGeometry(0.18, 0.28, 1.6, 6); trunk.translate(0, 0.8, 0);
    const c1 = new THREE.ConeGeometry(1.4, 2.4, 7); c1.translate(0, 2.4, 0);
    const c2 = new THREE.ConeGeometry(1.05, 2.0, 7); c2.translate(0, 3.5, 0);
    const c3 = new THREE.ConeGeometry(0.65, 1.5, 7); c3.translate(0, 4.4, 0);
    const paint = (g, hex) => { const col = new THREE.Color(hex); const a = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) { a[i] = col.r; a[i + 1] = col.g; a[i + 2] = col.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
    const coral = () => {
      // branching coral: a few tilted tapering cones in warm reef colors
      const parts = [];
      const cols = [0xff7a8a, 0xffa060, 0xff5a9a, 0xf0d070];
      for (let i = 0; i < 5; i++) {
        const c = new THREE.CylinderGeometry(0.05, 0.22, 1.6 + (i % 3) * 0.6, 5); c.translate(0, 0.8, 0);
        c.rotateZ((i - 2) * 0.32); c.rotateY(i * 1.3);
        parts.push(paint(c, cols[i % 4]).toNonIndexed());
      }
      const base = new THREE.DodecahedronGeometry(0.5, 0); base.translate(0, 0.2, 0); parts.push(paint(base, 0x806070).toNonIndexed());
      return mergeGeometries(parts);
    };
    const pine = this.theme.lagoons ? coral() : mergeGeometries([paint(trunk, this.theme.pine[0]), paint(c1, this.theme.pine[1]), paint(c2, this.theme.pine[2]), paint(c3, this.theme.pine[3])].map((g) => g.toNonIndexed()));
    const treeMat = makeOccluder(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85 }), [0.22, 5.0]);
    // --- round "ember" trees (autumn colors)
    const t2 = new THREE.CylinderGeometry(0.15, 0.25, 2, 5); t2.translate(0, 1, 0);
    const crown = new THREE.IcosahedronGeometry(1.5, 0); crown.translate(0, 2.9, 0);
    const roundTree = mergeGeometries([paint(t2, this.theme.round[0]), paint(crown, this.theme.round[1])].map((g) => g.toNonIndexed()));

    const pines = [], rounds = [];
    let tries = 0;
    while ((pines.length < 420 || rounds.length < 120) && tries++ < 20000) {
      const x = (rand() - 0.5) * WORLD_SIZE * 0.9, z = (rand() - 0.5) * WORLD_SIZE * 0.9;
      if (!this.canPlace(x, z, 1.6, 13, 2)) continue;
      // cluster with noise for forests and clearings
      const dens = this.noise2(x * 0.025, z * 0.025);
      if (dens < -0.1) continue;
      const s = 0.8 + rand() * 0.7;
      const item = { x, z, s, r: rand() * Math.PI * 2 };
      if (dens > 0.35 && rounds.length < 120) rounds.push(item); else if (pines.length < 420) pines.push(item);
    }
    const place = (geo, list) => {
      const im = new THREE.InstancedMesh(geo, treeMat, list.length);
      list.forEach((t, i) => {
        dummy.position.set(t.x, this.height(t.x, t.z) - 0.15, t.z);
        dummy.rotation.set((rand() - 0.5) * 0.12, t.r, (rand() - 0.5) * 0.12);
        dummy.scale.setScalar(t.s); dummy.updateMatrix();
        im.setMatrixAt(i, dummy.matrix);
        this.colliders.push({ x: t.x, z: t.z, r: 0.45 * t.s });
      });
      im.castShadow = true; im.receiveShadow = true;
      this.root.add(im);
      return im;
    };
    place(pine, pines); place(roundTree, rounds);

    // --- rocks
    const rockGeo = new THREE.DodecahedronGeometry(1, 0);
    const rockMat = makeOccluder(new THREE.MeshStandardMaterial({ color: 0x8a7a88, flatShading: true, roughness: 0.95 }));
    const rocks = [];
    tries = 0;
    while (rocks.length < 160 && tries++ < 8000) {
      const x = (rand() - 0.5) * WORLD_SIZE * 0.85, z = (rand() - 0.5) * WORLD_SIZE * 0.85;
      if (!this.canPlace(x, z, 0.5, 20, 1)) continue;
      rocks.push({ x, z, s: 0.4 + Math.pow(rand(), 2.5) * 2.6 });
    }
    const rim = new THREE.InstancedMesh(rockGeo, rockMat, rocks.length);
    rocks.forEach((r, i) => {
      dummy.position.set(r.x, this.height(r.x, r.z) + r.s * 0.2, r.z);
      dummy.rotation.set(rand() * 3, rand() * 3, rand() * 3);
      dummy.scale.set(r.s * (0.8 + rand() * 0.5), r.s * (0.6 + rand() * 0.4), r.s * (0.8 + rand() * 0.5));
      dummy.updateMatrix(); rim.setMatrixAt(i, dummy.matrix);
      if (r.s > 0.7) this.colliders.push({ x: r.x, z: r.z, r: r.s * 0.85 });
    });
    rim.castShadow = true; rim.receiveShadow = true;
    this.root.add(rim);

    // --- grass tufts (cheap: instanced tiny cones, no shadows)
    const grassGeo = new THREE.ConeGeometry(0.08, 0.6, 3); grassGeo.translate(0, 0.3, 0);
    const grassMat = makeWindy(new THREE.MeshStandardMaterial({ color: this.theme.grass, flatShading: true, roughness: 1 }), 0.28, 0.6);
    const N = 3500;
    const gim = new THREE.InstancedMesh(grassGeo, grassMat, N);
    let gi = 0; tries = 0;
    const gc = new THREE.Color();
    while (gi < N && tries++ < 30000) {
      const x = (rand() - 0.5) * WORLD_SIZE * 0.8, z = (rand() - 0.5) * WORLD_SIZE * 0.8;
      const h = this.height(x, z);
      if (h < 1.6 || h > 10) continue;
      dummy.position.set(x, h - 0.05, z);
      dummy.rotation.set((rand() - 0.5) * 0.5, rand() * 6, (rand() - 0.5) * 0.5);
      dummy.scale.setScalar(0.6 + rand() * 0.9); dummy.updateMatrix();
      gim.setMatrixAt(gi, dummy.matrix);
      gim.setColorAt(gi, gc.set(this.theme.grass).offsetHSL((rand() - 0.5) * 0.06, 0, (rand() - 0.5) * 0.2));
      gi++;
    }
    gim.count = gi;
    gim.receiveShadow = true;
    this.root.add(gim);
  }

  buildAltar() {
    const g = new THREE.Group();
    const stone = new THREE.MeshStandardMaterial({ color: 0xb7a9b8, flatShading: true, roughness: 0.8 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(9, 10, 1, 12), stone);
    base.position.y = 0.5; base.receiveShadow = true; g.add(base);
    const inner = new THREE.Mesh(new THREE.CylinderGeometry(5, 5.5, 0.4, 12), stone);
    inner.position.y = 1.2; inner.receiveShadow = true; g.add(inner);
    // ring of broken pillars
    const pillarMat = makeOccluder(stone.clone());
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.2, h = 1.2 + ((i * 37) % 5) * 0.55;
      const p = new THREE.Mesh(new THREE.BoxGeometry(1, h, 1), pillarMat);
      p.position.set(Math.cos(a) * 8.6, 1 + h / 2, Math.sin(a) * 8.6);
      p.rotation.y = a; p.castShadow = true; p.receiveShadow = true;
      g.add(p);
      this.colliders.push({ x: p.position.x, z: p.position.z, r: 0.8 });
    }
    // central dormant crystal
    const crystalMat = makeOccluder(new THREE.MeshStandardMaterial({ color: 0x2a1a3a, emissive: 0x6a2aff, emissiveIntensity: 0.4, flatShading: true, roughness: 0.2, metalness: 0.5 }));
    this.altarCrystal = new THREE.Mesh(new THREE.OctahedronGeometry(1.4, 0), crystalMat);
    this.altarCrystal.scale.y = 1.8;
    this.altarCrystal.position.y = 4.2;
    this.altarCrystal.castShadow = true;
    g.add(this.altarCrystal);
    // the merchant: a hooded trader with a lantern, on the altar plaza
    const m = new THREE.Group();
    const robe = new THREE.MeshStandardMaterial({ color: 0x6a4a2a, flatShading: true, roughness: 0.9 });
    const body = new THREE.Mesh(new THREE.ConeGeometry(0.6, 1.8, 8), robe); body.position.y = 0.9; m.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 6), robe); head.position.y = 1.95; m.add(head);
    const face = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), new THREE.MeshStandardMaterial({ color: 0x080608 })); face.position.set(0, 1.92, 0.12); m.add(face);
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.0, 0.5), new THREE.MeshStandardMaterial({ color: 0x8a6a3a, flatShading: true })); pack.position.set(0, 1.3, -0.45); m.add(pack);
    const lantern = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), new THREE.MeshStandardMaterial({ color: 0xffe0a0, emissive: 0xffc060, emissiveIntensity: 4 }));
    lantern.position.set(0.55, 1.3, 0.35); m.add(lantern);
    const ll = new THREE.PointLight(0xffc070, 8, 8, 1.6); ll.position.copy(lantern.position); m.add(ll);
    // little stall
    const stall = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.8, 0.8), new THREE.MeshStandardMaterial({ color: 0x7a5434, flatShading: true }));
    stall.position.set(0, 0.4, 1.1); m.add(stall);
    const awn = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.08, 1.4), new THREE.MeshStandardMaterial({ color: 0xc04a3a, flatShading: true }));
    awn.position.set(0, 2.5, 0.8); awn.rotation.x = 0.25; m.add(awn);
    m.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.merchant = { x: 12, z: 3, group: m };
    m.position.set(12, this.flats[0].h - 0.05, 3); m.rotation.y = -Math.PI / 2 - 0.25;
    this.root.add(m);
    this.colliders.push({ x: 12, z: 3, r: 0.8 }, { x: 12 - 1.0, z: 3 + 0.3, r: 0.7 });
    // rest bonfire in the plaza
    const fire = new THREE.Group();
    const logMat = new THREE.MeshStandardMaterial({ color: 0x4a2a18, flatShading: true });
    for (let i = 0; i < 4; i++) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 1.3, 5), logMat); l.rotation.set(Math.PI / 2, 0, (i / 4) * Math.PI); l.rotation.order = 'YXZ'; l.rotation.y = (i / 4) * Math.PI; l.position.y = 0.15; fire.add(l); }
    for (let i = 0; i < 8; i++) { const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.18, 0), new THREE.MeshStandardMaterial({ color: 0x7a7080, flatShading: true })); st.position.set(Math.cos(i / 8 * Math.PI * 2) * 0.8, 0.1, Math.sin(i / 8 * Math.PI * 2) * 0.8); fire.add(st); }
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.2, 7), new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
    flame.position.y = 0.75; fire.add(flame);
    const fl = new THREE.PointLight(0xff9040, 10, 10, 1.6); fl.position.y = 1.2; fire.add(fl);
    fire.position.set(-11, this.flats[0].h - 0.05, -5); this.root.add(fire);
    this.bonfire = { x: -11, z: -5, flame, light: fl };
    this.colliders.push({ x: -11, z: -5, r: 0.9 });
    if (this.festive) {
      // a ring of paper lanterns strung around the plaza
      const lanternGeo = new THREE.CylinderGeometry(0.28, 0.24, 0.55, 8);
      const colors = [0xff5a3a, 0xffc040, 0x60e0a0, 0x7ab0ff];
      const posts = new THREE.MeshStandardMaterial({ color: 0x5a3a24, flatShading: true });
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2, r = 13.5, x = Math.cos(a) * r, z = Math.sin(a) * r, y = this.height(x, z);
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 3, 5), posts); post.position.set(x, y + 1.5, z); this.root.add(post);
        const lan = new THREE.Mesh(lanternGeo, new THREE.MeshStandardMaterial({ color: 0x220a08, emissive: colors[i % 4], emissiveIntensity: 1.1 }));
        lan.position.set(x, y + 3.15, z); this.root.add(lan);
      }
    }
    // safe-zone ring
    const ring = new THREE.Mesh(new THREE.RingGeometry(14.6, 15, 96), new THREE.MeshBasicMaterial({ color: 0x80e0ff, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = this.flats[0].h + 0.06; this.root.add(ring);
    this.safeRing = ring;

    g.position.y = this.flats[0].h - 0.9;
    this.altar = g;
    this.root.add(g);
    this.altarY = this.flats[0].h - 0.9 + 1.4;
  }

  buildBeacons() {
    const stone = new THREE.MeshStandardMaterial({ color: 0x9a8aa0, flatShading: true, roughness: 0.85 });
    const occStone = makeOccluder(stone.clone());
    this.beacons = this.sites.map((b, idx) => {
      const g = new THREE.Group();
      const y = this.flats[idx + 1].h;
      g.position.set(b.x, y, b.z);
      const plat = new THREE.Mesh(new THREE.CylinderGeometry(6, 6.6, 0.6, 10), stone);
      plat.position.y = 0.0; plat.receiveShadow = true; g.add(plat);
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 1.0, 5, 6), occStone);
      pillar.position.y = 2.8; pillar.castShadow = true; g.add(pillar);
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 0.8, 0.9, 8, 1, true), new THREE.MeshStandardMaterial({ color: 0x5a4a5a, flatShading: true, side: THREE.DoubleSide }));
      bowl.position.y = 5.6; bowl.castShadow = true; g.add(bowl);
      // runes around the platform
      const runeMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xff7a2a, emissiveIntensity: 0.0 });
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const r = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.08, 1.2), runeMat);
        r.position.set(Math.cos(a) * 4.8, 0.32, Math.sin(a) * 4.8); r.rotation.y = -a;
        g.add(r);
      }
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.9, 2.4, 7), new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
      flame.position.y = 6.9; flame.visible = false; g.add(flame);
      const light = new THREE.PointLight(0xff8a3a, 0, 30, 1.6);
      light.position.y = 7; g.add(light);
      this.root.add(g);
      this.colliders.push({ x: b.x, z: b.z, r: 1.1 });
      return { ...b, group: g, y, flame, light, runeMat, lit: false, progress: 0 };
    });
  }

  buildMotes() {
    // weather particles around the player (wrap-around volume): embers, snow, petals, ash or star-glints
    const W = { embers: { n: 400, size: 0.18, add: true, rise: 1, sway: 0.4 }, snow: { n: 1700, size: 0.34, add: false, rise: -1.3, sway: 0.6, color: 0xffffff },
      petals: { n: 800, size: 0.4, add: false, rise: -0.55, sway: 1.6, color: 0xff9ad0 }, ash: { n: 1100, size: 0.3, add: false, rise: -0.8, sway: 0.5, color: 0x5a5050 },
      stars: { n: 450, size: 0.2, add: true, rise: 0.25, sway: 0.2 }, bubbles: { n: 700, size: 0.24, add: true, rise: 0.7, sway: 0.5 } }[this.theme.weather || 'embers'];
    this.weather = W;
    const N = W.n;
    const geo = new THREE.BufferGeometry();
    const p = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { p[i * 3] = (this.rand() - 0.5) * 80; p[i * 3 + 1] = this.rand() * 25; p[i * 3 + 2] = (this.rand() - 0.5) * 80; }
    geo.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const dotC = document.createElement('canvas'); dotC.width = dotC.height = 32;
    const dx = dotC.getContext('2d'), grad = dx.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.5, 'rgba(255,255,255,.8)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
    dx.fillStyle = grad; dx.fillRect(0, 0, 32, 32);
    const mat = new THREE.PointsMaterial({ map: new THREE.CanvasTexture(dotC), color: W.color ?? this.theme.motes, size: W.size, transparent: true, opacity: W.add ? 0.8 : 0.9, blending: W.add ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: false });
    this.motes = new THREE.Points(geo, mat);
    this.motes.frustumCulled = false;
    this.root.add(this.motes);
  }

  lightBeacon(i) {
    const b = this.beacons[i];
    b.lit = true; b.flame.visible = true; b.light.intensity = 60; b.runeMat.emissiveIntensity = 3;
    if (!b.beam) {
      // a pillar of light visible across the island
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 1.1, 140, 12, 1, true),
        new THREE.MeshBasicMaterial({ color: 0xffa050, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide }));
      beam.position.set(b.x, b.y + 76, b.z);
      this.root.add(beam); b.beam = beam;
    }
    b.beam.visible = true;
    this.restoreTarget = this.beacons.filter((x) => x.lit).length / 3;
  }

  unlightAll() {
    for (const b of this.beacons) { b.lit = false; b.progress = 0; b.flame.visible = false; b.light.intensity = 0; b.runeMat.emissiveIntensity = 0; if (b.beam) b.beam.visible = false; }
    this.restoreTarget = 0; this.restore = 0; this.night = 0; this.nightTarget = 0; this.applyPalette(0);
  }

  applyPalette(t) {
    const [a, b] = this.palettes, c = new THREE.Color(), u = this.skyUniforms;
    const mix = (x, y) => c.set(x).lerp(new THREE.Color(y), t);
    u.top.value.copy(mix(a.top, b.top)); u.mid.value.copy(mix(a.mid, b.mid)); u.horizon.value.copy(mix(a.horizon, b.horizon));
    this.scene.fog.color.copy(mix(a.fog, b.fog));
    this.scene.fog.density = lerp(a.density, b.density, t);
    this.hemi.intensity = lerp(a.hemi, b.hemi, t);
    this.sun.intensity = lerp(a.sun, b.sun, t);
    // night: deepen everything toward midnight blue
    const n = this.night || 0;
    if (n > 0) {
      const mid = new THREE.Color(0x070a1e);
      u.top.value.lerp(mid, n * 0.85); u.mid.value.lerp(mid, n * 0.75); u.horizon.value.lerp(new THREE.Color(0x2a2a5a), n * 0.7);
      this.scene.fog.color.lerp(new THREE.Color(0x10142a), n * 0.75);
      this.hemi.intensity *= 1 - n * 0.55; this.sun.intensity *= 1 - n * 0.75;
    }
  }

  update(dt, focus) {
    this.time += dt;
    occluderUniforms.uTime.value = this.time;
    this.waterUniforms.uTime.value = this.time;
    this.skyUniforms.time.value = this.time;
    this.sky.position.copy(focus);
    // shadow camera follows the player for crisp shadows near the action
    this.sun.position.copy(focus).add(this.sunOffset);
    this.sun.target.position.copy(focus);
    this.flare.position.copy(focus).addScaledVector(this.skyUniforms.sunDir.value, 600);
    if (Math.abs((this.night || 0) - (this.nightTarget || 0)) > 0.001) { this.night = (this.night || 0) + Math.sign(this.nightTarget - this.night) * Math.min(Math.abs(this.nightTarget - this.night), dt * 0.5); this.applyPalette(this.restore); }
    if (Math.abs(this.restore - this.restoreTarget) > 0.001) { this.restore += Math.sign(this.restoreTarget - this.restore) * Math.min(Math.abs(this.restoreTarget - this.restore), dt * 0.12); this.applyPalette(this.restore); }
    for (const r of this.relics) if (!r.taken) { r.gem.rotation.y += dt * 1.5; r.ring.rotation.x = this.time * 0.9; r.ring.rotation.y = this.time * 0.6; r.group.position.y = r.y + Math.sin(this.time * 2 + r.x) * 0.2; }
    for (const b of this.beacons) if (b.beam && b.beam.visible) b.beam.material.opacity = 0.22 + Math.sin(this.time * 2 + b.angle) * 0.06;
    this.altarCrystal.rotation.y += dt * 0.5;
    if (this.fireflies) {
      const n = this.night || 0;
      this.shroomMat.emissiveIntensity = 0.15 + n * 2.6;
      this.fireflies.material.opacity = n * (0.7 + Math.sin(this.time * 6) * 0.3);
      if (n > 0.01) {
        const a = this.fireflies.geometry.attributes.position.array;
        for (let j = 0; j < a.length; j += 3) {
          a[j] += Math.sin(this.time * 0.9 + j) * dt * 0.8; a[j + 2] += Math.cos(this.time * 0.7 + j * 1.3) * dt * 0.8;
          a[j + 1] = Math.max(this.height(a[j], a[j + 2]) + 0.4, a[j + 1] + Math.sin(this.time * 1.3 + j) * dt * 0.5);
          if (a[j] - focus.x > 25) a[j] -= 50; else if (a[j] - focus.x < -25) a[j] += 50;
          if (a[j + 2] - focus.z > 25) a[j + 2] -= 50; else if (a[j + 2] - focus.z < -25) a[j + 2] += 50;
          if (a[j + 1] > this.height(a[j], a[j + 2]) + 4) a[j + 1] -= 3;
        }
        this.fireflies.geometry.attributes.position.needsUpdate = true;
      }
    }
    if (this.bonfire) { this.bonfire.flame.scale.set(1 + Math.sin(this.time * 11) * 0.1, 1 + Math.sin(this.time * 7) * 0.2, 1); this.bonfire.light.intensity = 9 + Math.sin(this.time * 13) * 2 + (this.night || 0) * 10; }
    this.altarCrystal.position.y = 4.2 + Math.sin(this.time * 1.2) * 0.25;
    for (const b of this.beacons) {
      if (b.lit) {
        b.flame.scale.set(1 + Math.sin(this.time * 13 + b.angle) * 0.08, 1 + Math.sin(this.time * 9) * 0.15, 1);
        b.light.intensity = 55 + Math.sin(this.time * 17) * 8;
      } else {
        b.runeMat.emissiveIntensity = b.progress * 3 + (Math.sin(this.time * 2) * 0.5 + 0.5) * 0.25;
      }
    }
    // motes drift and wrap around focus
    const pos = this.motes.geometry.attributes.position, a = pos.array;
    const W = this.weather;
    for (let i = 0; i < a.length; i += 3) {
      a[i] += Math.sin(this.time * 0.5 + i) * dt * W.sway;
      a[i + 1] += dt * W.rise * (0.6 + (i % 7) * 0.12);
      a[i + 2] += Math.cos(this.time * 0.4 + i) * dt * W.sway;
      if (a[i] - focus.x > 40) a[i] -= 80; else if (a[i] - focus.x < -40) a[i] += 80;
      if (a[i + 2] - focus.z > 40) a[i + 2] -= 80; else if (a[i + 2] - focus.z < -40) a[i + 2] += 80;
      if (a[i + 1] > focus.y + 22) a[i + 1] = focus.y - 3;
      else if (a[i + 1] < focus.y - 4) a[i + 1] = focus.y + 22;
    }
    if (W === this.weather && this.theme.weather === 'stars') this.motes.material.opacity = 0.6 + Math.sin(this.time * 3) * 0.25;
    pos.needsUpdate = true;
  }

  // Resolve circle-vs-circle collision with static props
  collide(p, radius) {
    for (const c of this.colliders) {
      const dx = p.x - c.x, dz = p.z - c.z;
      const min = c.r + radius;
      const d2 = dx * dx + dz * dz;
      if (d2 < min * min && d2 > 1e-6) {
        const d = Math.sqrt(d2), push = (min - d) / d;
        p.x += dx * push; p.z += dz * push;
      }
    }
    // invisible wall at the island edge (deep water)
    const r = Math.hypot(p.x, p.z), maxR = ISLAND_R * 0.93;
    if (r > maxR) { p.x *= maxR / r; p.z *= maxR / r; }
  }
}
