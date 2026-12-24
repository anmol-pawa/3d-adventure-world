import * as THREE from 'three';
import { damp, angleDamp, clamp } from './noise.js';
import { mergeStatic } from './merge.js';
import { BAL } from './balance.js';
import { themeFor } from './themes.js';

const NAMES = { husk: 'Hollow Husk', brute: 'Obsidian Brute', wisp: 'Gloom Wisp', shard: 'Shardling', guard: 'Bulwark Husk', lurker: 'Brine Lurker', rime: 'Rime Stalker', thorn: 'Thornling', imp: 'Cinder Imp', star: 'Star Wisp' };
// floor specials reuse a base rig
const MODEL = { lurker: 'shard', guard: 'husk', rime: 'husk', imp: 'husk', thorn: 'shard', star: 'wisp' };
const BASE_LV = { lurker: 3, guard: 3, husk: 1, brute: 4, wisp: 2, shard: 2, warden: 6, rime: 3, thorn: 3, imp: 3, star: 3 };
export const BOSS_NAMES = ['The Warden', 'Rimebound Sentinel', 'Thornmother', 'Cinder Tyrant', 'Astral Colossus', 'Drowned Leviathan'];
// later cycles bring the guardians back under the floor's cycle tag: "The Umbral Warden", "Gilded Thornmother"
export function bossName(floor, offset = 0) {
  const base = BOSS_NAMES[(floor - 1 + offset) % BOSS_NAMES.length], tag = themeFor(floor).cycle;
  if (!tag) return base;
  return base.startsWith('The ') ? `The ${tag} ${base.slice(4)}` : `${tag} ${base}`;
}
export const EXP = { lurker: 32, guard: 34, husk: 20, brute: 60, wisp: 26, shard: 18, warden: 600, rime: 32, thorn: 30, imp: 28, star: 34 };

export const TELE = { highContrast: false };

const TYPES = {
  husk:   { hp: 45,  speed: 3.6, radius: 0.55, scale: 1.0, dmg: 10, range: 1.7, windup: 0.55, cooldown: 1.2, score: 100, ember: 6, color: 0x8a3aff },
  brute:  { hp: 160, speed: 2.4, radius: 1.0,  scale: 1.75, dmg: 22, range: 2.9, windup: 0.95, cooldown: 2.0, score: 300, ember: 14, color: 0xff3a6a },
  guard:  { hp: 70,  speed: 2.9, radius: 0.6, scale: 1.1, dmg: 14, range: 1.8, windup: 0.7, cooldown: 1.4, score: 180, ember: 8, color: 0xc0a0ff, shielded: true },
  rime:   { hp: 55,  speed: 5.4, radius: 0.55, scale: 1.0, dmg: 12, range: 1.8, windup: 0.4, cooldown: 1.0, score: 160, ember: 7, color: 0x80d8ff, onHit: 'slow' },
  imp:    { hp: 40,  speed: 5.0, radius: 0.45, scale: 0.75, dmg: 9, range: 1.6, windup: 0.4, cooldown: 0.9, score: 150, ember: 6, color: 0xff6020, trail: true },
  lurker: { hp: 64,  speed: 0, radius: 0.6, scale: 1.1, dmg: 16, range: 14, windup: 0.9, cooldown: 2.2, score: 175, ember: 8, color: 0x30e0c0, spikes: true },
  thorn:  { hp: 60,  speed: 0, radius: 0.6, scale: 1.1, dmg: 16, range: 14, windup: 0.95, cooldown: 2.4, score: 170, ember: 8, color: 0x70ff60, spikes: true },
  star:   { hp: 38,  speed: 4.4, radius: 0.5, scale: 0.9, dmg: 14, range: 13, windup: 0.6, cooldown: 1.8, score: 180, ember: 8, color: 0xd090ff, ranged: true, blink: true },
  shard:  { hp: 22,  speed: 6.2, radius: 0.45, scale: 0.8, dmg: 20, range: 2.0, windup: 0.6, cooldown: 1, score: 120, ember: 4, color: 0xffc030, explode: true },
  wisp:   { hp: 32,  speed: 4.2, radius: 0.5,  scale: 0.9, dmg: 12, range: 13,  windup: 0.7, cooldown: 2.2, score: 150, ember: 8, color: 0x3ad0ff, ranged: true },
  warden: { hp: 2200, speed: 3.0, radius: 2.2, scale: 3.2, dmg: 28, range: 4.5, windup: 1.0, cooldown: 1.4, score: 5000, ember: 0, color: 0xff5a2a, boss: true },
};

// Shared materials/geometries (one compile, many enemies)
const shared = {};
function mats(color) {
  const key = 'm' + color;
  if (!shared[key]) {
    shared[key] = {
      body: new THREE.MeshStandardMaterial({ color: 0x1a1224, roughness: 0.25, metalness: 0.7, flatShading: true }),
      glow: new THREE.MeshStandardMaterial({ color: 0x000000, emissive: color, emissiveIntensity: 3, flatShading: true }),
    };
  }
  return shared[key];
}

