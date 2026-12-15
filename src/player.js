import * as THREE from 'three';
import { damp, angleDamp, clamp } from './noise.js';
import { SKILLS } from './skills.js';
import { STARTER } from './loot.js';
import { mergeStatic } from './merge.js';
import { BAL } from './balance.js';

// Weapon classes reshape the basic combo. Rapier: quick precise thrusts. Greatsword: slow, wide, heavy.
export const CLASSES = {
  sword: { name: 'Sword', dur: 1, dmg: 1, range: 0, arc: 1, kb: 1, crit: 0, move: 0.25, blade: [1, 1], poses: null },
  rapier: { name: 'Rapier', dur: 0.72, dmg: 0.78, range: 0.4, arc: 0.55, kb: 0.6, crit: 10, move: 0.45, blade: [0.45, 1.18],
    poses: [{ from: [-0.9, 0.4, -0.5], to: [-1.75, 0.1, -0.1] }, { from: [-0.9, -0.3, -0.6], to: [-1.75, -0.1, -0.1] }, { from: [-0.6, 0, -0.3], to: [-1.8, 0, 0] }] },
  dual: { name: 'Dual Blades', dur: 0.78, dmg: 1.12, range: 0.1, arc: 1.2, kb: 0.8, crit: 5, move: 0.4, blade: [0.9, 0.95], poses: null },
  greatsword: { name: 'Greatsword', dur: 1.38, dmg: 1.65, range: 0.5, arc: 1.25, kb: 1.6, crit: 0, move: 0.12, blade: [2.1, 1.28], poses: null },
};

const SWINGS = [
  // arm euler from -> to, duration, damage, range, arc(rad), lunge, knockback
  { from: [-0.4, 1.3, -1.2], to: [-0.6, -1.4, -1.3], dur: 0.30, dmg: 18, range: 3.0, arc: 2.2, lunge: 5, kb: 5, sfx: 'swing' },
  { from: [-0.6, -1.4, -1.6], to: [-0.4, 1.4, -1.1], dur: 0.30, dmg: 20, range: 3.0, arc: 2.2, lunge: 5, kb: 5, sfx: 'swing' },
  { from: [-2.6, 0.1, -0.2], to: [0.9, 0.1, -0.2], dur: 0.42, dmg: 38, range: 3.4, arc: 1.6, lunge: 9, kb: 13, sfx: 'swing3', slam: true },
];

export class Player {
  constructor(scene) {
    this.scene = scene;
    this.pos = new THREE.Vector3(0, 5, 6);
    this.vel = new THREE.Vector3();
    this.yaw = Math.PI; // face toward -z initially
    this.radius = 0.45;
    this.maxHp = 100; this.hp = 100;
    this.ember = 0; this.maxEmber = 100;
    this.onGround = false;
    this.attack = null; this.comboIdx = 0; this.comboWindow = 0; this.queued = false;
    this.dashT = 0; this.dashCd = 0; this.dashDir = new THREE.Vector3();
    this.invuln = 0; this.hurtT = 0; this.novaT = 0;
    this.runPhase = 0; this.dead = false; this.lastHurt = 99;
    this.resetStats();
    this.buildModel();
    this.buildTrail();
  }

