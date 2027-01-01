// Seren: an AI sword ally who joins from Floor 2. Reuses the hero rig, driven by a tiny AI "input".
import * as THREE from 'three';
import { Player } from './player.js';

export const ALLY_NAME = 'Seren';

// one campfire conversation per themed floor (hero lines are short, Seren does the talking)
export const CAMP = [
  null,
  [['Seren', 'Cold up here. I grew up three floors down, where it never snowed.'], ['You', 'Why climb, then?'], ['Seren', 'Someone has to see what\u2019s at the top. Might as well be us.']],
  [['Seren', 'This forest hums at night. Do you hear it?'], ['You', 'Only the fire.'], ['Seren', 'Then I\u2019ll keep watch. You sleep. Switch at midnight?']],
  [['Seren', 'My first blade was forged in a fire like the one under this island.'], ['You', 'What happened to it?'], ['Seren', 'I gave it to someone who needed it more. You\u2019d have done the same.']],
  [['Seren', 'The stars are close enough to count. I stopped at a thousand.'], ['You', 'And?'], ['Seren', 'And I realised I\u2019d rather count floors with you. One more, partner.']],
  [['Seren', 'Listen. Bells, under the water.'], ['You', 'A whole city down there?'], ['Seren', 'A whole city that lost its keeper. Let\u2019s not make it two.']],
];

const LINES = {
  boss: ['That\u2019s a big one. Hit it when I do and we\u2019ll switch!', 'Stay light on your feet. Those rings hurt.', 'Here it comes. Together!'],
  phase: ['It\u2019s getting angry. Good, that means it\u2019s hurting.', 'Careful, it\u2019s changing!'],
  beacon: ['The flame\u2019s back! Nice work.', 'One more light against the dark.', 'Can you feel it? The island\u2019s breathing again.'],
  heroLow: ['Hang on, I\u2019m coming!', 'Drink something, I\u2019ll hold them off!', 'Don\u2019t you dare fall on me!'],
  selfLow: ['Cover me for a second!', 'I\u2019m hurt. Watch my back!'],
  back: ['Back in the fight.', 'Miss me?', 'That stung. My turn.'],
  switchHit: ['Switch!', 'Now!', 'Your opening!'],
  fireworks: ['Look up! Someone down in the villages still remembers how to celebrate.', 'Fireworks. I\u2019d forgotten they came in that colour.'],
  newyear: ['Happy new year, partner. Same climb, new count.', 'A whole year of floors. Let\u2019s make this one higher.'],
  lowhp: ['You\u2019re bleeding light. Drink something!', 'Fall back, I\u2019ll hold them!', 'Potion. Now. Please.'],
  lowhpDry: ['Out of potions? Stay behind me.', 'Breathe. Rest at the campfire when you can.'],
  swim: ['Race you to the far shore!', 'Cold! Okay. Okay, I\u2019m fine.', 'Keep your blade dry if you can.'],
  dive: ['Deep breath!', 'I\u2019ll follow you down.', 'Something glitters down there.'],
  grab: ['It\u2019s got you! Kick free, I\u2019m coming!', 'Let go of my partner!', 'Hit it! Mash it!'],
  pearl: ['A pearl from the deep. The sea likes you.', 'You came up shining.'],
  gate: ['The gate\u2019s open. Onward and upward.', 'Another floor. I\u2019m right behind you.'],
};