function buildModel(realType, cfg) {
  const type = MODEL[realType] || realType;
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  // per-instance body material so we can flash it on hit
  const m = mats(cfg.color);
  const bodyMat = m.body.clone();
  const glowMat = m.glow.clone();
  const parts = { root, body, bodyMat, glowMat, arms: [] };
  const add = (geo, mat, x, y, z, parent = body) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.castShadow = true; parent.add(o); return o; };

  if (type === 'husk' || type === 'brute') {
    const torso = add(new THREE.DodecahedronGeometry(0.45, 0), bodyMat, 0, 1.0, 0); torso.scale.set(1, 1.25, 0.85);
    const head = add(new THREE.OctahedronGeometry(0.28, 0), bodyMat, 0, 1.65, 0.05); head.scale.set(1, 1.2, 1);
    parts.head = head;
    for (const sx of [-0.1, 0.1]) add(new THREE.SphereGeometry(0.05, 5, 4), glowMat, sx, 1.68, 0.25);
    // glowing core crack
    add(new THREE.OctahedronGeometry(0.16, 0), glowMat, 0, 1.05, 0.33);
    // shard spikes on back
    for (let i = 0; i < 3; i++) { const s = add(new THREE.ConeGeometry(0.1, 0.5, 4), glowMat, (i - 1) * 0.18, 1.35, -0.3); s.rotation.x = -0.8; }
    for (const sx of [-1, 1]) {
      const pivot = new THREE.Group(); pivot.position.set(sx * 0.5, 1.3, 0); body.add(pivot);
      const arm = add(new THREE.ConeGeometry(0.13, 0.9, 5), bodyMat, 0, -0.45, 0, pivot); arm.rotation.x = Math.PI;
      const claw = add(new THREE.ConeGeometry(0.08, 0.35, 4), glowMat, 0, -0.95, 0.05, pivot); claw.rotation.x = Math.PI;
      parts.arms.push(pivot);
    }
    for (const sx of [-1, 1]) { const l = add(new THREE.CylinderGeometry(0.09, 0.14, 0.7, 5), bodyMat, sx * 0.2, 0.35, 0); parts.arms.length; l.userData.leg = sx; }
  } else if (type === 'shard') {
    const core = add(new THREE.IcosahedronGeometry(0.42, 0), bodyMat, 0, 0.7, 0);
    parts.core = core;
    for (let i = 0; i < 10; i++) {
      const sp = add(new THREE.ConeGeometry(0.09, 0.55, 4), glowMat, 0, 0.7, 0);
      const d = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).normalize();
      sp.position.addScaledVector(d, 0.42); sp.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
    }
    for (const sx of [-0.12, 0.12]) add(new THREE.SphereGeometry(0.05, 5, 4), glowMat, sx, 0.8, 0.38);
  } else if (type === 'wisp') {
    const core = add(new THREE.IcosahedronGeometry(0.42, 0), bodyMat, 0, 0, 0);
    parts.core = core;
    add(new THREE.OctahedronGeometry(0.22, 0), glowMat, 0, 0, 0.3);
    parts.ring = new THREE.Group(); body.add(parts.ring);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const sh = add(new THREE.TetrahedronGeometry(0.16, 0), glowMat, Math.cos(a) * 0.75, 0, Math.sin(a) * 0.75, parts.ring);
      sh.rotation.set(a, a * 2, 0);
    }
    body.position.y = 2.2;
  } else if (type === 'warden') {
    const torso = add(new THREE.DodecahedronGeometry(0.6, 0), bodyMat, 0, 1.35, 0); torso.scale.set(1.2, 1.1, 0.9);
    const pelvis = add(new THREE.DodecahedronGeometry(0.38, 0), bodyMat, 0, 0.75, 0);
    const head = add(new THREE.OctahedronGeometry(0.3, 0), bodyMat, 0, 2.15, 0.1); head.scale.set(1.1, 1, 1);
    parts.head = head;
    for (const sx of [-1, 1]) {
      const horn = add(new THREE.ConeGeometry(0.08, 0.6, 4), glowMat, sx * 0.25, 2.45, 0); horn.rotation.z = -sx * 0.6;
      add(new THREE.SphereGeometry(0.06, 5, 4), glowMat, sx * 0.12, 2.18, 0.35);
    }
    parts.core = add(new THREE.OctahedronGeometry(0.25, 0), glowMat, 0, 1.4, 0.5);
    // floating shoulder crystals
    parts.orbit = new THREE.Group(); parts.orbit.position.y = 1.6; body.add(parts.orbit);
    for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2; const c = add(new THREE.OctahedronGeometry(0.22, 0), glowMat, Math.cos(a) * 1.3, 0, Math.sin(a) * 1.3, parts.orbit); c.scale.y = 2; }
    for (const sx of [-1, 1]) {
      const pivot = new THREE.Group(); pivot.position.set(sx * 0.85, 1.7, 0); body.add(pivot);
      const up = add(new THREE.DodecahedronGeometry(0.28, 0), bodyMat, 0, -0.35, 0, pivot); up.scale.y = 1.6;
      const fist = add(new THREE.DodecahedronGeometry(0.33, 0), bodyMat, 0, -0.95, 0.05, pivot);
      add(new THREE.OctahedronGeometry(0.12, 0), glowMat, 0, -0.95, 0.32, pivot);
      parts.arms.push(pivot);
    }
    for (const sx of [-1, 1]) add(new THREE.CylinderGeometry(0.16, 0.24, 0.8, 5), bodyMat, sx * 0.3, 0.38, 0);
  }
  mergeStatic(root, new Set([parts.core, parts.head].filter(Boolean)));
  root.scale.setScalar(cfg.scale);
  // telegraph ring on the ground (shows attack area during windup)
  const teleMat = new THREE.MeshBasicMaterial({ color: TELE.highContrast ? 0xffee40 : cfg.color, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  // diagonal stripes + a bright rim so the danger zone reads without relying on hue
  teleMat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vRing;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRing = position.xy;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vRing;').replace('#include <dithering_fragment>', `#include <dithering_fragment>
      float rr = length(vRing);
      float stripe = step(0.5, fract((gl_FragCoord.x + gl_FragCoord.y) / 16.0));
      float rim = smoothstep(0.88, 0.97, rr);
      gl_FragColor.a *= 0.45 + 0.35 * stripe + rim * 1.2;`);
  };
  teleMat.customProgramCacheKey = () => 'tele';
  const tele = new THREE.Mesh(new THREE.RingGeometry(0.0, 1, 32), teleMat);
  tele.rotation.x = -Math.PI / 2; tele.position.y = 0.08;
  parts.tele = tele;
  return parts;
}

export class Enemy {
  constructor(game, type, x, z, opts = {}) {
    this.game = game; this.type = type;
    const cfg = { ...TYPES[type] };
    const tier = opts.tier ?? 0, floor = game.floor || 1;
    cfg.hp = Math.round(cfg.hp * (1 + tier * 0.35) * BAL.enemyHp(floor));
    cfg.dmg = Math.round(cfg.dmg * (1 + tier * 0.2) * BAL.enemyDmg(floor));
    this.level = (floor - 1) * 6 + BASE_LV[type] + tier * 2;
    if (cfg.boss) {
      // each floor's boss wears its floor's colors and has a signature move
      const sp = game.world.theme.special;
      this.signature = sp || null;
      if (sp) cfg.color = TYPES[sp].color;
    }
    this.name = cfg.boss ? bossName(floor) : NAMES[type];
    this.exp = Math.round(EXP[type] * BAL.enemyExp(floor) * (1 + tier * 0.25));
    this.cfg = cfg;
    this.hp = cfg.hp; this.maxHp = cfg.hp;
    this.pos = new THREE.Vector3(x, game.world.height(x, z), z);
    this.vel = new THREE.Vector3();
    this.yaw = Math.random() * Math.PI * 2;
    this.radius = cfg.radius;
    this.state = 'spawn'; this.t = 0; this.cd = 0.6 + Math.random();
    this.flash = 0; this.stagger = 0; this.dead = false; this.removeT = 0; this.burn = 0; this.burnTick = 0;
    this.trial = !!opts.trial;
    this.phase = 1; this.attackKind = null; this.strafe = Math.random() < 0.5 ? 1 : -1;
    this.m = buildModel(type, cfg);
    this.model = MODEL[type] || type;
    if (cfg.shielded) {
      const sh = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.1, 0.12), new THREE.MeshStandardMaterial({ color: 0x5a5070, metalness: 0.7, roughness: 0.35, emissive: 0x402060, emissiveIntensity: 0.4, flatShading: true }));
      sh.position.set(0.05, 1.05, 0.55); sh.castShadow = true;
      this.m.body.add(sh); this.shieldMesh = sh; this.guardBroken = 0;
    }
    game.scene.add(this.m.root);
    game.scene.add(this.m.tele);
    this.m.root.position.copy(this.pos);
    this.m.root.position.y -= 2.5 * cfg.scale; // emerge from the ground
    game.fx.emit(x, this.pos.y + 0.3, z, { count: cfg.boss ? 80 : 18, color: cfg.color, speed: cfg.boss ? 9 : 4, up: 3, size: 0.5, life: 0.9, gravity: 3 });
    this.spawnDur = cfg.boss ? 2.4 : 0.8;
  }

  get alive() { return !this.dead; }

  // elite affixes: shielded / hasted / vampiric
  applyAffix(kind) {
    this.affix = kind; this.name = { shielded: 'Shielded', hasted: 'Hasted', vampiric: 'Vampiric' }[kind] + ' ' + this.name;
    this.exp *= 2; this.cfg.score *= 2; this.cfg.ember *= 2;
    if (kind === 'hasted') { this.cfg.speed *= 1.5; this.cfg.cooldown *= 0.6; this.cfg.windup *= 0.75; }
    if (kind === 'shielded') {
      this.shield = this.maxHp * 0.4;
      const bub = new THREE.Mesh(new THREE.IcosahedronGeometry(1.25, 1), new THREE.MeshBasicMaterial({ color: 0x80c8ff, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, wireframe: true }));
      bub.position.y = 1; this.m.root.add(bub); this.bubble = bub;
    }
    if (kind === 'vampiric') this.m.glowMat.emissive.setHex(0xff1030);
  }

  takeHit(dmg, dir, kb) {
    if (this.dead || this.state === 'spawn') return false;
    if (this.cfg.shielded && !(this.guardBroken > 0) && dir) {
      const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
      if (dir.x * fx + dir.z * fz < -0.35) {
        // hit from the front: heavy blows break the guard, light ones bounce off
        const g = this.game, sp = new THREE.Vector3(this.pos.x + fx * 0.8, this.pos.y + 1.1 * this.cfg.scale, this.pos.z + fz * 0.8);
        if (kb >= 12) {
          this.guardBroken = 3.5; this.shieldMesh.visible = false;
          g.fx.emit(sp.x, sp.y, sp.z, { count: 40, color: 0xc0a0ff, speed: 8, size: 0.4, life: 0.5, gravity: 8 });
          g.dmg.spawn(sp, 'GUARD BREAK', 'switch'); g.audio.play('shatter');
          this.state = 'stagger'; this.t = 0; this.stagger = 1.2; this.hideTele();
        } else {
          dmg = Math.max(1, Math.round(dmg * 0.15));
          g.fx.emit(sp.x, sp.y, sp.z, { count: 10, color: 0xffffff, speed: 6, size: 0.25, life: 0.25, gravity: 4 });
          if (!this.blockFx || g.world.time - this.blockFx > 0.6) { this.blockFx = g.world.time; g.dmg.spawn(sp, 'BLOCK', 'parry'); }
          this.hp -= dmg; this.flash = 0.05;
          if (this.hp <= 0) { this.die(); return true; }
          return false;
        }
      }
    }
    if (this.shield > 0) {
      dmg = Math.round(dmg * 0.5); this.shield -= dmg;
      if (this.shield <= 0 && this.bubble) {
        this.m.root.remove(this.bubble); this.bubble.geometry.dispose(); this.bubble.material.dispose(); this.bubble = null;
        this.game.fx.emit(this.pos.x, this.pos.y + 1.2, this.pos.z, { count: 40, color: 0x80c8ff, speed: 7, size: 0.4, life: 0.5 });
        this.game.audio.play('shatter');
      }
    }
    this.hp -= dmg;
    this.flash = 0.12;
    const resist = this.cfg.boss ? 0.15 : this.type === 'brute' ? 0.45 : 1;
    this.vel.x += dir.x * kb * resist; this.vel.z += dir.z * kb * resist;
    if (!this.cfg.boss && (this.state === 'windup' ? this.type !== 'brute' : true)) {
      // light enemies get interrupted; brutes only stagger from big hits
      if (this.type !== 'brute' || kb > 10) { this.state = 'stagger'; this.t = 0; this.stagger = this.type === 'brute' ? 0.35 : 0.45; this.hideTele(); }
    }
    if (this.hp <= 0) { this.die(); return true; }
    return false;
  }

  hideTele() { this.m.tele.material.opacity = 0; }

  die() {
    this.dead = true; this.state = 'dead'; this.t = 0;
    this.hideTele();
    const p = this.pos, s = this.cfg.scale;
    this.game.fx.emit(p.x, p.y + 1 * s, p.z, { count: this.cfg.boss ? 300 : 40, color: this.cfg.color, speed: this.cfg.boss ? 16 : 8, up: 4, size: this.cfg.boss ? 0.9 : 0.5, life: this.cfg.boss ? 2 : 1.0, gravity: 8, jitter: s });
    this.game.fx.emit(p.x, p.y + 1 * s, p.z, { count: 20, color: 0x2a1a3a, speed: 6, up: 5, size: 0.7, life: 0.8, gravity: 14, jitter: s });
    this.game.shatter(this);
    this.game.onEnemyKilled(this);
  }

  dispose() {
    this.game.scene.remove(this.m.root); this.game.scene.remove(this.m.tele);
    this.m.bodyMat.dispose(); this.m.glowMat.dispose(); this.m.tele.material.dispose();
  }

  update(dt) {
    const g = this.game, cfg = this.cfg, m = this.m;
    const player = this.target = g.targetFor(this);
    this.t += dt; this.flash = Math.max(0, this.flash - dt);
    if (this.guardBroken > 0) { this.guardBroken -= dt; if (this.guardBroken <= 0 && this.shieldMesh) this.shieldMesh.visible = true; }
    this.cd = Math.max(0, this.cd - dt);

    if (this.state === 'dead') {
      this.removeT += dt;
      m.root.scale.setScalar(cfg.scale * Math.max(0.001, 1 - this.removeT * 4));
      m.root.rotation.z += dt * 6;
      return this.removeT > 0.25;
    }

    if (this.burn > 0 && this.state !== 'spawn') {
      this.burn -= dt; this.burnTick -= dt;
      if (Math.random() < dt * 20) g.fx.emit(this.pos.x, this.pos.y + cfg.scale, this.pos.z, { count: 1, color: 0xff7020, speed: 1, up: 2, size: 0.5, life: 0.5, gravity: -1, jitter: cfg.radius * 1.5 });
      if (this.burnTick <= 0) { this.burnTick = 0.5; g.burnTick(this); if (this.dead) return false; }
    }
    const toP = new THREE.Vector3(player.pos.x - this.pos.x, 0, player.pos.z - this.pos.z);
    const dist = toP.length(); if (dist > 1e-4) toP.divideScalar(dist);
    const targetYaw = Math.atan2(toP.x, toP.z);
    let speed = 0;

    switch (this.state) {
      case 'spawn': {
        const k = clamp(this.t / this.spawnDur, 0, 1);
        m.root.position.copy(this.pos); m.root.position.y -= (1 - k) * (1 - k) * 2.5 * cfg.scale;
        if (Math.random() < 0.5) g.fx.emit(this.pos.x, this.pos.y + 0.2, this.pos.z, { count: 2, color: cfg.color, speed: 2, up: 2, size: 0.4, life: 0.6, gravity: 1, jitter: cfg.radius * 2 });
        if (k >= 1) { this.state = 'chase'; this.t = 0; if (cfg.boss) { g.audio.play('roar'); g.shake(1.2); } }
        this.yaw = angleDamp(this.yaw, targetYaw, 4, dt);
        m.root.rotation.y = this.yaw;
        return false;
      }
      case 'stagger':
        if (this.t > this.stagger) { this.state = 'chase'; this.t = 0; }
        break;
      case 'chase': {
        if (player.dead) { speed = 0; break; }
        this.yaw = angleDamp(this.yaw, targetYaw, cfg.boss ? 3 : 7, dt);
        if (cfg.spikes) {
          // Thornling: burrows toward the target, surfaces and erupts spikes under them
          this.burrowT = (this.burrowT || 0) - dt;
          if (dist > 11 && this.burrowT <= 0) {
            this.burrowT = 3;
            const a = Math.random() * Math.PI * 2;
            g.fx.emit(this.pos.x, this.pos.y + 0.3, this.pos.z, { count: 20, color: 0x6a4a2a, speed: 4, up: 3, size: 0.5, life: 0.6, gravity: 8 });
            this.pos.x = player.pos.x + Math.cos(a) * 7; this.pos.z = player.pos.z + Math.sin(a) * 7;
            g.fx.emit(this.pos.x, g.world.height(this.pos.x, this.pos.z) + 0.3, this.pos.z, { count: 20, color: 0x6a4a2a, speed: 4, up: 3, size: 0.5, life: 0.6, gravity: 8 });
          }
          if (this.cd <= 0 && dist < cfg.range) { this.spikePos = player.pos.clone(); this.beginAttack('spikes'); }
        } else if (cfg.ranged) {
          if (cfg.blink && dist < 4.5 && !(this.blinkCd > 0)) {
            // Star Wisp: blink away when cornered
            this.blinkCd = 4;
            g.fx.emit(this.pos.x, this.pos.y + 2, this.pos.z, { count: 30, color: cfg.color, speed: 6, size: 0.4, life: 0.5, gravity: 0 });
            const a = Math.atan2(-toP.z, -toP.x) + (Math.random() - 0.5);
            this.pos.x += Math.cos(a) * 10; this.pos.z += Math.sin(a) * 10;
            g.fx.emit(this.pos.x, this.pos.y + 2, this.pos.z, { count: 30, color: cfg.color, speed: 6, size: 0.4, life: 0.5, gravity: 0 });
          }
          this.blinkCd = Math.max(0, (this.blinkCd || 0) - dt);
          // keep preferred distance, strafe, shoot
          const pref = 9;
          const f = dist > pref + 2 ? 1 : dist < pref - 3 ? -1 : 0;
          const side = new THREE.Vector3(-toP.z, 0, toP.x).multiplyScalar(this.strafe * 0.7);
          const d = toP.clone().multiplyScalar(f).add(side).normalize();
          this.vel.x = damp(this.vel.x, d.x * cfg.speed, 4, dt); this.vel.z = damp(this.vel.z, d.z * cfg.speed, 4, dt);
          if (Math.random() < dt * 0.3) this.strafe *= -1;
          if (this.cd <= 0 && dist < cfg.range + 4) this.beginAttack('shoot');
        } else if (cfg.boss) {
          speed = dist > 4 ? cfg.speed * (this.phase === 2 ? 1.3 : 1) : 0;
          if (this.cd <= 0) {
            const r = Math.random();
            if (dist < 6) this.beginAttack(r < 0.6 ? 'slam' : 'sweep');
            else if (r < 0.35) this.beginAttack('barrage');
            else if (r < 0.6) this.beginAttack('charge');
            else if (this.signature && r < 0.72) this.beginAttack('signature');
            else if (this.phase === 3 && r < 0.75) this.beginAttack('meteor');
            else if (r < 0.8 && g.countAlive() < 6) this.beginAttack('summon');
            else this.beginAttack('slam');
          }
        } else {
          speed = dist > cfg.range * 0.8 ? cfg.speed : 0;
          if (cfg.trail && speed > 0) {
            this.trailT = (this.trailT || 0) - dt;
            if (this.trailT <= 0) { this.trailT = 0.35; g.spawnFirePatch(this.pos.x, this.pos.z); }
          }
          // light flanking: approach at an angle depending on index
          if (dist < cfg.range + 0.4 && this.cd <= 0) this.beginAttack(cfg.explode ? 'explode' : 'melee');
        }
        break;
      }
      case 'windup': {
        this.yaw = angleDamp(this.yaw, targetYaw, this.attackKind === 'charge' ? 6 : 3, dt);
        const k = clamp(this.t / this.windupDur, 0, 1);
        const tele = m.tele;
        tele.material.opacity = 0.2 + k * 0.5;
        const tr = this.attackRadius();
        tele.scale.setScalar(tr * (0.3 + 0.7 * k));
        if (this.attackKind === 'spikes') tele.position.set(this.spikePos.x, g.world.height(this.spikePos.x, this.spikePos.z) + 0.1, this.spikePos.z);
        else tele.position.set(this.pos.x + Math.sin(this.yaw) * this.teleOffset(), this.pos.y + 0.1, this.pos.z + Math.cos(this.yaw) * this.teleOffset());
        if (this.t >= this.windupDur) { this.executeAttack(dist, toP); }
        break;
      }
      case 'charging': {
        const f = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
        this.vel.x = f.x * 22; this.vel.z = f.z * 22;
        if (Math.random() < 0.8) g.fx.emit(this.pos.x, this.pos.y + 1, this.pos.z, { count: 3, color: cfg.color, speed: 2, up: 1, size: 0.8, life: 0.5, gravity: 0, jitter: 2 });
        if (dist < cfg.radius + player.radius + 0.6 && !this.chargeHit) { this.chargeHit = true; g.hurtEntity(player, cfg.dmg, this.pos, 16); }
        if (this.t > 0.7) { this.state = 'recover'; this.t = 0; this.vel.multiplyScalar(0.2); }
        break;
      }
      case 'recover':
        if (this.t > (cfg.boss ? (this.phase === 2 ? 0.8 : 1.2) : 0.5)) { this.state = 'chase'; this.t = 0; }
        break;
    }

    if (this.state === 'chase' && speed > 0 && !cfg.ranged) {
      const f = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
      this.vel.x = damp(this.vel.x, f.x * speed, 6, dt); this.vel.z = damp(this.vel.z, f.z * speed, 6, dt);
    } else if (this.state !== 'charging' && !cfg.ranged) {
      this.vel.x = damp(this.vel.x, 0, 6, dt); this.vel.z = damp(this.vel.z, 0, 6, dt);
    } else if (cfg.ranged && this.state !== 'chase') {
      this.vel.x = damp(this.vel.x, 0, 5, dt); this.vel.z = damp(this.vel.z, 0, 5, dt);
    }

    const prevX = this.pos.x, prevZ = this.pos.z;
    this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt;
    if (g.world.blocked(this.pos.x, this.pos.z)) { this.pos.x = prevX; this.pos.z = prevZ; }
    g.world.collide(this.pos, this.radius * 0.7);
    this.pos.y = Math.max(g.world.height(this.pos.x, this.pos.z), -0.6);

    this.animate(dt);
    return false;
  }

  attackRadius() {
    const k = this.attackKind;
    if (k === 'slam') return this.phase === 2 ? 9 : 7;
    if (k === 'sweep') return 6;
    if (k === 'melee') return this.cfg.range * (this.type === 'brute' ? 1.1 : 1);
    if (k === 'charge') return 2.5;
    if (k === 'explode') return 3.2;
    if (k === 'spikes') return 2.3;
    if (k === 'signature') return this.signature === 'rime' ? 9 : this.signature === 'imp' ? 12 : 4;
    if (k === 'meteor') return 3;
    return 1.5;
  }
  teleOffset() { if (this.attackKind === 'signature' && this.signature === 'rime') return 5; return this.attackKind === 'melee' ? this.cfg.range * 0.5 : this.attackKind === 'sweep' ? 1.5 : 0; }

  beginAttack(kind) {
    this.attackKind = kind; this.state = 'windup'; this.t = 0;
    const base = this.cfg.windup;
    this.windupDur = kind === 'shoot' ? base : kind === 'charge' ? 0.8 : kind === 'summon' ? 1.0 : kind === 'barrage' ? 0.9 : base;
    if (this.cfg.boss && this.phase === 2) this.windupDur *= 0.75;
    if (kind !== 'shoot') this.game.audio.play('windup');
    if (kind === 'shoot') this.m.tele.material.opacity = 0;
  }

  executeAttack(dist, toP) {
    const g = this.game, cfg = this.cfg, p = this.pos;
    this.hideTele();
    this.state = 'recover'; this.t = 0; this.cd = cfg.cooldown * (0.8 + Math.random() * 0.5);
    const f = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    switch (this.attackKind) {
      case 'melee': {
        const hx = p.x + f.x * this.teleOffset(), hz = p.z + f.z * this.teleOffset();
        const T = this.target || g.player;
        const d = Math.hypot(T.pos.x - hx, T.pos.z - hz);
        this.vel.x += f.x * 6; this.vel.z += f.z * 6;
        if (this.type === 'brute') { g.shake(0.5); g.audio.play('slam'); g.shockwaves.spawn(hx, p.y, hz, { color: cfg.color, maxR: this.attackRadius(), life: 0.35 }); g.fx.ring(hx, p.y + 0.2, hz, { color: cfg.color, count: 24, speed: 8 }); }
        if (d < this.attackRadius() + T.radius) {
          g.hurtEntity(T, cfg.dmg, p, this.type === 'brute' ? 14 : 7, this);
          if (this.parried) { this.parried = false; break; }
          if (this.affix === 'vampiric') { this.hp = Math.min(this.maxHp, this.hp + cfg.dmg * 0.6); g.fx.emit(this.pos.x, this.pos.y + 1.5, this.pos.z, { count: 10, color: 0xff2040, speed: 2, up: 2, size: 0.4, life: 0.6, gravity: -1 }); }
          if (cfg.onHit === 'slow' && T === g.player) g.applyStatus('slow', 2.5, this.type);
        }
        break;
      }
      case 'shoot': {
        const n = 1;
        for (let i = 0; i < n; i++) g.spawnProjectile(p.x, p.y + 2.2, p.z, (this.target || g.player).pos, 13, cfg.dmg, cfg.color);
        g.audio.play('enemyShoot');
        break;
      }
      case 'slam': case 'sweep': {
        g.shake(this.attackKind === 'slam' ? 1.0 : 0.6); g.audio.play('slam');
        const r = this.attackRadius();
        const cx = p.x + f.x * this.teleOffset(), cz = p.z + f.z * this.teleOffset();
        g.shockwaves.spawn(cx, p.y, cz, { color: cfg.color, maxR: r, life: 0.4 });
        g.fx.ring(cx, p.y + 0.3, cz, { color: cfg.color, count: 60, speed: r * 1.6, size: 0.8 });
        for (const T of g.combatants()) {
          const d = Math.hypot(T.pos.x - cx, T.pos.z - cz);
          if (d < r && T.pos.y - g.world.height(T.pos.x, T.pos.z) < 0.8) g.hurtEntity(T, cfg.dmg, p, 15);
        }
        // slam also sends a travelling ring hazard (jump over it!)
        if (this.attackKind === 'slam') g.spawnRingHazard(p.x, p.y, p.z, this.phase === 2 ? 2 : 1, cfg.dmg * 0.6, cfg.color);
        break;
      }
      case 'barrage': {
        const n = this.phase === 2 ? 11 : 7;
        const baseA = Math.atan2(toP.x, toP.z);
        for (let i = 0; i < n; i++) {
          const a = baseA + (i - (n - 1) / 2) * 0.16;
          const target = new THREE.Vector3(p.x + Math.sin(a) * 20, g.player.pos.y + 1, p.z + Math.cos(a) * 20);
          g.spawnProjectile(p.x, p.y + 4.5, p.z, target, 14, cfg.dmg * 0.5, cfg.color, i * 0.04);
        }
        g.audio.play('enemyShoot');
        break;
      }
      case 'charge':
        this.state = 'charging'; this.t = 0; this.chargeHit = false; g.audio.play('roar');
        break;
      case 'signature': {
        const T = this.target || g.player;
        if (this.signature === 'rime') {
          // Frost Breath: a wide cone in front; slows and chills
          g.audio.play('nova'); g.shake(0.6);
          for (let i = 0; i < 70; i++) {
            const a = this.yaw + (Math.random() - 0.5) * 1.1, sp = 10 + Math.random() * 12;
            g.fx.emit(p.x + Math.sin(a) * 2, p.y + 2.5, p.z + Math.cos(a) * 2, { count: 1, color: 0xc0f0ff, speed: 0, up: 0, size: 0.9, life: 0.7, gravity: 0 });
            const last = g.fx.cursor ? g.fx.cursor - 1 : g.fx.max - 1;
            g.fx.vel[last * 3] = Math.sin(a) * sp; g.fx.vel[last * 3 + 1] = -1; g.fx.vel[last * 3 + 2] = Math.cos(a) * sp; g.fx.drag[last] = 1;
          }
          for (const E of g.combatants()) {
            const dx = E.pos.x - p.x, dz = E.pos.z - p.z, d = Math.hypot(dx, dz);
            const dot = (dx * f.x + dz * f.z) / (d || 1);
            if (d < 11 && dot > Math.cos(0.6)) { g.hurtEntity(E, cfg.dmg, p, 10); if (E === g.player) g.applyStatus('slow', 3, this.type); }
          }
        } else if (this.signature === 'thorn') {
          // Bramble Chase: a chain of root spikes that follows the target
          g.audio.play('roar');
          for (let i = 0; i < (this.phase >= 2 ? 6 : 4); i++) {
            setTimeout(() => {
              if (this.dead || g.state !== 'playing') return;
              const tp = (this.target || g.player).pos, y = g.world.height(tp.x, tp.z);
              g.spawnSpikes(tp.x, y, tp.z, cfg.color);
              for (const E of g.combatants()) if (Math.hypot(E.pos.x - tp.x, E.pos.z - tp.z) < 1.8) { g.hurtEntity(E, Math.round(cfg.dmg * 0.6), tp, 3); if (E === g.player) g.applyStatus('root', 0.7, this.type); }
            }, 450 + i * 520);
          }
        } else if (this.signature === 'imp') {
          // Eruption: fire bursts out across the arena
          g.audio.play('slam'); g.shake(1);
          g.shockwaves.spawn(p.x, p.y, p.z, { color: cfg.color, maxR: 12, life: 0.6 });
          for (let i = 0; i < 26; i++) { const a = Math.random() * Math.PI * 2, r = 3 + Math.random() * 12; g.spawnFirePatch(p.x + Math.cos(a) * r, p.z + Math.sin(a) * r); }
          for (let i = 0; i < 4; i++) { const a = Math.random() * Math.PI * 2; g.spawnMeteor(T.pos.x + Math.cos(a) * 3, T.pos.z + Math.sin(a) * 3, 1 + i * 0.3, cfg.dmg * 0.7); }
        } else if (this.signature === 'lurker') {
          // Tidal Surge: three rolling rings of water — jump each one
          g.audio.play('roar'); g.shake(0.7);
          g.spawnRingHazard(p.x, p.y, p.z, this.phase >= 2 ? 4 : 3, cfg.dmg * 0.6, 0x40e0ff);
          g.fx.ring(p.x, p.y + 0.3, p.z, { count: 80, color: 0x80f0ff, speed: 14, size: 0.7, life: 0.6 });
        } else if (this.signature === 'star') {
          // Starfall Blink: vanish, reappear beside the target, then a ring of star shards
          g.fx.emit(p.x, p.y + 3, p.z, { count: 80, color: cfg.color, speed: 9, size: 0.6, life: 0.6, gravity: 0, jitter: 2 });
          const a = Math.random() * Math.PI * 2;
          this.pos.x = T.pos.x + Math.cos(a) * 6; this.pos.z = T.pos.z + Math.sin(a) * 6;
          this.pos.y = g.world.height(this.pos.x, this.pos.z);
          g.fx.emit(this.pos.x, this.pos.y + 3, this.pos.z, { count: 80, color: cfg.color, speed: 9, size: 0.6, life: 0.6, gravity: 0, jitter: 2 });
          const n = this.phase >= 2 ? 18 : 12;
          for (let i = 0; i < n; i++) {
            const b = (i / n) * Math.PI * 2;
            g.spawnProjectile(this.pos.x, this.pos.y + 2.5, this.pos.z, new THREE.Vector3(this.pos.x + Math.sin(b) * 20, this.pos.y + 1.5, this.pos.z + Math.cos(b) * 20), 11, cfg.dmg * 0.45, cfg.color, 0.25);
          }
          g.audio.play('enemyShoot');
        }
        break;
      }
      case 'spikes': {
        const sp = this.spikePos, y = g.world.height(sp.x, sp.z);
        g.audio.play('slam'); g.shake(0.3);
        g.spawnSpikes(sp.x, y, sp.z, cfg.color);
        for (const T of g.combatants()) {
          // Brine Lurkers rise under swimmers and drag them down
          if (this.type === 'lurker' && T === g.player && T.swimming && !(T.grabT > 0) && Math.hypot(T.pos.x - sp.x, T.pos.z - sp.z) < 2.3 + T.radius) { g.grabPlayer(this); continue; }
          if (Math.hypot(T.pos.x - sp.x, T.pos.z - sp.z) < 2.3 + T.radius && T.pos.y - y < 1) {
            g.hurtEntity(T, cfg.dmg, sp, 4);
            if (T === g.player) g.applyStatus('root', 1.1, this.type);
          }
        }
        break;
      }
      case 'explode': {
        g.explosion(p.x, p.y, p.z, this.attackRadius(), cfg.dmg, cfg.color, this);
        this.die();
        return;
      }
      case 'meteor': {
        g.audio.play('roar'); g.shake(0.5);
        const n = 7;
        for (let i = 0; i < n; i++) {
          const a = Math.random() * Math.PI * 2, r = i === 0 ? 0 : 2 + Math.random() * 9;
          g.spawnMeteor(g.player.pos.x + Math.cos(a) * r, g.player.pos.z + Math.sin(a) * r, 1.1 + i * 0.18, cfg.dmg * 0.8);
        }
        break;
      }
      case 'summon': {
        g.audio.play('roar'); g.shake(0.6);
        const n = this.phase === 2 ? 4 : 3;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2 + Math.random();
          g.spawnEnemy(i === 0 && this.phase === 2 ? 'wisp' : 'husk', p.x + Math.cos(a) * 6, p.z + Math.sin(a) * 6, { tier: 1 });
        }
        break;
      }
    }
  }

  animate(dt) {
    const m = this.m, cfg = this.cfg, tt = this.game.world.time + this.pos.x;
    m.root.position.copy(this.pos);
    m.root.rotation.y = this.yaw;
    const sp = Math.hypot(this.vel.x, this.vel.z);
    const walk = Math.sin(tt * (5 + sp)) * clamp(sp / 3, 0, 1);
    const wind = this.state === 'windup' ? clamp(this.t / this.windupDur, 0, 1) : 0;

    if (this.model === 'shard') {
      m.core.rotation.y += dt * (4 + wind * 30);
      m.body.rotation.y += dt * (3 + wind * 25);
      m.body.position.y = Math.abs(Math.sin(tt * 12)) * 0.25;
      const s = 1 + wind * 0.5; m.body.scale.setScalar(s);
      m.glowMat.emissiveIntensity = 3 + wind * 10 * (Math.sin(tt * 40) > 0 ? 1 : 0.3);
    } else if (this.model === 'wisp') {
      m.body.position.y = 2.2 + Math.sin(tt * 2) * 0.3;
      m.ring.rotation.y += dt * (2 + wind * 10);
      m.core.rotation.x += dt; m.core.rotation.y += dt * 1.3;
      m.glowMat.emissiveIntensity = 3 + wind * 6;
    } else {
      m.body.position.y = Math.abs(walk) * 0.06;
      m.body.rotation.z = walk * 0.08;
      if (m.arms.length) {
        const [a, b] = m.arms;
        if (this.state === 'windup') {
          const lift = this.attackKind === 'slam' || this.type === 'brute' ? -2.8 : -1.8;
          a.rotation.x = lift * wind; b.rotation.x = lift * wind;
          m.body.rotation.x = -0.25 * wind;
        } else if (this.state === 'recover' && this.t < 0.25) {
          a.rotation.x = damp(a.rotation.x, 0.9, 25, dt); b.rotation.x = damp(b.rotation.x, 0.9, 25, dt);
          m.body.rotation.x = damp(m.body.rotation.x, 0.35, 25, dt);
        } else {
          a.rotation.x = damp(a.rotation.x, walk * 0.6, 8, dt); b.rotation.x = damp(b.rotation.x, -walk * 0.6, 8, dt);
          m.body.rotation.x = damp(m.body.rotation.x, this.state === 'stagger' ? -0.4 : 0.1, 10, dt);
        }
      }
      m.glowMat.emissiveIntensity = 2.5 + wind * 6 + (cfg.boss && this.phase === 2 ? Math.sin(tt * 8) * 1.5 + 1.5 : 0);
      if (cfg.boss && m.core) { const open = this.state === 'recover'; m.core.scale.setScalar(open ? 1.6 + Math.sin(tt * 20) * 0.2 : 1); }
      if (m.orbit) m.orbit.rotation.y += dt * (this.phase === 2 ? 3 : 1.2);
    }
    if (this.bubble) { this.bubble.rotation.y += dt; this.bubble.material.opacity = 0.15 + Math.sin(tt * 4) * 0.07; }
    // hit flash
    m.bodyMat.emissive.setHex(this.flash > 0 ? 0xffffff : 0x000000);
    m.bodyMat.emissiveIntensity = this.flash > 0 ? 1.2 : 0;
  }
}

export { TYPES };
