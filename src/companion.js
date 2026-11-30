// Seren: an AI sword ally who joins from Floor 2. Reuses the hero rig, driven by a tiny AI "input".
import * as THREE from 'three';
import { Player } from './player.js';

export const ALLY_NAME = 'Seren';

class AIInput {
  constructor() { this.move = { x: 0, y: 0 }; this.pressed = new Set(); }
  consume(a) { if (this.pressed.has(a)) { this.pressed.delete(a); return true; } return false; }
  clear() { this.pressed.clear(); }
}

export class Companion {
  constructor(game) {
    this.game = game;
    this.body = new Player(game.scene);
    const b = this.body;
    b.isAlly = true; b.name = ALLY_NAME;
    // recolor the rig: teal cloak, pale cape, cyan eyes
    b.root.traverse((o) => {
      if (!o.isMesh || !o.material.color) return;
      const hex = o.material.color.getHex();
      if (hex === 0x24406e) { o.material = o.material.clone(); o.material.color.setHex(0x1f6a5a); }
      else if (hex === 0xc8402a) { o.material = o.material.clone(); o.material.color.setHex(0xe8e4f4); }
    });
    b.eyeMat.emissive.setHex(0x60f0ff);
    b.light.color.setHex(0x60f0ff);
    b.equip({ uid: 'ally', name: 'Tidesong', rarity: 'rare', atk: 0, crit: 5, cdr: 0, color: 0x50e0ff });
    b.skillSlots = ['sweep', null];
    b.radius = 0.45;
    this.input = new AIInput();
    this.reviveT = 0; this.thinkT = 0; this.target = null;
    this.setActive(false);
  }

  setActive(on) {
    this.active = on;
    this.body.root.visible = on; this.body.trail.visible = on;
    this.body.light.visible = on;
  }

  spawnNear(pos) {
    const b = this.body, g = this.game;
    b.pos.set(pos.x + 2.5, 0, pos.z + 2); b.pos.y = g.world.height(b.pos.x, b.pos.z);
    b.vel.set(0, 0, 0); b.dead = false; b.attack = null; b.skill = null; b.postDelay = 0;
    this.scale();
    b.hp = b.maxHp; b.root.visible = true;
  }

  // ally keeps pace with the hero's level and the floor
  scale() {
    const g = this.game, b = this.body, lv = g.player.level;
    b.level = lv;
    b.maxHp = 90 + lv * 7 + (g.floor - 1) * 25;
    b.damageMul = 0.55 + lv * 0.03;
    b.speedMul = 1.05;
  }

  get alive() { return this.active && !this.body.dead; }

  update(dt) {
    if (!this.active) return;
    const g = this.game, b = this.body, hero = g.player;
    if (b.dead) {
      this.reviveT -= dt;
      if (this.reviveT <= 0) {
        this.spawnNear(hero.pos); b.hp = Math.round(b.maxHp * 0.5); b.invuln = 2;
        g.fx.emit(b.pos.x, b.pos.y + 1, b.pos.z, { count: 60, color: 0x60f0ff, speed: 5, up: 5, size: 0.5, life: 1, gravity: -1 });
        g.banner(`${ALLY_NAME} is back`, '', 1.4);
      }
      return;
    }
    // teleport back if left far behind (e.g. after a long run)
    if (b.pos.distanceTo(hero.pos) > 45) this.spawnNear(hero.pos);

    this.thinkT -= dt;
    if (this.thinkT <= 0) {
      this.thinkT = 0.25;
      // pick the enemy closest to the hero (protect them), within reach
      let best = null, bd = 18;
      for (const e of g.enemies) {
        if (e.dead || e.state === 'spawn') continue;
        const d = e.pos.distanceTo(hero.pos);
        if (d < bd) { bd = d; best = e; }
      }
      this.target = best;
    }
    const inp = this.input; inp.clear();
    let tx, tz, want;
    if (this.target && !this.target.dead) {
      const e = this.target;
      const dx = e.pos.x - b.pos.x, dz = e.pos.z - b.pos.z, d = Math.hypot(dx, dz);
      want = d - e.radius > 1.8;
      tx = dx; tz = dz;
      if (!want) {
        if (!b.attack && Math.random() < dt * 6) inp.pressed.add('attack');
        else if (b.attack) inp.pressed.add('attack');
        if (Math.random() < dt * 0.6) inp.pressed.add('skill1');
      }
      // dodge telegraphed attacks
      if (e.state === 'windup' && d < e.attackRadius() + 1 && Math.random() < dt * 4) {
        inp.pressed.add('dash'); tx = -dx; tz = -dz; want = true;
      }
    } else {
      // follow: stay a few meters behind-left of the hero
      const f = hero.forward();
      const fx = hero.pos.x - f.x * 2.5 + f.z * 1.8, fz = hero.pos.z - f.z * 2.5 - f.x * 1.8;
      tx = fx - b.pos.x; tz = fz - b.pos.z;
      want = Math.hypot(tx, tz) > 1.2;
      if (Math.hypot(tx, tz) > 9) inp.pressed.add('dash');
    }
    if (want) { const l = Math.hypot(tx, tz) || 1; inp.move.x = tx / l; inp.move.y = -tz / l; } // camYaw = 0 mapping
    else { inp.move.x = 0; inp.move.y = 0; }
    b.update(dt, inp, 0, g);
  }

  hurt(dmg, from, kb) {
    const b = this.body, g = this.game;
    if (b.invuln > 0 || b.dead) return;
    b.hp -= dmg; b.invuln = 0.6; b.hurtT = 0.6;
    const dir = new THREE.Vector3(b.pos.x - from.x, 0, b.pos.z - from.z).normalize();
    b.vel.x += dir.x * kb; b.vel.z += dir.z * kb;
    b.attack = null;
    g.dmg.spawn(new THREE.Vector3(b.pos.x, b.pos.y + 2, b.pos.z), '-' + dmg, 'hurt');
    if (b.hp <= 0) {
      b.hp = 0; b.dead = true; b.root.visible = false; this.reviveT = 12;
      g.fx.emit(b.pos.x, b.pos.y + 1, b.pos.z, { count: 80, color: 0x60f0ff, speed: 7, up: 4, size: 0.5, life: 1.2, gravity: 4 });
      g.banner(`${ALLY_NAME} is down`, 'Back in 12 seconds', 1.8);
    }
  }
}