// later cycles: the same islands revisited, so the talks look back on the first climb
export const CAMP2 = [
  [['Seren', 'This is where we first met. Or near enough. The fire looks different in this light.'], ['You', 'Everything does.'], ['Seren', 'Not you. You still sit too close to the flames.']],
  [['Seren', 'Snow again. Last time I complained the whole way up.'], ['You', 'You still are.'], ['Seren', 'Tradition. Some things should stay the same when the world doesn\u2019t.']],
  [['Seren', 'The forest stopped humming. I think it\u2019s listening to us now.'], ['You', 'What should we tell it?'], ['Seren', 'That we\u2019re only passing through. And that we\u2019ll light its beacons on the way.']],
  [['Seren', 'I keep looking for the place I gave that blade away.'], ['You', 'Did you find it?'], ['Seren', 'No. But I think the person I gave it to made it up here too. That\u2019s enough.']],
  [['Seren', 'I started counting the stars again. Got further this time.'], ['You', 'How far?'], ['Seren', 'Far enough to know I\u2019d still rather count floors. Same answer, partner.']],
  [['Seren', 'The bells are quieter on this side of the dark.'], ['You', 'Maybe the city found a new keeper.'], ['Seren', 'Maybe it\u2019s us. Let\u2019s finish the climb and find out.']],
];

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
    b.skillSlots = g.floor >= 3 ? ['sweep', 'arc'] : ['sweep', null];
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

  // short speech bubble lines, rate-limited so she doesn't chatter
  say(kind, force = false) {
    if (!this.active) return;
    const now = performance.now();
    if (!force && now - (this.lastSay ?? -1e9) < 9000) return;
    const pool = LINES[kind]; if (!pool) return;
    this.lastSay = now;
    const el = document.getElementById('ally-say');
    el.textContent = pool[Math.floor(Math.random() * pool.length)];
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  }

  update(dt) {
    if (!this.active) return;
    const g = this.game, b = this.body, hero = g.player;
    if (b.dead) {
      this.reviveT -= dt;
      if (this.reviveT <= 0) {
        this.spawnNear(hero.pos); b.hp = Math.round(b.maxHp * 0.5); b.invuln = 2;
        g.fx.emit(b.pos.x, b.pos.y + 1, b.pos.z, { count: 60, color: 0x60f0ff, speed: 5, up: 5, size: 0.5, life: 1, gravity: -1 });
        this.say('back', true);
      }
      return;
    }
    // worry about the hero when they're close to falling (once per dip below a quarter HP, at most every 40 s)
    const low = !hero.dead && hero.hp < hero.maxHp * 0.25;
    if (low && !this.heroLow && performance.now() - (this.lowSaidAt ?? -1e9) > 40000) { this.lowSaidAt = performance.now(); this.say(hero.potions > 0 ? 'lowhp' : 'lowhpDry', true); }
    this.heroLow = low;
    // water: cheer the swim, follow the hero under, rush a lurker that grabs them
    if (hero.swimming && !this.heroSwam && performance.now() - (this.swimSaidAt ?? -1e9) > 45000) { this.swimSaidAt = performance.now(); this.say('swim', true); }
    this.heroSwam = hero.swimming;
    const diveStart = hero.diveT > 0 && !(this.heroDiveT > 0);
    this.heroDiveT = hero.diveT;
    if (diveStart) { this.say('dive'); if (b.swimming) this.diveNext = true; }
    if (hero.grabT > 0 && !this.grabSeen) { this.say('grab', true); this.target = hero.grabBy; this.thinkT = 1.5; }
    this.grabSeen = hero.grabT > 0;
    if (b.hp < b.maxHp * 0.3) this.say('selfLow');
    if (hero.hp < hero.maxHp * 0.3 && !hero.dead) this.say('heroLow');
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
    // Tidal Lance: rescue strike when the hero is in trouble
    if (hero.hp < hero.maxHp * 0.35 && !hero.dead && this.target && !this.target.dead && !b.skill && !(b.postDelay > 0) && !((b.skillCd.tidal || 0) > 0)) {
      const e = this.target;
      b.yaw = Math.atan2(e.pos.x - b.pos.x, e.pos.z - b.pos.z);
      b.tryStartSkill('tidal', g);
      if (b.skill) {
        const heal = Math.round(hero.maxHp * 0.15); hero.hp = Math.min(hero.maxHp, hero.hp + heal);
        g.dmg.spawn(new THREE.Vector3(hero.pos.x, hero.pos.y + 2, hero.pos.z), '+' + heal, 'heal');
        g.fx.emit(hero.pos.x, hero.pos.y + 1, hero.pos.z, { count: 30, color: 0x60f0ff, speed: 3, up: 3, size: 0.4, life: 0.7, gravity: -1 });
        g.skillCallout(b.skill.def); this.say('heroLow', true);
      }
    }
    const inp = this.input; inp.clear();
    if (this.diveNext) { this.diveNext = false; inp.pressed.add('jump'); }
    if (b.sitT > 0) { inp.move.x = 0; inp.move.y = 0; b.update(dt, inp, 0, g); return; } // resting by the fire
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
        else if (Math.random() < dt * 0.4) inp.pressed.add('skill2');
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