  buildModel() {
    const root = new THREE.Group();
    const body = new THREE.Group(); root.add(body);
    const cloak = new THREE.MeshStandardMaterial({ color: 0x24406e, flatShading: true, roughness: 0.7 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x1a2440, flatShading: true, roughness: 0.8 });
    const trim = new THREE.MeshStandardMaterial({ color: 0xe0b050, flatShading: true, roughness: 0.3, metalness: 0.8 });
    const glow = new THREE.MeshStandardMaterial({ color: 0xffb060, emissive: 0xffa040, emissiveIntensity: 4 });
    this.eyeMat = glow;

    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.45, 3, 8), cloak);
    torso.position.y = 1.05; body.add(torso);
    const skirt = new THREE.Mesh(new THREE.ConeGeometry(0.48, 0.7, 8, 1, true), cloak);
    skirt.position.y = 0.72; body.add(skirt);
    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.05, 5, 12), trim);
    belt.rotation.x = Math.PI / 2; belt.position.y = 0.9; body.add(belt);
    // hooded head with glowing eyes
    const head = new THREE.Group(); head.position.y = 1.62; body.add(head);
    const hood = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), cloak); hood.scale.set(1, 1.1, 1.05); head.add(hood);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.4, 6), cloak); tip.position.set(0, 0.22, -0.16); tip.rotation.x = -0.9; head.add(tip);
    const face = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), new THREE.MeshStandardMaterial({ color: 0x05060c, roughness: 1 }));
    face.position.set(0, -0.02, 0.1); head.add(face);
    for (const sx of [-0.08, 0.08]) {
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 4), glow); e.position.set(sx, 0, 0.3); head.add(e);
    }
    this.head = head;
    // shoulders
    for (const sx of [-1, 1]) {
      const pad = new THREE.Mesh(new THREE.SphereGeometry(0.16, 6, 4, 0, Math.PI * 2, 0, Math.PI / 2), trim);
      pad.position.set(sx * 0.33, 1.36, 0); body.add(pad);
    }
    // legs
    this.legs = [-1, 1].map((sx) => {
      const pivot = new THREE.Group(); pivot.position.set(sx * 0.15, 0.7, 0);
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.62, 0.2), dark); leg.position.y = -0.33; pivot.add(leg);
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.14, 0.32), trim); boot.position.set(0, -0.62, 0.05); pivot.add(boot);
      body.add(pivot); return pivot;
    });
    // arms
    const makeArm = (sx) => {
      const pivot = new THREE.Group(); pivot.position.set(sx * 0.4, 1.3, 0);
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.42, 2, 6), cloak); arm.position.y = -0.28; pivot.add(arm);
      const hand = new THREE.Group(); hand.position.y = -0.55; pivot.add(hand);
      body.add(pivot); return { pivot, hand };
    };
    this.armR = makeArm(-1); this.armL = makeArm(1);
    // sword in right hand: points along hand's -Y when hanging; we orient blade forward
    const sword = new THREE.Group();
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.28, 6), dark); sword.add(grip);
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.06, 0.08), trim); guard.position.y = 0.15; sword.add(guard);
    const bladeMat = new THREE.MeshStandardMaterial({ color: 0xffd0a0, emissive: 0xff7a20, emissiveIntensity: 1.6, roughness: 0.2, metalness: 0.6, flatShading: true });
    this.bladeMat = bladeMat;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.15, 0.03), bladeMat); blade.position.y = 0.75; sword.add(blade);
    const tipM = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.2, 4), bladeMat); tipM.position.y = 1.42; tipM.rotation.y = Math.PI / 4; sword.add(tipM);
    sword.rotation.x = Math.PI / 2; // blade forward from fist
    this.sword = sword;
    this.armR.hand.add(sword);
    // off-hand blade, shown only with dual blades
    const off = sword.clone(true);
    off.traverse((o) => { if (o.isMesh && o.material === bladeMat) o.material = bladeMat; });
    this.armL.hand.add(off); off.visible = false; this.offSword = off;
    this.swordBase = new THREE.Object3D(); this.swordBase.position.y = 0.3; sword.add(this.swordBase);
    this.swordTip = new THREE.Object3D(); this.swordTip.position.y = 1.45; sword.add(this.swordTip);
    // cape
    const capeGeo = new THREE.PlaneGeometry(0.62, 1.05, 2, 5); capeGeo.translate(0, -0.52, 0);
    const cape = new THREE.Mesh(capeGeo, new THREE.MeshStandardMaterial({ color: 0xc8402a, side: THREE.DoubleSide, flatShading: true, roughness: 0.8 }));
    cape.position.set(0, 1.42, -0.27); body.add(cape);
    this.cape = cape; this.capeBase = capeGeo.attributes.position.array.slice();

    root.traverse((o) => { if (o.isMesh) { o.castShadow = true; } });
    // fewer draw calls: merge static pieces per material (cape + blade stay separate)
    mergeStatic(root, new Set([cape, blade, tipM]));
    // ember aura light carried by the hero so the hero pops at dusk
    this.light = new THREE.PointLight(0xff9a50, 6, 9, 1.5); this.light.position.y = 1.6; root.add(this.light);
    this.root = root; this.body = body;
    this.scene.add(root);
  }

  buildTrail() {
    this.trailN = 14;
    this.trailPts = [];
    const geo = new THREE.BufferGeometry();
    this.trailPos = new Float32Array(this.trailN * 2 * 3);
    this.trailAlpha = new Float32Array(this.trailN * 2);
    const idx = [];
    for (let i = 0; i < this.trailN - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    geo.setIndex(idx);
    geo.setAttribute('position', new THREE.BufferAttribute(this.trailPos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('alpha', new THREE.BufferAttribute(this.trailAlpha, 1).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uColor: { value: new THREE.Color(0xffa040) } },
      vertexShader: `attribute float alpha; varying float vA; void main(){ vA = alpha; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform vec3 uColor; varying float vA; void main(){ gl_FragColor = vec4(uColor * 2.0, vA * 0.85); }`,
    });
    this.trailMat = mat;
    this.trail = new THREE.Mesh(geo, mat);
    this.trail.frustumCulled = false;
    this.scene.add(this.trail);
  }

  updateTrail(active) {
    const b = new THREE.Vector3(), t = new THREE.Vector3();
    this.swordBase.getWorldPosition(b); this.swordTip.getWorldPosition(t);
    this.trailPts.unshift({ b, t, a: active ? 1 : 0 });
    if (this.trailPts.length > this.trailN) this.trailPts.pop();
    for (let i = 0; i < this.trailN; i++) {
      const p = this.trailPts[Math.min(i, this.trailPts.length - 1)];
      this.trailPos.set([p.b.x, p.b.y, p.b.z], i * 6);
      this.trailPos.set([p.t.x, p.t.y, p.t.z], i * 6 + 3);
      const a = p.a * (1 - i / this.trailN);
      this.trailAlpha[i * 2] = a * 0.2; this.trailAlpha[i * 2 + 1] = a;
    }
    this.trail.geometry.attributes.position.needsUpdate = true;
    this.trail.geometry.attributes.alpha.needsUpdate = true;
  }

  forward(out = new THREE.Vector3()) { return out.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }

  resetStats() {
    this.damageMul = 1; this.speedMul = 1; this.dashCdMul = 1; this.emberMul = 1;
    this.lifesteal = 0; this.revive = 0; this.flameWave = 0; this.armor = 0; this.ignite = 0;
    this.maxHp = 100; this.boons = [];
    this.level = 1; this.exp = 0;
    this.skillSlots = ['sweep', null]; this.skillCd = {};
    this.mastery = {}; // skill id -> uses
    this.weapon = { ...STARTER }; this.inventory = [];
    this.gold = 0; this.potions = 1; this.upgrades = {}; this.fish = 0; this.mealT = 0;
  }

  masteryRank(id) { return Math.min(5, Math.floor((this.mastery[id] || 0) / 8)); }
  skillCooldown(def) { return def.cd * (1 - (this.weapon.cdr || 0) / 100) * (1 - this.masteryRank(def.id) * 0.06); }
  get atkMul() { return this.damageMul * (1 + (this.weapon.atk || 0) / 100) * (this.mealT > 0 ? 1.2 : 1); }
  get critChance() { return 0.15 + ((this.weapon.crit || 0) + (CLASSES[this.weapon.cls || 'sword'].crit || 0)) / 100; }

  equip(w) {
    this.weapon = w;
    const C = CLASSES[w.cls || 'sword'];
    this.sword.scale.set(C.blade[0], C.blade[1], 1);
    this.offSword.scale.copy(this.sword.scale);
    this.offSword.visible = (w.cls === 'dual');
    this.bladeMat.emissive.setHex(w.color); this.trailMat.uniforms.uColor.value.setHex(w.color);
    this.light.color.setHex(w.color);
  }

  get expToNext() { return BAL.expToNext(this.level); }

  reset() {
    this.resetStats();
    this.pos.set(0, 6, 7); this.vel.set(0, 0, 0); this.yaw = Math.PI;
    this.hp = this.maxHp; this.ember = 0; this.attack = null; this.dashT = 0; this.dashCd = 0;
    this.invuln = 0; this.dead = false; this.novaT = 0; this.comboIdx = 0;
    this.skill = null; this.postDelay = 0; this.slowT = 0; this.rootT = 0; this.gliding = false; this.plunge = null;
    this.root.visible = true;
  }

  update(dt, input, camYaw, game) {
    this.lastInput = input;
    const world = game.world;
    this.invuln = Math.max(0, this.invuln - dt);
    this.hurtT = Math.max(0, this.hurtT - dt);
    this.dashCd = Math.max(0, this.dashCd - dt);
    this.comboWindow = Math.max(0, this.comboWindow - dt);
    this.lastHurt += dt;
    this.postDelay = Math.max(0, this.postDelay - dt);
    this.slowT = Math.max(0, (this.slowT || 0) - dt); this.rootT = Math.max(0, (this.rootT || 0) - dt);
    // held by a Brine Lurker: mash attack to break free (no other actions until then)
    if (this.grabT > 0 && !this.isAlly) {
      this.rootT = Math.max(this.rootT, 0.1); this.attack = null; this.diveT = 0;
      for (const a of ['jump', 'dash', 'skill1', 'skill2']) input.consume(a);
      if (input.consume('attack')) { this.grabT -= 0.55; game.shake(0.12); game.audio.play('hit'); }
      if (this.grabT <= 0 || this.dead) game.releaseGrab(this.grabT <= 0 && !this.dead);
    }
    if (this.mealT > 0) { this.mealT -= dt; if (!this.dead) this.hp = Math.min(this.maxHp, this.hp + dt * 2); }
    for (const k in this.skillCd) this.skillCd[k] = Math.max(0, this.skillCd[k] - dt);
    if (this.dead) { this.updateTrail(false); return; }
    if (this.skill || this.postDelay > 0) {
      // Skill Chain: a different skill during the post-motion delay cancels it and hits harder
      if (!this.skill && this.postDelay > 0 && this.lastSkill) {
        for (const [i, act] of [[0, 'skill1'], [1, 'skill2']]) {
          const id = this.skillSlots[i];
          if (input.consume(act) && id && id !== this.lastSkill && !((this.skillCd[id] || 0) > 0)) {
            this.postDelay = 0; this.chainBonus = 1.3;
            this.tryStartSkill(id, game);
            if (this.skill && !this.isAlly) game.chainCallout();
            break;
          }
        }
      }
      if (this.skill || this.postDelay > 0) { this.updateSkill(dt, game); return; }
    }

    // Desired move direction relative to camera
    const mx = input.move.x, my = input.move.y;
    const mag = Math.min(1, Math.hypot(mx, my));
    const sin = Math.sin(camYaw), cos = Math.cos(camYaw);
    // camera sits at +(sin,cos)*dist from the player, so screen-forward = (-sin, -cos), screen-right = (cos, -sin)
    const wish = new THREE.Vector3(cos * mx - sin * my, 0, -sin * mx - cos * my);
    if (mag > 0.05) wish.normalize();

    // --- actions
    if (input.consume('dash') && this.dashCd <= 0 && !this.novaT && !(this.rootT > 0)) {
      this.dashT = 0.2; this.dashCd = 0.75 * this.dashCdMul; this.invuln = Math.max(this.invuln, 0.3);
      this.dashDir.copy(mag > 0.1 ? wish : this.forward());
      this.yaw = Math.atan2(this.dashDir.x, this.dashDir.z);
      this.attack = null;
      game.audio.play('dash');
    }
    if (this.diveT > 0) this.diveT = Math.max(0, this.diveT - dt);
    if (input.consume('jump')) {
      if (this.swimming && !this.isAlly) {
        // in deep water, jump dives under for a moment instead
        if (!(this.diveT > 0)) {
          this.diveT = 1.6; game.audio.play('dash');
          game.fx.emit(this.pos.x, 0.05, this.pos.z, { count: 16, color: 0xd8f4ff, speed: 3, up: 3, size: 0.35, life: 0.6, gravity: 6 });
        }
      } else if (this.onGround && !this.attack) {
        this.vel.y = 9.5; this.onGround = false; game.audio.play('jump');
        game.fx.emit(this.pos.x, this.pos.y + 0.1, this.pos.z, { count: 8, color: 0xd8c0a0, speed: 3, up: 0.5, size: 0.35, life: 0.4, gravity: 2 });
      } else if (!this.onGround && !this.isAlly) {
        // Ember glider: press jump again in the air to toggle a slow, fast-forward glide
        this.gliding = !this.gliding;
        if (this.gliding) { game.audio.play('dash'); this.vel.y = Math.max(this.vel.y, -1); }
      }
    }
    if (input.consume('nova') && this.ember >= this.maxEmber && !this.novaT) {
      this.ember = 0; this.novaT = 0.6; this.attack = null; this.invuln = 0.8;
      game.nova(this);
    }
    for (const [i, act] of [[0, 'skill1'], [1, 'skill2']]) {
      if (input.consume(act)) { this.tryStartSkill(this.skillSlots[i], game); if (this.skill) return; }
    }
    // plunging strike: attack while gliding or high in the air
    if (!this.onGround && !this.plunge && !this.isAlly && (this.gliding || this.pos.y - world.height(this.pos.x, this.pos.z) > 2) && input.consume('attack')) {
      this.plunge = { y0: this.pos.y }; this.gliding = false; this.attack = null;
      this.vel.set(0, -32, 0); this.invuln = Math.max(this.invuln, 1);
      game.audio.play('swing3');
    }
    if (!game.fish && input.consume('attack') && !this.novaT && !this.plunge) {
      if (!this.attack && this.dashT <= 0) this.startSwing(this.comboWindow > 0 ? (this.comboIdx + 1) % 3 : 0, game);
      else if (this.attack) this.queued = true;
    }

    // --- movement
    let speed = 7.6 * this.speedMul;
    const ground = world.groundAt(this.pos.x, this.pos.z);
    const inWater = ground < 0.15;
    if (inWater) speed *= 0.6;
    // groundAt clamps the shallows at -0.6, so read the raw seabed to find deep water
    this.swimming = this.onGround && !this.gliding && world.height(this.pos.x, this.pos.z) < -0.9 && world.swimmable(this.pos.x, this.pos.z);
    if (this.swimming) { speed *= 0.65; if (mag > 0.1 && Math.random() < dt * 8) game.fx.emit(this.pos.x, 0.05, this.pos.z, { count: 2, color: 0xc0f0ff, speed: 1.5, up: 0.8, size: 0.35, life: 0.5, gravity: 4 }); }
    if (this.attack) speed *= CLASSES[this.weapon.cls || 'sword'].move;
    if (this.novaT) speed = 0;
    if (this.slowT > 0) speed *= 0.55;
    if (this.rootT > 0) speed = 0;

    const prevX = this.pos.x, prevZ = this.pos.z;
    if (this.dashT > 0) {
      this.dashT -= dt;
      this.vel.x = this.dashDir.x * 25; this.vel.z = this.dashDir.z * 25;
      if (Math.random() < 0.9) game.fx.emit(this.pos.x, this.pos.y + 1, this.pos.z, { count: 3, color: 0xff9a40, speed: 1, up: 0.3, size: 0.6, life: 0.35, gravity: 0 });
    } else {
      const tx = wish.x * speed * mag, tz = wish.z * speed * mag;
      const accel = this.onGround ? 14 : 5;
      if (!this.gliding) {
        this.vel.x = damp(this.vel.x, tx, accel, dt);
        this.vel.z = damp(this.vel.z, tz, accel, dt);
      }
      if (mag > 0.1 && !this.attack) this.yaw = angleDamp(this.yaw, Math.atan2(wish.x, wish.z), 14, dt);
    }

    // attack lunge + swing processing
    if (this.attack) this.updateSwing(dt, game);
    if (this.novaT) this.novaT = Math.max(0, this.novaT - dt);

    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;
    // don't walk into deep water
    if (world.blocked(this.pos.x, this.pos.z)) {
      if (!world.blocked(this.pos.x, prevZ)) this.pos.z = prevZ;
      else if (!world.blocked(prevX, this.pos.z)) this.pos.x = prevX;
      else { this.pos.x = prevX; this.pos.z = prevZ; }
    }
    world.collide(this.pos, this.radius);

    // vertical
    if (this.plunge) {
      this.vel.x = 0; this.vel.z = 0; this.vel.y = -32;
      game.fx.emit(this.pos.x, this.pos.y + 1.5, this.pos.z, { count: 2, color: this.weapon.color, speed: 0.5, up: 2, size: 0.6, life: 0.3, gravity: 0 });
    } else if (this.gliding) {
      const f = this.forward();
      const want = mag > 0.1 ? wish : f;
      // inside an updraft the glide slows to a steerable hover so the column can carry you up
      const inDraft = (world.updrafts || []).some((u) => Math.hypot(this.pos.x - u.x, this.pos.z - u.z) < 3.4 && this.pos.y < u.top);
      const gs = inDraft ? 3.5 * mag : 13;
      this.vel.x = damp(this.vel.x, want.x * gs, inDraft ? 6 : 3, dt); this.vel.z = damp(this.vel.z, want.z * gs, inDraft ? 6 : 3, dt);
      this.vel.y = Math.max(this.vel.y - 26 * dt, -2.2);
      // updrafts lift a glider
      for (const u of world.updrafts || []) {
        if (Math.hypot(this.pos.x - u.x, this.pos.z - u.z) < 3.4 && this.pos.y < u.top) { this.vel.y = damp(this.vel.y, 9, 4, dt); if (Math.random() < dt * 20) game.fx.emit(this.pos.x, this.pos.y, this.pos.z, { count: 1, color: 0xffd090, speed: 1, up: 5, size: 0.4, life: 0.5, gravity: 0 }); }
      }
      if (mag > 0.1) this.yaw = angleDamp(this.yaw, Math.atan2(wish.x, wish.z), 4, dt);
      if (Math.random() < dt * 30) game.fx.emit(this.pos.x, this.pos.y + 1.4, this.pos.z, { count: 1, color: 0xffa040, speed: 0.5, up: 0, size: 0.5, life: 0.5, gravity: 0 });
    } else this.vel.y -= 26 * dt;
    this.pos.y += this.vel.y * dt;
    const g2 = world.groundAt(this.pos.x, this.pos.z);
    if (this.pos.y <= g2) {
      if (!this.onGround && this.vel.y < -8) { game.audio.play('land'); game.fx.emit(this.pos.x, g2 + 0.1, this.pos.z, { count: 10, color: 0xd8c0a0, speed: 4, up: 0.5, size: 0.35, life: 0.4, gravity: 2 }); }
      if (this.plunge) { game.plungeImpact(this, this.plunge.y0 - g2); this.plunge = null; }
      this.pos.y = g2; this.vel.y = 0; this.onGround = true; this.gliding = false;
    } else if (this.pos.y > g2 + 0.15) this.onGround = false;

    // regen out of combat
    if (this.lastHurt > 5 && this.hp < this.maxHp) this.hp = Math.min(this.maxHp, this.hp + dt * 4);

    this.animate(dt, mag, game);
  }

  chargedSpin(game) {
    const base = SKILLS.sweep;
    const def = { ...base, id: 'spin', name: 'Ember Whirl', color: this.weapon.color, hits: [{ t: 0.22, dmg: 55, range: 4.2, arc: 6.3, kb: 13 }, { t: 0.4, dmg: 30, range: 4.2, arc: 6.3, kb: 6 }], dur: 0.6, delay: 0.2 };
    this.skill = { def, t: 0, next: 0, chain: 1 };
    game.skillCallout(def);
    game.shockwaves.spawn(this.pos.x, this.pos.y, this.pos.z, { color: this.weapon.color, maxR: 4.5, life: 0.4 });
  }

  tryStartSkill(id, game) {
    const def = SKILLS[id];
    if (!def || def.unlock > this.level || (this.skillCd[id] || 0) > 0 || this.novaT) return;
    if (def.requires && (this.weapon.cls || 'sword') !== def.requires) return;
    this.attack = null; this.dashT = 0;
    this.skill = { def, t: 0, next: 0, chain: this.chainBonus || 1 };
    this.chainBonus = 1; this.lastSkill = id;
    this.skillCd[id] = this.skillCooldown(def);
    const before = this.masteryRank(id);
    this.mastery[id] = (this.mastery[id] || 0) + 1;
    if (!this.isAlly && this.masteryRank(id) > before) game.banner(`${def.name} · Mastery ${this.masteryRank(id)}`, `+${this.masteryRank(id) * 8}% damage · −${this.masteryRank(id) * 6}% cooldown`, 2);
    const target = game.aimTarget(this, 8);
    if (target) this.yaw = Math.atan2(target.pos.x - this.pos.x, target.pos.z - this.pos.z);
    const f = this.forward();
    if (def.lunge) { this.vel.x = f.x * def.lunge; this.vel.z = f.z * def.lunge; }
    const c = new THREE.Color(def.color);
    this.bladeMat.emissive.copy(c); this.trailMat.uniforms.uColor.value.copy(c);
    if (!this.isAlly) game.skillCallout(def);
  }

  // Skill playback: scripted hits, then a brief post-motion delay where the hero can't act.
  updateSkill(dt, game) {
    const world = game.world;
    const sk = this.skill;
    if (sk) {
      const def = sk.def; sk.t += dt;
      const f = this.forward();
      if (def.dash && sk.t < def.dashT) {
        this.vel.x = f.x * def.dash; this.vel.z = f.z * def.dash; this.invuln = Math.max(this.invuln, 0.08);
        game.fx.emit(this.pos.x, this.pos.y + 1, this.pos.z, { count: 3, color: def.color, speed: 1, up: 0.3, size: 0.7, life: 0.35, gravity: 0 });
      } else {
        this.vel.x = damp(this.vel.x, 0, 10, dt); this.vel.z = damp(this.vel.z, 0, 10, dt);
      }
      while (sk.next < def.hits.length && sk.t >= def.hits[sk.next].t) {
        const h = def.hits[sk.next];
        game.playerStrike(this, { ...h, dmg: h.dmg * (1 + this.masteryRank(def.id) * 0.08) * (sk.chain || 1), skill: def });
        sk.next++;
      }
      if (sk.t >= def.dur) {
        this.skill = null; this.postDelay = def.delay;
        this.bladeMat.emissive.setHex(this.weapon.color); this.trailMat.uniforms.uColor.value.setHex(this.weapon.color);
      }
    } else {
      this.vel.x = damp(this.vel.x, 0, 10, dt); this.vel.z = damp(this.vel.z, 0, 10, dt);
    }
    const prevX = this.pos.x, prevZ = this.pos.z;
    this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt;
    if (world.blocked(this.pos.x, this.pos.z)) { this.pos.x = prevX; this.pos.z = prevZ; }
    world.collide(this.pos, this.radius);
    this.vel.y -= 26 * dt; this.pos.y += this.vel.y * dt;
    const g2 = world.groundAt(this.pos.x, this.pos.z);
    if (this.pos.y <= g2) { this.pos.y = g2; this.vel.y = 0; this.onGround = true; }
    this.animate(dt, 0, game);
  }

  startSwing(i, game) {
    const C = CLASSES[this.weapon.cls || 'sword'], base = SWINGS[i];
    const s = { ...base, dur: base.dur * C.dur, dmg: base.dmg * C.dmg, range: base.range + C.range, arc: base.arc * C.arc, kb: base.kb * C.kb };
    if (C.poses) { s.from = C.poses[i].from; s.to = C.poses[i].to; }
    this.comboIdx = i;
    this.attack = { i, t: 0, s, hit: false };
    this.queued = false;
    // aim assist: snap toward nearest enemy in a generous cone/radius
    const target = game.aimTarget(this, 7);
    let lunge = s.lunge;
    if (target) {
      this.yaw = Math.atan2(target.pos.x - this.pos.x, target.pos.z - this.pos.z);
      // close the gap so swings connect: lunge harder toward targets just out of reach
      const gap = Math.hypot(target.pos.x - this.pos.x, target.pos.z - this.pos.z) - target.radius - 1.6;
      if (gap > 0) lunge = clamp(gap / 0.16, s.lunge, 24);
    }
    const f = this.forward();
    this.vel.x = f.x * lunge; this.vel.z = f.z * lunge;
    game.audio.play(s.sfx);
  }

  updateSwing(dt, game) {
    const a = this.attack; a.t += dt;
    const k = a.t / a.s.dur;
    if (!a.hit && k > 0.38) {
      a.hit = true;
      game.playerStrike(this, a.s);
    }
    if (k >= 1) {
      this.attack = null; this.comboWindow = 0.35;
      // charged finisher: keep holding attack through the 3rd strike to unleash a spin
      if (a.i === 2 && !this.isAlly && game.settings.whirl && this.lastInput?.held?.has('attack')) { this.chargedSpin(game); return; }
      if (this.queued) this.startSwing((a.i + 1) % 3, game);
    }
  }

  animate(dt, mag, game) {
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.yaw;
    const moving = Math.hypot(this.vel.x, this.vel.z);
    this.runPhase += dt * (4 + moving * 1.6);
    const runAmt = clamp(moving / 7, 0, 1) * (this.onGround ? 1 : 0.3);
    const sw = Math.sin(this.runPhase) * runAmt;
    this.legs[0].rotation.x = sw * 0.9; this.legs[1].rotation.x = -sw * 0.9;
    if (!this.onGround) { this.legs[0].rotation.x = -0.5; this.legs[1].rotation.x = 0.3; }
    this.body.position.y = Math.abs(Math.cos(this.runPhase)) * 0.08 * runAmt + Math.sin(performance.now() * 0.002) * 0.015;
    this.body.rotation.x = damp(this.body.rotation.x, runAmt * 0.18 + (this.dashT > 0 ? 0.5 : 0), 10, dt);
    // sitting at the bonfire: knees up, body lowered, a slow stretch at the end
    if (this.sitT > 0) {
      this.sitT = Math.max(0, this.sitT - dt);
      if (mag > 0.1 || this.attack || this.dead) this.sitT = 0;
      const k = Math.min(1, (3.2 - this.sitT) / 0.4, this.sitT / 0.4);
      this.legs[0].rotation.x = -1.45 * k; this.legs[1].rotation.x = -1.3 * k;
      this.body.position.y -= 0.55 * k;
    }
    this.armL.pivot.rotation.x = -sw * 0.7;
    this.armL.pivot.rotation.z = 0.15;
    // swimming: sink to the shoulders, lean into a front crawl, tread water when idle
    this.swimK = damp(this.swimK || 0, this.swimming ? 1 : 0, 8, dt);
    if (this.swimK <= 0.01) this.diveDepth = 0;
    if (this.swimK > 0.01) {
      const sk = this.swimK, stroking = clamp(moving / 4, 0, 1);
      const tilt = 0.25 + stroking * 0.85;
      this.swimPhase = (this.swimPhase || 0) + dt * (2.2 + stroking * 3.2);
      const ph = this.swimPhase, bob = Math.sin(ph * 2) * 0.05;
      // keep the head bobbing just above the surface (water plane is y=0)
      // diving sinks the whole hero toward the lagoon bed and back up
      const dive = this.diveT > 0 ? Math.sin((1 - this.diveT / 1.6) * Math.PI) : 0;
      this.diveDepth = dive * sk;
      const bodyY = 0.12 - this.pos.y - 1.62 * Math.cos(tilt) + bob - dive * 2.1;
      this.body.position.y = this.body.position.y * (1 - sk) + bodyY * sk;
      this.body.rotation.x = this.body.rotation.x * (1 - sk) + tilt * sk;
      // flutter kick
      const kick = Math.sin(ph * 3) * (0.25 + stroking * 0.25);
      this.legs[0].rotation.x = this.legs[0].rotation.x * (1 - sk) + (kick + 0.15) * sk;
      this.legs[1].rotation.x = this.legs[1].rotation.x * (1 - sk) + (-kick + 0.15) * sk;
      // left arm: windmill crawl while moving, slow sculling while treading
      const crawlL = -((ph % (Math.PI * 2)) + Math.PI), scullL = -1.2 + Math.sin(ph) * 0.35;
      this.armL.pivot.rotation.x = (-sw * 0.7) * (1 - sk) + (crawlL * stroking + scullL * (1 - stroking)) * sk;
      this.armL.pivot.rotation.z = 0.15 + (0.25 + (1 - stroking) * Math.sin(ph) * 0.5) * sk;
      if (stroking > 0.3 && Math.sin(ph) > 0.97 && Math.random() < 0.5 && game?.fx) game.fx.emit(this.pos.x + Math.sin(this.yaw) * 0.8, 0.05, this.pos.z + Math.cos(this.yaw) * 0.8, { count: 4, color: 0xd8f4ff, speed: 2, up: 2, size: 0.3, life: 0.45, gravity: 6 });
    }
    if (this.sitT > 0 && this.sitT < 0.9) this.armL.pivot.rotation.x = -2.8 * Math.sin((0.9 - this.sitT) / 0.9 * Math.PI); // stretch before standing

    // right arm: idle hold vs swing keyframes
    const r = this.armR.pivot.rotation;
    if (this.plunge) {
      r.set(-3.0, 0, -0.2); this.body.rotation.x = 0.5;
    } else if (this.skill) {
      const def = this.skill.def, k = clamp(this.skill.t / def.dur, 0, 1);
      if (def.pose === 'spin') {
        r.set(-1.5, 0, -1.4);
        const e = 1 - Math.pow(1 - clamp((k - 0.15) / 0.6, 0, 1), 3);
        this.body.rotation.y = -e * Math.PI * 2;
      } else if (def.pose === 'rise') {
        const e = clamp((k - 0.1) / 0.4, 0, 1);
        r.set(0.9 - e * 3.8, 0.2, -0.3); this.body.rotation.x = 0.3 - e * 0.5;
      } else if (def.pose === 'thrust') {
        r.set(-1.6, 0, -0.1); this.body.rotation.x = 0.45;
      } else if (def.pose === 'flurry') {
        const ph = Math.sin(this.skill.t * 26);
        if (k < 0.75) { r.set(-1.0 + ph * 0.3, ph * 1.4, -1.2); this.body.rotation.y = ph * 0.35; }
        else { const e = clamp((k - 0.75) / 0.2, 0, 1); r.set(-2.8 + e * 3.6, 0, -0.2); this.body.rotation.y = 0; }
      }
    } else if (this.postDelay > 0) {
      this.body.rotation.y = damp(this.body.rotation.y, 0, 12, dt);
    } else if (this.attack) {
      const { from, to } = this.attack.s;
      let k = clamp(this.attack.t / this.attack.s.dur, 0, 1);
      // anticipation -> fast strike -> follow through
      const e = k < 0.25 ? -0.08 * Math.sin((k / 0.25) * Math.PI) : 1 - Math.pow(1 - (k - 0.25) / 0.75, 4);
      r.set(from[0] + (to[0] - from[0]) * e, from[1] + (to[1] - from[1]) * e, from[2] + (to[2] - from[2]) * e);
      this.body.rotation.y = (this.attack.i === 0 ? -1 : this.attack.i === 1 ? 1 : 0) * (e - 0.5) * 0.8;
    } else if (this.novaT) {
      r.set(-3.0, 0, -0.3); this.armL.pivot.rotation.set(-3.0, 0, 0.3);
    } else {
      r.x = damp(r.x, -0.5 + sw * 0.5, 12, dt); r.y = damp(r.y, 0.2, 12, dt); r.z = damp(r.z, -0.25, 12, dt);
      if (Math.abs(r.x) > Math.PI && this.swimK < 0.05) r.x = Math.atan2(Math.sin(r.x), Math.cos(r.x)); // unwind after the crawl
      if (this.swimK > 0.01) {
        const sk = this.swimK, stroking = clamp(moving / 4, 0, 1), ph = this.swimPhase;
        const crawlR = -(((ph + Math.PI) % (Math.PI * 2)) + Math.PI), scullR = -1.2 - Math.sin(ph) * 0.35;
        r.x = r.x * (1 - sk) + (crawlR * stroking + scullR * (1 - stroking)) * sk;
        r.z = r.z * (1 - sk) + (-0.25 - (1 - stroking) * Math.sin(ph) * 0.5) * sk;
      }
      this.body.rotation.y = damp(this.body.rotation.y, 0, 10, dt);
    }
    // dual blades: the off hand mirrors the sword arm, half a beat behind
    if (this.offSword.visible && (this.attack || this.skill)) {
      const l = this.armL.pivot.rotation, lag = Math.sin(performance.now() * 0.03) * 0.2;
      l.set(r.x + lag, -r.y, -r.z);
    }
    this.cape.scale.set(this.gliding ? 3.2 : 1, this.gliding ? 0.7 : 1, 1);
    this.cape.rotation.x = this.gliding ? -1.25 : 0;
    // cape physics-ish wave
    const cp = this.cape.geometry.attributes.position, base = this.capeBase;
    const tt = performance.now() * 0.006;
    for (let i = 0; i < cp.count; i++) {
      const y = base[i * 3 + 1];
      const d = -y; // 0 at shoulders, ~1 at bottom
      cp.array[i * 3 + 2] = base[i * 3 + 2] - d * d * (0.25 + runAmt * 0.9) + Math.sin(tt + d * 4 + base[i * 3] * 3) * 0.05 * d;
      cp.array[i * 3 + 1] = y + d * d * runAmt * 0.25;
    }
    cp.needsUpdate = true;

    // hurt flash & invuln flicker
    const flick = this.invuln > 0 && this.hurtT > 0 ? (Math.floor(performance.now() / 60) % 2 === 0) : true;
    this.body.visible = flick;
    this.eyeMat.emissiveIntensity = 3 + (this.ember >= this.maxEmber ? Math.sin(performance.now() * 0.01) * 2 + 2 : 0);
    this.bladeMat.emissiveIntensity = this.skill ? 6 : this.attack ? 4 : 1.6;
    this.light.intensity = 5 + (this.ember / this.maxEmber) * 6;
    this.updateTrail(!!this.skill || (!!this.attack && this.attack.t / this.attack.s.dur > 0.2 && this.attack.t / this.attack.s.dur < 0.85));
  }
}
