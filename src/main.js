import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import './style.css';
import { World, ISLAND_R } from './world.js';
import { Player } from './player.js';
import { Enemy, TELE, bossName } from './enemies.js';
import { Particles, Shockwaves, DamageNumbers, Nameplates } from './fx.js';
import { hydrateFromNative, SLOT_COUNT, readSlot, writeSlot, deleteSlot, lastSlot, setLastSlot, fmtTime, fmtAgo, exportCode, importCode, writeRaw, writeThumb, readThumb, deleteThumb } from './save.js';
import { ACHIEVEMENTS } from './achievements.js';
import { BESTIARY } from './bestiary.js';
import { LORE } from './lore.js';
import { SKILLS, SKILL_ORDER, unlockedSkills } from './skills.js';
import { themeFor, THEMES } from './themes.js';
import { Companion, ALLY_NAME, CAMP, CAMP2 } from './companion.js';
import { SHOP } from './shop.js';
import { makeQuest, questLine } from './quests.js';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { Preferences } from '@capacitor/preferences';
import { rollWeapon, dropChance, rarityOf, RARITIES, STARTER, CLASS_NAMES } from './loot.js';
import { Input } from './input.js';
import { Audio } from './audio.js';
import { clamp, damp, angleDamp } from './noise.js';
import { occluderUniforms } from './occlusion.js';
import { rollBoons, BOONS } from './boons.js';

const $ = (id) => document.getElementById(id);
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SKILL_GLYPH = { sweep: '◎', arc: '⌃', lance: '➶', cascade: '✦', tempest: '✕' };
const store = {
  get(k, d) { try { const v = localStorage.getItem('emberfall.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) {
    try { localStorage.setItem('emberfall.' + k, JSON.stringify(v)); } catch { /* private mode */ }
    if (window.Capacitor?.isNativePlatform?.()) Preferences.set({ key: 'emberfall.' + k, value: JSON.stringify(v) }).catch(() => {});
  },
};

const CAPES = [
  { id: 'ember', name: 'Ember', color: 0xc8402a, floor: 1 },
  { id: 'umbral', name: 'Umbral', color: 0x6a3ab8, floor: 7 },
  { id: 'gilded', name: 'Gilded', color: 0xd8a030, floor: 13 },
  { id: 'hollowed', name: 'Hollowed', color: 0xb8c4cc, floor: 19 },
];

// December, plus New Year's Day
const festiveSeason = (d = new Date()) => d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() === 1);

// latest additions, newest first (shown in Help)
const WHATS_NEW = [
  'Records count the fireworks you\u2019ve watched, and Seren has something to say about the first ones each season.',
  'Festive nights on Emberfall Isle now end with fireworks (December and New Year\u2019s Day). Weekly Challenge shows last week\u2019s best.',
  'Daily Trial shows yesterday\u2019s best next to today\u2019s.',
  'Cape dyes in Equipment: reach floors 7, 13 and 19 to unlock new colours. Seren wears yours when she carries a blade you gave her.',
  'Rest at a campfire on New Year\u2019s Day for a one-off First Light bonus.',
  'Separate Music and Effects volume sliders in Settings.',
  'Seren warns you when your HP runs low.',
  'Floors 7+ revisit the islands recoloured, with returning bosses, new campfire talks and intro lines.',
  'Tidewrack lagoons: swim, dive for the Sunken Relic, collect tide shells and trade them for rare blades.',
];

class Game {
  constructor() {
    this.canvas = $('game');
    this.quality = store.get('quality', 'high');
    this.settings = { sens: store.get('sens', 1), invert: store.get('invert', false), lefty: store.get('lefty', false), whirl: store.get('whirl', true), calm: store.get('calm', matchMedia('(prefers-reduced-motion: reduce)').matches), big: store.get('big', false), contrast: store.get('contrast', false) };
    TELE.highContrast = this.settings.contrast;
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(58, 1, 0.1, 1200);

    this.floor = 1; this.slot = null; this.saveTimer = 30;
    this.festive = store.get('seasonal', true) && festiveSeason();
    this.world = new World(this.scene, this.floor, null, this.festive);
    this.player = new Player(this.scene);
    this.fx = new Particles(this.scene);
    this.shockwaves = new Shockwaves(this.scene);
    this.dmg = new DamageNumbers($('dmg-layer'), this.camera);
    this.plates = new Nameplates($('dmg-layer'), this.camera);
    this.ally = new Companion(this);
    this.audio = new Audio();
    this.input = new Input($('touch-layer'));
    this.audio.setMuted(store.get('muted', false));

    this.enemies = []; this.projectiles = []; this.pickups = []; this.hazards = []; this.waves = []; this.meteors = []; this.loot = []; this.props = [];
    this.firePatchGeo = new THREE.CircleGeometry(1, 16).rotateX(-Math.PI / 2);
    this.dprScale = 1; this.slowT = 0; this.fastT = 0;
    this.projGeo = new THREE.IcosahedronGeometry(0.32, 1);
    this.shardGeo = new THREE.OctahedronGeometry(0.16, 0);
    this.healGeo = new THREE.IcosahedronGeometry(0.25, 0);
    this.shardMat = new THREE.MeshBasicMaterial({ color: 0xffb050 });
    this.healMat = new THREE.MeshBasicMaterial({ color: 0x60ff9a });
    this.hazardGeo = new THREE.CylinderGeometry(1, 1, 0.8, 64, 1, true); this.hazardGeo.translate(0, 0.4, 0);

    occluderUniforms.uCamPos.value = this.camera.position; occluderUniforms.uHeroPos.value = new THREE.Vector3();
    this.camYaw = 0; this.camPitch = 0.38; this.camTarget = new THREE.Vector3(); this.camDist = 9.5;
    this.lookIdle = 0; this.shakeAmt = 0; this.hitstop = 0;
    this.state = 'title';
    this.setupComposer();
    this.setupMinimap();
    this.bindUI();
    this.resize();
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('orientationchange', () => setTimeout(() => this.resize(), 200));
    // iPhone: app switch / lock screen -> save immediately so nothing is lost
    document.addEventListener('visibilitychange', () => { if (document.hidden && (this.state === 'playing' || this.state === 'paused')) { this.save('background'); this.pause(); } });
    window.addEventListener('pagehide', () => this.save('background'));
    this.resetRun();
    this.clock = new THREE.Clock();
    this.fpsAcc = 0; this.fpsN = 0; this.frame = 0;
    this.fpsCap = store.get('fpsCap', 0); this.lastFrameT = 0;
    this.renderer.setAnimationLoop((t) => {
      // optional frame cap: skip display refreshes that arrive too soon (saves battery on 120 Hz screens)
      if (this.fpsCap && t - this.lastFrameT < 1000 / this.fpsCap - 2) return;
      this.lastFrameT = t;
      this.tick();
    });
    $('best').textContent = store.get('best', 0).toLocaleString();
    // inside the native iOS app (or an installed home-screen app) the "Add to Home Screen" tip is moot
    if (window.Capacitor?.isNativePlatform?.() || navigator.standalone) document.querySelector('#title .hint')?.remove();
    this.refreshTitle();
    window.__game = this; // handy for automated tests
  }

  setupComposer() {
    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.75, 0.55, 0.82);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
  }

  applyQuality() {
    const high = this.quality === 'high';
    const dpr = Math.max(0.75, Math.min(window.devicePixelRatio || 1, high ? 2.5 : 1.6) * this.dprScale);
    this.renderer.setPixelRatio(dpr);
    this.composer.setPixelRatio(dpr);
    const map = high ? 2048 : 1024;
    if (this.world.sun.shadow.mapSize.x !== map) {
      this.world.sun.shadow.mapSize.set(map, map);
      if (this.world.sun.shadow.map) { this.world.sun.shadow.map.dispose(); this.world.sun.shadow.map = null; }
    }
    this.bloom.enabled = true;
    $('opt-quality').textContent = high ? 'High' : 'Battery';
  }

  // Keep the frame rate smooth: lower render scale when fps sags, restore it when there's headroom.
  adaptResolution(fps) {
    if (this.state !== 'playing') return;
    if (fps < 45) { this.slowT++; this.fastT = 0; } else if (fps > 57) { this.fastT++; this.slowT = 0; } else { this.slowT = 0; this.fastT = 0; }
    let next = this.dprScale;
    if (this.slowT >= 2) { next = Math.max(0.55, this.dprScale - 0.15); this.slowT = 0; }
    if (this.fastT >= 5) { next = Math.min(1, this.dprScale + 0.1); this.fastT = 0; }
    if (next !== this.dprScale) { this.dprScale = next; this.resize(); }
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.applyQuality();
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.bloom.resolution.set(w / 2, h / 2);
    this.camera.aspect = w / h;
    this.portrait = h > w;
    this.camera.fov = this.portrait ? 72 : 55;
    this.camera.updateProjectionMatrix();
    this.fx.setScale(h * this.renderer.getPixelRatio());
  }

  // ---------- UI
  bindUI() {
    const tap = (el, fn) => { el.addEventListener('click', (e) => { e.preventDefault(); this.audio.unlock(); this.audio.play('ui'); fn(); }); };
    tap($('btn-start'), () => this.showSlots());
    tap($('btn-continue'), () => { const i = lastSlot(); if (i !== null && readSlot(i)) this.loadGame(i); });
    tap($('btn-slots-back'), () => this.toTitle());
    tap($('btn-import'), () => this.showImport());
    tap($('btn-daily'), () => this.startDaily());
    tap($('btn-weekly'), () => this.startDaily(true));
    tap($('btn-rush'), () => this.startBossRush());
    tap($('btn-boards'), () => this.showBoards());
    tap($('btn-boards-back'), () => this.toTitle());
    tap($('btn-retry'), () => { if (this.rush) { this.startBossRush(); return; } if (this.daily) { this.startDaily(this.daily.weekly); return; } if (this.slot !== null && readSlot(this.slot)) this.loadGame(this.slot); else { this.resetRun(); this.start(); } });
    tap($('btn-go-title'), () => this.toTitle());
    tap($('btn-again'), () => this.start());
    tap($('btn-win-title'), () => this.toTitle());
    tap($('btn-pause'), () => this.pause());
    tap($('btn-resume'), () => this.resume());
    tap($('btn-save'), () => { this.save('manual'); });
    tap($('btn-shop-close'), () => this.closeShop());
    tap($('btn-photo'), () => this.enterPhoto());
    tap($('btn-photo-exit'), () => this.exitPhoto());
    tap($('btn-quit'), () => { this.save('quit'); this.toTitle(); });
    document.querySelectorAll('#pause .tabs button').forEach((b) => tap(b, () => this.menuTab(b.dataset.tab)));
    tap($('opt-quality'), () => { this.quality = this.quality === 'high' ? 'battery' : 'high'; store.set('quality', this.quality); this.resize(); });
    tap($('opt-sound'), () => { const m = !store.get('muted', false); store.set('muted', m); this.audio.setMuted(m); $('opt-sound').textContent = m ? 'Off' : 'On'; });
    $('opt-sound').textContent = store.get('muted', false) ? 'Off' : 'On';
    const musV = $('opt-musvol'), sfxV = $('opt-sfxvol');
    musV.value = store.get('musVol', 1); sfxV.value = store.get('sfxVol', 1);
    const syncVol = () => { store.set('musVol', parseFloat(musV.value)); store.set('sfxVol', parseFloat(sfxV.value)); this.audio.setVolumes(parseFloat(musV.value), parseFloat(sfxV.value)); };
    this.audio.setVolumes(parseFloat(musV.value), parseFloat(sfxV.value));
    musV.addEventListener('input', syncVol);
    sfxV.addEventListener('input', () => { syncVol(); this.audio.play('ui'); });
    const sens = $('opt-sens'); sens.value = this.settings.sens;
    sens.addEventListener('input', () => { this.settings.sens = parseFloat(sens.value); store.set('sens', this.settings.sens); });
    const syncToggles = () => {
      $('opt-invert').textContent = this.settings.invert ? 'On' : 'Off';
      $('opt-lefty').textContent = this.settings.lefty ? 'Left' : 'Right';
      document.body.classList.toggle('lefty', this.settings.lefty);
      this.input.lefty = this.settings.lefty;
    };
    const syncA11y = () => {
      $('opt-calm').textContent = this.settings.calm ? 'On' : 'Off';
      $('opt-big').textContent = this.settings.big ? 'On' : 'Off';
      $('opt-contrast').textContent = this.settings.contrast ? 'On' : 'Off';
      document.body.classList.toggle('calm', this.settings.calm);
      document.body.classList.toggle('big', this.settings.big);
      TELE.highContrast = this.settings.contrast;
    };
    for (const k of ['calm', 'big', 'contrast']) tap($('opt-' + k), () => { this.settings[k] = !this.settings[k]; store.set(k, this.settings[k]); syncA11y(); });
    syncA11y();
    // touch control size + opacity
    const applyBtns = () => {
      document.documentElement.style.setProperty('--btn-scale', store.get('btnSize', 1));
      document.documentElement.style.setProperty('--btn-op', store.get('btnOp', 1));
    };
    for (const [id, key, def] of [['opt-btnsize', 'btnSize', 1], ['opt-btnop', 'btnOp', 1]]) {
      const el = $(id); el.value = store.get(key, def);
      el.addEventListener('input', () => { store.set(key, parseFloat(el.value)); applyBtns(); });
    }
    applyBtns();
    const syncSeason = () => { $('opt-season').textContent = store.get('seasonal', true) ? 'On (December)' : 'Off'; };
    tap($('opt-season'), () => { store.set('seasonal', !store.get('seasonal', true)); syncSeason(); this.festive = store.get('seasonal', true) && festiveSeason(); if (this.world.festive !== this.festive && (this.floor - 1) % THEMES.length === 0) this.banner('Seasonal decorations', 'Applies the next time Emberfall Isle loads', 2); });
    syncSeason();
    const syncWhirl = () => { $('opt-whirl').textContent = this.settings.whirl ? 'On' : 'Off'; };
    tap($('opt-whirl'), () => { this.settings.whirl = !this.settings.whirl; store.set('whirl', this.settings.whirl); syncWhirl(); });
    syncWhirl();
    const syncFps = () => { $('opt-fps').textContent = this.fpsCap ? `${this.fpsCap} fps` : 'Auto (up to 120)'; };
    tap($('opt-fps'), () => { this.fpsCap = this.fpsCap === 0 ? 60 : this.fpsCap === 60 ? 30 : 0; store.set('fpsCap', this.fpsCap); syncFps(); });
    syncFps();
    const syncHaptics = () => { $('opt-haptics').textContent = store.get('haptics', true) ? 'On' : 'Off'; };
    tap($('opt-haptics'), () => { store.set('haptics', !store.get('haptics', true)); syncHaptics(); this.vibrate(20); });
    syncHaptics();
    tap($('opt-invert'), () => { this.settings.invert = !this.settings.invert; store.set('invert', this.settings.invert); syncToggles(); });
    tap($('opt-lefty'), () => { this.settings.lefty = !this.settings.lefty; store.set('lefty', this.settings.lefty); syncToggles(); });
    syncToggles();
    // first touch anywhere unlocks audio on iOS
    window.addEventListener('touchend', () => this.audio.unlock(), { once: true });
    window.addEventListener('keydown', (e) => { if (this.state === 'title' && $('title').classList.contains('show') && (e.code === 'Enter')) { this.audio.unlock(); this.showSlots(); } });
  }

  show(id) { for (const s of ['title', 'slots', 'pause', 'gameover', 'victory', 'boons', 'shop', 'boards']) $(s).classList.toggle('show', s === id); document.body.classList.toggle('in-game', id === null); }

  banner(text, sub = '', dur = 2.2) {
    const b = $('banner');
    b.innerHTML = `<div class="b-main">${text}</div>${sub ? `<div class="b-sub">${sub}</div>` : ''}`;
    b.classList.remove('show'); void b.offsetWidth; b.classList.add('show');
    clearTimeout(this.bannerT); this.bannerT = setTimeout(() => b.classList.remove('show'), dur * 1000);
  }

  // ---------- run lifecycle
  resetRun({ keepHero = false } = {}) {
    const wantSeed = this.daily ? this.daily.seed : null;
    if (this.world.floor !== this.floor || (this.world.seed !== (wantSeed ?? this.world.seed)) || (!this.daily && this.world.daily) || this.world.festiveWanted !== this.festive) { this.rebuildWorld(wantSeed); this.world.daily = !!this.daily; }
    for (const e of this.enemies) e.dispose();
    for (const p of this.projectiles) this.scene.remove(p.mesh);
    for (const p of this.pickups) this.scene.remove(p.mesh);
    for (const h of this.hazards) { this.scene.remove(h.mesh); h.mesh.material.dispose(); }
    this.enemies = []; this.projectiles = []; this.pickups = []; this.hazards = [];
    this.dmg.clear(); this.plates.clear();
    if (keepHero) {
      const p = this.player;
      p.pos.set(0, 6, 7); p.vel.set(0, 0, 0); p.yaw = Math.PI; p.hp = p.maxHp; p.dead = false; p.root.visible = true;
      p.attack = null; p.skill = null; p.postDelay = 0; p.invuln = 0; p.skillCd = {};
    } else { this.player.reset(); this.player.equip({ ...STARTER }); }
    this.player.pos.y = this.world.height(this.player.pos.x, this.player.pos.z);
    for (const w of this.waves) this.scene.remove(w.mesh);
    for (const m of this.meteors) this.scene.remove(m.ring, m.rock);
    for (const v of this.vents || []) this.scene.remove(v.ring);
    this.vents = []; this.ventT = 4;
    for (const L of this.loot) this.scene.remove(L.g);
    for (const o of this.props) this.scene.remove(o.g);
    this.props = [];
    this.waves = []; this.meteors = []; this.loot = [];
    this.world.unlightAll();
    this.world.resetRelics(); this.relicsFound = 0;
    this.pendingBoonT = 0;
    this.tut = { step: store.get('tutorialDone', false) ? 99 : 0, t: 0 };
    this.world.altarCrystal.material.emissiveIntensity = 0.4;
    this.fish = null;
    this.trial = null; this.boss = null; this.twin = null; this.bossTriggered = false; this.lockTarget = null; this.slowmo = 0; this.cine = null; document.body.classList.remove('cine');
    this.canvas.classList.remove('slowmo');
    this.spawnTimer = 6;
    if (!keepHero) { this.runTime = 0; this.score = 0; this.kills = 0; this.maxCombo = 0; this.ach = { got: {}, parries: 0, switches: 0 }; }
    this.combo = 0; this.comboT = 0; this.floorTime = 0;
    this.camYaw = this.player.yaw + Math.PI; this.camPitch = 0.38;
    this.camTarget.copy(this.player.pos);
    this.gameOverT = 0; this.gateT = 0; this.cleared = false;
    this.quest = null; this.questsDone = 0;
    if (this.satchel) { this.scene.remove(this.satchel); this.satchel = null; }
    if (this.gate) { this.scene.remove(this.gate.g); this.gate.g.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); this.gate = null; }
    this.world.altarCrystal.visible = true;
    this.ally.setActive(this.floor >= 2);
    if (this.ally.active) this.ally.spawnNear(this.player.pos);
    this.updateHUD(true);
  }

  start() {
    this.audio.unlock();
    this.state = 'playing'; this.show(null);
    this.input.reset();
    this.clock.getDelta();
    this.syncSkillButtons();
    this.audio.setMood(this.floor - 1);
    if (this.daily || this.rush) { /* these modes show their own banners */ }
    else if (this.floorTime === 0 && this.tier === 0) this.briefing();
    else this.banner(`Floor ${this.floor}`, this.world.theme.name, 2);
  }
  // ---------- photo mode: frozen world, free orbit camera, no HUD
  enterPhoto() {
    this.state = 'photo'; this.show(null);
    document.body.classList.add('photo'); document.body.classList.remove('in-game');
    this.photoZoom = this.camDist; this.input.reset();
    $('photo-bar').hidden = false; clearTimeout(this.photoT);
    this.photoT = setTimeout(() => $('photo-bar').classList.add('dim'), 2500);
  }
  exitPhoto() {
    document.body.classList.remove('photo'); $('photo-bar').hidden = true; $('photo-bar').classList.remove('dim');
    this.state = 'paused'; this.show('pause'); this.renderMenu();
  }

  briefing() {
    const t = this.world.theme, el = $('briefing');
    const ally = this.floor === 2 ? `<p class="ally-line"><b>${ALLY_NAME}:</b> "You looked lonely up there. I'll watch your back. Call it a switch when you need me."</p>` : '';
    const cyc = Math.floor((this.floor - 1) / THEMES.length) + 1;
    const cycle = cyc > 1 ? `<em>Cycle ${cyc}${t.cycleLine ? ` · ${t.cycleLine}` : ': the Hollow grow stronger with every climb.'}</em>` : '';
    el.innerHTML = `<small>Floor ${this.floor}</small><b>${t.name}</b><p>${t.lore}</p>${ally}${cycle}<span>Relight the three beacons, then face the floor boss.</span>`;
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  }

  pause() { if (this.state !== 'playing') return; this.state = 'paused'; this.show('pause'); this.renderMenu(); }

  // ---------- floors, save slots, title flow
  rebuildWorld(seed = null) {
    if (!this.daily && !this.rush && this.floor > store.get('deepest', 1)) store.set('deepest', this.floor);
    this.world.dispose();
    this.world = new World(this.scene, this.floor, seed, this.festive);
    this.setupMinimap();
    this.resize();
  }

  snapshot() {
    const p = this.player;
    return {
      name: p.name, floor: this.floor, level: p.level, exp: p.exp, hp: Math.ceil(p.hp), maxHp: p.maxHp, ember: p.ember,
      stats: { damageMul: p.damageMul, speedMul: p.speedMul, dashCdMul: p.dashCdMul, emberMul: p.emberMul, lifesteal: p.lifesteal, revive: p.revive, flameWave: p.flameWave, armor: p.armor, ignite: p.ignite },
      gold: p.gold, potions: p.potions, upgrades: p.upgrades, fish: p.fish, shells: p.shells || 0, mealT: Math.round(p.mealT || 0),
      capeDye: p.capeDye || 'ember', boons: p.boons, skillSlots: p.skillSlots, mastery: p.mastery, weapon: p.weapon, inventory: p.inventory,
      pos: [p.pos.x, p.pos.y, p.pos.z], yaw: p.yaw,
      beacons: this.world.beacons.map((b) => b.lit), relics: this.world.relics.map((r) => r.taken),
      cleared: !!this.cleared, allyMastery: this.ally.body.mastery, night: this.world.nightTarget || 0, skyRelic: !!this.world.skyRelic?.taken, sunkenRelic: !!this.world.sunkenRelic?.taken, shellsTaken: (this.world.shells || []).map((o) => o.taken), chests: this.world.chests.map((c) => c.opened), ach: this.ach, allyWeapon: this.ally.weapon || null, iron: !!this.iron, quest: this.quest, questsDone: this.questsDone,
      score: Math.round(this.score), kills: this.kills, maxCombo: this.maxCombo, runTime: this.runTime, floorTime: this.floorTime,
    };
  }

  applySnapshot(d) {
    const p = this.player;
    p.name = d.name || 'Wanderer'; p.level = d.level || 1; p.exp = d.exp || 0;
    p.maxHp = d.maxHp || 100; p.hp = Math.max(1, Math.min(p.maxHp, d.hp || p.maxHp)); p.ember = d.ember || 0;
    Object.assign(p, d.stats || {});
    p.boons = d.boons || []; p.skillSlots = d.skillSlots || ['sweep', null];
    p.capeDye = CAPES.some((c) => c.id === d.capeDye) ? d.capeDye : 'ember'; this.applyCape(); p.gold = d.gold || 0; p.potions = d.potions ?? 1; p.upgrades = d.upgrades || {}; p.fish = d.fish || 0; p.shells = d.shells || 0; p.mealT = d.mealT || 0;
    p.mastery = d.mastery || {}; p.inventory = d.inventory || []; p.equip(d.weapon || { ...STARTER });
    (d.beacons || []).forEach((lit, i) => { if (lit && this.world.beacons[i]) this.world.lightBeacon(i); });
    this.world.restore = this.world.restoreTarget; this.world.applyPalette(this.world.restore);
    (d.relics || []).forEach((t, i) => { const r = this.world.relics[i]; if (t && r) { r.taken = true; r.group.visible = false; } });
    this.relicsFound = this.world.relics.filter((r) => r.taken).length;
    this.world.night = this.world.nightTarget = d.night || 0; this.world.applyPalette(this.world.restore);
    (d.chests || []).forEach((o, i) => { const c = this.world.chests[i]; if (o && c) { c.opened = true; c.woke = true; c.lidPivot.rotation.x = -1.9; } });
    if (d.skyRelic && this.world.skyRelic) { this.world.skyRelic.taken = true; this.world.skyRelic.group.visible = false; }
    (d.shellsTaken || []).forEach((t, i) => { const o = this.world.shells?.[i]; if (t && o) { o.taken = true; o.mesh.visible = false; } });
    if (d.sunkenRelic && this.world.sunkenRelic) { this.world.sunkenRelic.taken = true; this.world.sunkenRelic.group.visible = false; }
    if (d.pos) {
      p.pos.set(d.pos[0], 0, d.pos[2]);
      // never resume standing on an unlit beacon (it would start a trial instantly) — step back a little
      for (const b of this.world.beacons) if (!b.lit && Math.hypot(p.pos.x - b.x, p.pos.z - b.z) < 9) { const a = Math.atan2(p.pos.z - b.z, p.pos.x - b.x); p.pos.x = b.x + Math.cos(a) * 10; p.pos.z = b.z + Math.sin(a) * 10; }
      p.pos.y = this.world.height(p.pos.x, p.pos.z);
    }
    p.yaw = d.yaw ?? Math.PI;
    this.ach = d.ach || { got: {}, parries: 0, switches: 0 };
    this.iron = !!d.iron;
    this.ally.weapon = d.allyWeapon || null;
    this.ally.body.mastery = d.allyMastery || {};
    if (this.ally.weapon) this.ally.body.equip(this.ally.weapon);
    this.applyCape();
    this.quest = d.quest || null; this.questsDone = d.questsDone || 0;
    if (this.quest) this.placeSatchel();
    if (d.cleared) this.openGate(false);
    this.score = d.score || 0; this.kills = d.kills || 0; this.maxCombo = d.maxCombo || 0; this.runTime = d.runTime || 0; this.floorTime = d.floorTime || 1;
    this.camYaw = p.yaw + Math.PI; this.camTarget.copy(p.pos);
    if (this.ally.active) this.ally.spawnNear(p.pos);
  }

  save(reason = 'auto') {
    if (this.slot === null || this.player.dead) return false;
    if (!(this.state === 'playing' || this.state === 'paused' || this.state === 'boon' || this.state === 'victory' || this.state === 'shop')) return false;
    const ok = writeSlot(this.slot, this.snapshot());
    this.wantThumb = this.slot; // captured right after the next frame renders
    setLastSlot(this.slot);
    this.saveTimer = 30;
    const el = $('save-ind');
    el.textContent = ok ? (reason === 'manual' ? 'Game saved' : 'Saved') : 'Save failed: storage is full or blocked';
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    return ok;
  }

  newGame(slot, name, iron = false) {
    this.ally.body.mastery = {};
    this.ally.weapon = null; this.ally.body.equip({ uid: 'ally', name: 'Tidesong', rarity: 'rare', atk: 0, crit: 5, cdr: 0, color: 0x50e0ff }); this.applyCape();
    this.slot = slot; this.floor = 1; this.daily = null; this.rush = null;
    this.resetRun();
    this.iron = !!iron;
    this.player.name = (name || 'Wanderer').trim().slice(0, 16) || 'Wanderer';
    this.state = 'playing'; this.save('new');
    this.start();
  }

  loadGame(slot) {
    const d = readSlot(slot); if (!d) return;
    this.daily = null; this.rush = null;
    this.slot = slot; this.floor = d.floor || 1;
    this.resetRun();
    this.applySnapshot(d);
    setLastSlot(slot);
    this.start();
  }

  toTitle() {
    this.state = 'title'; this.slot = null; this.daily = null; this.rush = null;
    this.refreshTitle(); this.show('title');
  }

  refreshTitle() {
    $('btn-rush').hidden = !store.get('rushUnlocked', false);
    const rb = store.get('rushBest', 0);
    $('btn-rush').innerHTML = `Boss Rush${rb ? ` <small>best ${Math.floor(rb / 60)}:${String(Math.floor(rb % 60)).padStart(2, '0')}</small>` : ''}`;
    const di = this.dailyInfo(), db = store.get('daily', {})[di.key];
    const yd = new Date(Date.now() - 864e5), yk = `${yd.getUTCFullYear()}-${yd.getUTCMonth() + 1}-${yd.getUTCDate()}`, yb = store.get('daily', {})[yk];
    $('btn-daily').innerHTML = `Daily Trial <small>${di.mod.name}${db ? ` · best ${db.toLocaleString()}` : ''}${yb ? ` · yesterday ${yb.toLocaleString()}` : ''}</small>`;
    const wi = this.dailyInfo(true), wb = store.get('weekly', {})[wi.key];
    const lw = new Date(Date.now() - 7 * 864e5), lwk = `${lw.getUTCFullYear()}-W${Math.floor((lw - Date.UTC(lw.getUTCFullYear(), 0, 1)) / 604800000) + 1}`, lwb = store.get('weekly', {})[lwk];
    $('btn-weekly').innerHTML = `Weekly Challenge <small>${wi.mod.name}${wb ? ` · best ${wb.toLocaleString()}` : ''}${lwb ? ` · last week ${lwb.toLocaleString()}` : ''}</small>`;
    const fallen = store.get('fallen', []);
    $('fallen').hidden = !fallen.length;
    if (fallen.length) $('fallen').innerHTML = `<b>Hall of the Fallen</b> ${fallen.slice(0, 5).map((f) => `<span>${esc(f.name)} · Lv ${f.level} · Floor ${f.floor}</span>`).join('')}`;
    const i = lastSlot(), d = i !== null ? readSlot(i) : null;
    const btn = $('btn-continue');
    btn.hidden = !d;
    if (d) btn.innerHTML = `Continue <small>${esc(d.name)} · Lv ${d.level} · Floor ${d.floor}</small>`;
  }

  showSlots() {
    const box = $('slot-list'); box.innerHTML = '';
    for (let i = 0; i < SLOT_COUNT; i++) {
      const d = readSlot(i);
      const card = document.createElement('div');
      card.className = 'slot' + (d ? '' : ' empty');
      if (d) {
        const theme = themeFor(d.floor || 1), thumb = readThumb(i);
        card.innerHTML = `${thumb ? `<img class="slot-thumb" src="${thumb}" alt="Where ${esc(d.name)} last saved">` : ''}<div class="slot-top"><b>${esc(d.name)}</b><span>${d.iron ? '<em class="iron-badge">IRON</em> ' : ''}Lv ${d.level}</span></div>
          <div class="slot-floor">Floor ${d.floor} · ${theme.name}</div>
          <div class="slot-meta"><span>${(d.beacons || []).filter(Boolean).length}/3 beacons</span><span>${fmtTime(d.runTime)}</span><span>${fmtAgo(d.savedAt)}</span></div>
          <div class="slot-actions"><button class="primary" data-a="load">Continue</button><button data-a="exp">Export</button><button data-a="del">Delete</button></div>`;
        card.querySelector('[data-a=load]').onclick = () => { this.audio.play('ui'); this.loadGame(i); };
        card.querySelector('[data-a=exp]').onclick = () => this.showCode(exportCode(i), d.name);
        const del = card.querySelector('[data-a=del]');
        del.onclick = () => {
          if (del.dataset.armed) { deleteSlot(i); deleteThumb(i); if (lastSlot() === i) setLastSlot(null); this.showSlots(); return; }
          del.dataset.armed = '1'; del.textContent = 'Tap again to delete'; del.classList.add('warn');
          setTimeout(() => { if (del.isConnected) { delete del.dataset.armed; del.textContent = 'Delete'; del.classList.remove('warn'); } }, 2500);
        };
      } else {
        card.innerHTML = `<div class="slot-top"><b>Slot ${i + 1}</b><span>Empty</span></div>
          <label class="slot-name" for="slot-name-${i}">Your name</label>
          <input id="slot-name-${i}" maxlength="16" value="Wanderer" autocomplete="off" />
          <label class="iron-opt" for="slot-iron-${i}"><input type="checkbox" id="slot-iron-${i}" /> <span><b>Iron Oath</b> One life. Falling deletes this save. +50% gold and weapon drops.</span></label>
          <div class="slot-actions"><button class="primary" data-a="new">New game</button></div>`;
        card.querySelector('[data-a=new]').onclick = () => { this.audio.play('ui'); this.newGame(i, card.querySelector(`#slot-name-${i}`).value, card.querySelector(`#slot-iron-${i}`).checked); };
      }
      box.appendChild(card);
    }
    this.show('slots');
  }

  showCode(code, name) {
    const box = $('code-panel');
    box.hidden = false;
    $('code-title').textContent = `Save code for ${name}`;
    $('code-hint').textContent = 'Copy this code, then on your other device choose Import save code and paste it.';
    const ta = $('code-text'); ta.value = code; ta.readOnly = true;
    $('code-actions').innerHTML = '<button id="code-copy" class="primary">Copy code</button><button id="code-close">Close</button>';
    $('code-copy').onclick = async () => {
      try { await navigator.clipboard.writeText(code); $('code-copy').textContent = 'Copied'; }
      catch { ta.focus(); ta.select(); $('code-copy').textContent = 'Select all and copy'; }
    };
    $('code-close').onclick = () => { box.hidden = true; };
  }

  showImport() {
    const box = $('code-panel');
    box.hidden = false;
    $('code-title').textContent = 'Import save code';
    $('code-hint').textContent = 'Paste a code that starts with EMBER1:, then choose a slot to store it in.';
    const ta = $('code-text'); ta.value = ''; ta.readOnly = false; ta.focus();
    $('code-actions').innerHTML = [0, 1, 2].map((i) => `<button data-slot="${i}">Into slot ${i + 1}${readSlot(i) ? ' (replace)' : ''}</button>`).join('') + '<button id="code-close">Cancel</button>';
    $('code-actions').querySelectorAll('[data-slot]').forEach((b) => b.onclick = () => {
      const d = importCode(ta.value);
      if (!d) { $('code-hint').textContent = 'That code isn\u2019t valid. Make sure you copied all of it, starting with EMBER1:'; return; }
      writeRaw(+b.dataset.slot, d); box.hidden = true; this.showSlots();
    });
    $('code-close').onclick = () => { box.hidden = true; };
  }

  // ---------- boss intro: camera swoop + name card while the boss emerges
  bossIntro(b) {
    this.cine = { t: 0, dur: 2.6, boss: b };
    document.body.classList.add('cine');
    this.player.invuln = Math.max(this.player.invuln, 3);
    const titles = ['Warden of the First Flame', 'Keeper of the Frozen Stair', 'Mother of the Overgrowth', 'Tyrant of the Caldera', 'Colossus of the Fallen Stars', 'Leviathan of the Drowned Bells'];
    const el = $('bosscard');
    const cyc = this.world.theme.cycle, title = titles[(this.floor - 1) % titles.length] + (cyc ? ', returned from the dark' : '');
    el.innerHTML = `<small>Floor ${this.floor} Guardian</small><b>${b.name}</b><span>${title}</span>`;
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  }

  // per-save tally of which Hollow slowed / rooted / grabbed the hero (shown in the bestiary)
  afflict(type, kind) { const A = (this.ach.afflict = this.ach.afflict || {}); const e = (A[type] = A[type] || {}); e[kind] = (e[kind] || 0) + 1; }

  // lifetime treasure tallies shown on the Records board
  tally(k, n = 1) { const T = store.get('treasure', {}); T[k] = (T[k] || 0) + n; store.set('treasure', T); }

  // ---------- local leaderboards
  showBoards() {
    const mmss = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
    const daily = Object.entries(store.get('daily', {})).sort((a, b) => (a[0] < b[0] ? 1 : -1)).slice(0, 10);
    const rush = store.get('rushHistory', []);
    const fallen = store.get('fallen', []);
    const today = this.dailyInfo().key;
    const list = (rows, empty) => rows.length ? `<ol>${rows.join('')}</ol>` : `<p class="empty-note">${empty}</p>`;
    $('boards-body').innerHTML = `
      <div class="board"><h3>Best score</h3><p class="big">${store.get('best', 0).toLocaleString()}</p><p class="empty-note">Deepest floor reached: ${store.get('deepest', 1)} · ${themeFor(store.get('deepest', 1)).name}</p></div>
      <div class="board"><h3>Daily Trial</h3>${list(daily.map(([d, v]) => `<li${d === today ? ' class="today"' : ''}><span>${d}${d === today ? ' · today' : ''}</span><b>${v.toLocaleString()}</b></li>`), 'No Daily Trials played yet.')}</div>
      <div class="board"><h3>Fastest floor clears</h3>${list(Object.entries(store.get('floorBest', {})).sort((a, b) => a[0] - b[0]).map(([f, t]) => `<li><span>Floor ${f} · ${themeFor(+f).name}</span><b>${mmss(t)}</b></li>`), 'Clear a floor to set a time.')}</div>
      <div class="board"><h3>Treasures (all runs)</h3>${(() => { const T = store.get('treasure', {}); return `<ol class="plain">${[['Sky Relics', T.sky], ['Sunken Relics', T.sunken], ['Fireworks watched', T.fireworks], ['Tide shells found', T.shells], ['Shells traded', T.traded]].map(([a, b]) => `<li><span>${a}</span><b>${b || 0}</b></li>`).join('')}</ol>`; })()}</div>
      <div class="board"><h3>Weekly Challenge</h3>${list(Object.entries(store.get('weekly', {})).sort((a, b) => (a[0] < b[0] ? 1 : -1)).slice(0, 8).map(([w, v]) => `<li><span>${w}</span><b>${v.toLocaleString()}</b></li>`), 'No Weekly Challenges played yet.')}</div>
      <div class="board"><h3>Boss Rush</h3>${list(rush.map((r) => `<li><span>${new Date(r.at).toLocaleDateString()}</span><b>${mmss(r.t)}</b></li>`), store.get('rushUnlocked', false) ? 'No clears yet.' : 'Clear Floor 5 to unlock Boss Rush.')}</div>
      <div class="board"><h3>Hall of the Fallen</h3>${list(fallen.map((f) => `<li><span>${esc(f.name)} · Lv ${f.level}</span><b>Floor ${f.floor}</b></li>`), 'No Iron Oath heroes have fallen.')}</div>`;
    this.show('boards');
  }

  // ---------- Boss Rush: every floor boss back to back (unlocked after Floor 5)
  startBossRush() {
    this.daily = null; this.slot = null; this.iron = false;
    this.rush = { round: 1, startT: 0 };
    this.floor = 1; this.resetRun();
    const p = this.player;
    p.name = 'Challenger';
    for (let i = 1; i < 25; i++) { p.level++; p.maxHp += 8; p.damageMul += 0.04; }
    p.hp = p.maxHp; p.potions = 3; p.capeDye = 'ember'; this.applyCape(); p.skillSlots = ['cascade', 'lance'];
    p.equip(rollWeapon(5, { rarity: 3 }));
    this.runTime = 0;
    this.startRushRound();
  }

  startRushRound() {
    const r = this.rush, p = this.player;
    this.floor = r.round;
    this.resetRun({ keepHero: true });
    this.world.beacons.forEach((b, i) => this.world.lightBeacon(i));
    this.world.restore = this.world.restoreTarget; this.world.applyPalette(this.world.restore);
    this.bossTriggered = true;
    p.pos.set(0, this.world.height(0, 14), 14); p.yaw = Math.PI; p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.35);
    this.camYaw = 0; this.camTarget.copy(p.pos);
    this.boss = this.spawnEnemy('warden', 0, -2, { tier: 0 });
    this.state = 'playing'; this.start();
    this.bossIntro(this.boss);
    this.banner(`Boss Rush ${r.round} / ${THEMES.length}`, `${this.boss.name} · ${this.world.theme.name}`, 2.5);
  }

  // ---------- Daily Trial: same island + modifier for everyone today; no save slot
  hasMod(id) { return !!this.daily && this.daily.mods.some((m) => m.id === id); }

  dailyInfo(weekly = false) {
    const d = new Date();
    let key = `${d.getUTCFullYear()}-${d.getUTCMonth() + 1}-${d.getUTCDate()}`;
    if (weekly) { const jan1 = Date.UTC(d.getUTCFullYear(), 0, 1); key = `${d.getUTCFullYear()}-W${Math.floor((d - jan1) / 604800000) + 1}`; }
    let h = 2166136261; for (const c of key) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
    h = h >>> 0;
    const mods = [
      { id: 'glass', name: 'Glass Cannon', desc: 'You deal and take 50% more damage.' },
      { id: 'swarm', name: 'Swarm', desc: 'The Hollow come twice as often.' },
      { id: 'kindle', name: 'Kindled', desc: 'Ember Nova charges twice as fast.' },
      { id: 'iron', name: 'Ironhide', desc: 'Hollow have 50% more HP but drop double gold.' },
    ];
    const m1 = mods[(h >>> 8) % mods.length];
    if (!weekly) return { key, weekly, seed: 1000 + (h % 90000), floor: 1 + (h % 5), mod: m1, mods: [m1] };
    const rest = mods.filter((m) => m !== m1), m2 = rest[(h >>> 16) % rest.length];
    return { key, weekly, seed: 1000 + (h % 90000), floor: 3 + (h % 3), mod: { id: 'stack', name: `${m1.name} + ${m2.name}`, desc: `${m1.desc} ${m2.desc}` }, mods: [m1, m2] };
  }

  startDaily(weekly = false) {
    const info = this.dailyInfo(weekly);
    this.daily = info; this.rush = null; this.slot = null; this.iron = false; this.floor = info.floor;
    this.resetRun();
    const p = this.player;
    p.name = 'Challenger';
    for (let i = 1; i < 10; i++) { p.level++; p.maxHp += 8; p.damageMul += 0.04; }
    p.hp = p.maxHp; p.skillSlots = ['sweep', 'lance']; p.potions = 2;
    p.equip(rollWeapon(info.floor, { minRarity: 1 }));
    if (weekly) { for (let i = 0; i < 6; i++) { p.level++; p.maxHp += 8; p.damageMul += 0.04; } p.hp = p.maxHp; p.skillSlots = ['cascade', 'lance']; p.potions = 3; p.equip(rollWeapon(info.floor, { rarity: 2 })); }
    if (this.hasMod('kindle')) p.emberMul *= 2;
    if (this.hasMod('glass')) p.damageMul *= 1.5;
    this.state = 'playing';
    this.start();
    this.banner(`${weekly ? 'Weekly Challenge' : 'Daily Trial'} · ${info.key}`, `${info.mod.name}: ${info.mod.desc}`, 3.5);
  }

  // ---------- status menu (pause)
  renderMenu() {
    const p = this.player;
    $('m-name').textContent = `${p.name} · Lv ${p.level}`;
    $('m-floor').textContent = `Floor ${this.floor} · ${this.world.theme.name}`;
    const pct = (v) => Math.round((v - 1) * 100);
    $('tab-status').innerHTML = `<div class="statgrid">
      <div><span>HP</span><b>${Math.ceil(p.hp)} / ${p.maxHp}</b></div>
      <div><span>EXP</span><b>${p.exp} / ${p.expToNext}</b></div>
      <div><span>Attack</span><b>+${pct(p.atkMul)}%</b></div>
      <div><span>Crit chance</span><b>${Math.round(p.critChance * 100)}%</b></div>
      <div><span>Weapon</span><b style="color:${rarityOf(p.weapon).css}">${esc(p.weapon.name)}</b></div>
      <div><span>Speed</span><b>+${pct(p.speedMul)}%</b></div>
      <div><span>Damage taken</span><b>−${Math.round(p.armor * 100)}%</b></div>
      <div><span>Beacons</span><b>${this.tier} / 3</b></div>
      <div><span>Relics</span><b>${this.relicsFound} / ${this.world.relics.length}</b></div>
      <div><span>Gold</span><b>${p.gold.toLocaleString()}</b></div>
      <div><span>Potions</span><b>${p.potions} / 5</b></div>
      <div><span>Play time</span><b>${fmtTime(this.runTime)}</b></div>
    </div>
    <div class="boonlist">${p.boons.length ? p.boons.map((id) => { const b = BOONS.find((x) => x.id === id); return b ? `<button class="boon-chip" data-desc="${esc(b.desc)}">${b.icon} ${b.name}</button>` : ''; }).join('') : '<em>No boons yet. Light a beacon to earn one.</em>'}</div>
    <p id="boon-detail" class="empty-note">${p.boons.length ? 'Tap a boon to see what it does.' : ''}</p>`;
    $('tab-status').querySelectorAll('.boon-chip').forEach((c) => c.addEventListener('click', () => {
      $('tab-status').querySelectorAll('.boon-chip').forEach((o) => o.classList.toggle('on', o === c));
      $('boon-detail').textContent = c.textContent.trim() + ': ' + c.dataset.desc;
    }));
    const sk = $('tab-skills'); sk.innerHTML = '';
    for (const id of SKILL_ORDER) {
      const d = SKILLS[id], ok = d.unlock <= p.level && (!d.requires || (p.weapon.cls || 'sword') === d.requires);
      if (d.requires && !ok && !p.inventory.some((w) => w.cls === d.requires)) continue; // stays secret until you find dual blades
      const row = document.createElement('div');
      row.className = 'skillrow' + (ok ? '' : ' locked');
      row.style.setProperty('--sc', '#' + d.color.toString(16).padStart(6, '0'));
      row.innerHTML = `<div class="sk-info"><b>${d.name}</b><span>${ok ? d.desc : d.requires ? 'Equip dual blades to use this skill.' : 'Unlocks at Lv ' + d.unlock}</span><small>Cooldown ${p.skillCooldown(d).toFixed(1)}s · used ${p.mastery[id] || 0}×</small></div>
        <div class="sk-mastery" title="Mastery">${'★'.repeat(p.masteryRank(id))}${'☆'.repeat(5 - p.masteryRank(id))}</div>
        <div class="sk-eq">${[0, 1].map((s) => `<button data-s="${s}" ${ok ? '' : 'disabled'} class="${p.skillSlots[s] === id ? 'on' : ''}">Slot ${s + 1}</button>`).join('')}</div>`;
      row.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
        const s = +b.dataset.s, other = 1 - s;
        if (p.skillSlots[other] === id) p.skillSlots[other] = p.skillSlots[s];
        p.skillSlots[s] = id; this.audio.play('ui'); this.renderMenu(); this.syncSkillButtons();
      }));
      sk.appendChild(row);
    }
  }
  renderHelp() {
    const touch = matchMedia('(pointer: coarse)').matches;
    const rows = [
      ['Move', touch ? 'Drag on the left side' : 'WASD / arrows'], ['Camera', touch ? 'Drag on the right side' : 'Mouse drag, Q / R'],
      ['Attack', touch ? '⚔ or tap the right side' : 'J / click'], ['Dash', touch ? '»' : 'K / Shift'],
      ['Jump · Glide', touch ? '⤒, then ⤒ again in the air' : 'Space, then Space in the air'], ['Ember Nova', touch ? '✹ when glowing' : 'E / L'],
      ['Sword Skills', touch ? 'Skill buttons' : 'U / I'], ['Lock on', touch ? '⌖' : 'T'], ['Potion', touch ? '✚' : 'H'], ['Menu', touch ? 'Two-finger swipe down or ❚❚' : 'Esc / Tab'],
    ];
    const tips = [
      ['Beacons', 'Step onto a beacon platform to start its trial. Survive 3 waves to light it, then choose an Ember Boon.'],
      ['Floor boss', 'Light all 3 beacons and return to the altar. Jump over the shockwave rings. Its gate leads to the next floor.'],
      ['Perfect Evade', 'Dash through an attack at the last moment to slow time and gain ember.'],
      ['Ember Whirl', 'Keep holding attack through the 3rd strike of the combo to finish with a spinning slash.'],
      ['Parry', 'Start a swing just as a melee blow lands, facing the attacker, to deflect it and stagger them.'],
      ['Skill Chain', 'Use a different Sword Skill during the pause after one for +30% damage.'],
      ['SWITCH', 'From Floor 2, hit a foe Seren just struck (or the reverse) for +50% damage.'],
      ['Swimming', 'Tidewrack lagoons are deep enough to swim. Jump while swimming to dive; a Sunken Relic glows on the deepest bed.'],
      ['Safe zone', 'The altar plaza keeps the Hollow out. The merchant there sells, forges and gives requests.'],
      ['Saving', 'The game autosaves at checkpoints and when you leave the app. Save codes move a slot to another device.'],
    ];
    $('tab-help').innerHTML = `<div class="help-grid"><div class="board"><h3>Controls</h3><ol class="plain">${rows.map(([a, b]) => `<li><span>${a}</span><b>${b}</b></li>`).join('')}</ol></div>
      <div class="board"><h3>How it works</h3>${tips.map(([a, b]) => `<p class="tip"><b>${a}.</b> ${b}</p>`).join('')}</div>
      <div class="board"><h3>What's new</h3><ol class="plain news">${WHATS_NEW.map((t) => `<li>${t}</li>`).join('')}</ol></div></div>`;
  }

  applyCape() {
    const p = this.player, c = CAPES.find((x) => x.id === p.capeDye) || CAPES[0];
    if (p.cape) p.cape.material.color.setHex(c.color);
    // Seren wears your colours while she carries a blade you gave her; her own pale cape otherwise
    const a = this.ally?.body; if (a?.cape) a.cape.material.color.setHex(this.ally.weapon ? c.color : 0xe8e4f4);
  }
  renderEquipment() {
    const p = this.player, el = $('tab-gear');
    const card = (w, equipped) => {
      const r = rarityOf(w);
      const diff = (k) => { const v = (w[k] || 0) - (p.weapon[k] || 0); return equipped || !v ? '' : `<i class="${v > 0 ? 'up' : 'down'}">${v > 0 ? '+' : ''}${v}</i>`; };
      return `<div class="gear ${equipped ? 'equipped' : ''}" style="--rc:${r.css}" data-uid="${w.uid}">
        <div class="g-name"><b>${esc(w.name)}</b><small>${r.name} ${CLASS_NAMES[w.cls || 'sword']}${equipped ? ' · Equipped' : ''}</small></div>
        <div class="g-stats"><span>ATK +${w.atk}% ${diff('atk')}</span><span>Crit +${w.crit}% ${diff('crit')}</span><span>Skill CD −${w.cdr}% ${diff('cdr')}</span></div>
        ${equipped ? '' : `<div class="g-act"><button data-a="eq">Equip</button>${this.ally.active ? '<button data-a="give">Give to Seren</button>' : ''}<button data-a="drop">Scrap +${this.scrapValue(w)}g</button></div>`}
      </div>`;
    };
    const am = this.ally.body, stars = (id) => '★'.repeat(am.masteryRank(id)) + '☆'.repeat(5 - am.masteryRank(id));
    const allyM = this.ally.active ? `<p class="empty-note">Seren's skills (grow with SWITCH hits): ${am.skillSlots.filter(Boolean).map((id) => `${SKILLS[id].name} <span style="color:#ffd27a">${stars(id)}</span>`).join(' · ')}</p>` : '';
    const allyW = allyM + (this.ally.active ? `<p class="empty-note">Seren wields <b style="color:${rarityOf(this.ally.body.weapon).css}">${esc(this.ally.body.weapon.name)}</b> (ATK +${this.ally.body.weapon.atk}%)</p>` : '');
    el.innerHTML = card(p.weapon, true) + allyW + (p.inventory.length ? `<div class="gear-list">${p.inventory.map((w) => card(w, false)).join('')}</div>` : '<p class="empty-note">No spare weapons yet. Hollow sometimes drop blades, and floor bosses always do.</p>') + `<p class="empty-note">Bag ${p.inventory.length} / 12</p><p class="gear-hint">Sword: balanced · Rapier: fast thrusts, +10% crit · Greatsword: slow, wide, heavy hits · Dual Blades: fast and wide, unlock Twin Tempest</p>`;
    // cape dyes: unlocked account-wide by the deepest floor ever reached
    const deep = Math.max(store.get('deepest', 1), this.floor);
    el.insertAdjacentHTML('beforeend', `<h3 class="rec-h">Cape dyes</h3><div class="capes">${CAPES.map((c) => { const ok = deep >= c.floor; return `<button class="cape-dye ${p.capeDye === c.id || (!p.capeDye && c.id === 'ember') ? 'on' : ''}" data-cape="${c.id}" ${ok ? '' : 'disabled'} style="--cc:#${c.color.toString(16).padStart(6, '0')}"><i></i>${ok ? c.name : `Floor ${c.floor}`}</button>`; }).join('')}</div>`);
    el.querySelectorAll('.cape-dye:not([disabled])').forEach((b) => { b.onclick = () => { p.capeDye = b.dataset.cape; this.applyCape(); this.audio.play('ui'); this.save('cape'); this.renderEquipment(); }; });
    el.querySelectorAll('.gear[data-uid]').forEach((g) => {
      const w = p.inventory.find((x) => x.uid === g.dataset.uid); if (!w) return;
      g.querySelector('[data-a=eq]').onclick = () => { p.inventory = p.inventory.filter((x) => x !== w); if (p.weapon.uid !== 'starter') p.inventory.push(p.weapon); p.equip(w); this.audio.play('ui'); this.renderEquipment(); this.syncSkillButtons();
        if (w.cls === 'dual' && !p.skillSlots.includes('tempest')) this.banner('Dual Blades', 'Sword Skill unlocked: Twin Tempest (equip it in Sword Skills)', 2.6); };
      const give = g.querySelector('[data-a=give]');
      if (give) give.onclick = () => {
        const a = this.ally.body;
        p.inventory = p.inventory.filter((x) => x !== w);
        if (a.weapon.uid !== 'ally' && p.inventory.length < 12) p.inventory.push(a.weapon); // her old blade comes back to you
        a.equip(w); this.ally.weapon = w; this.applyCape();
        this.audio.play('heal'); this.ally.say('back', true);
        this.renderEquipment();
      };
      g.querySelector('[data-a=drop]').onclick = () => { p.inventory = p.inventory.filter((x) => x !== w); p.gold += this.scrapValue(w); this.audio.play('pickup'); this.renderEquipment(); };
    });
  }

  menuTab(t) {
    if (t === 'skills' || t === 'status') this.renderMenu();
    if (t === 'gear') this.renderEquipment();
    if (t === 'help') { this.renderHelp(); store.set('newsSeen', WHATS_NEW[0].slice(0, 40)); }
    document.querySelector('#pause .tabs [data-tab=help]')?.classList.toggle('dot', store.get('newsSeen', '') !== WHATS_NEW[0].slice(0, 40));
    if (t === 'records') this.renderRecords();
    document.querySelectorAll('#pause .tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
    document.querySelectorAll('#pause .tab').forEach((el) => { el.hidden = el.id !== 'tab-' + t; });
  }

  syncSkillButtons() {
    const p = this.player;
    [0, 1].forEach((i) => {
      const btn = $('btn-s' + (i + 1)), id = p.skillSlots[i], d = SKILLS[id];
      btn.hidden = !d || d.unlock > p.level || (d.requires && (p.weapon.cls || 'sword') !== d.requires);
      if (d) { btn.style.setProperty('--sc', '#' + d.color.toString(16).padStart(6, '0')); btn.querySelector('em').textContent = SKILL_GLYPH[id]; btn.setAttribute('aria-label', d.name); }
    });
  }

  skillCallout(def) {
    const el = $('skill-callout');
    el.textContent = def.name; el.style.setProperty('--sc', '#' + def.color.toString(16).padStart(6, '0'));
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    this.audio.play('swing3'); this.shake(0.2); this.vibrate(15);
    const p = this.player.pos;
    this.fx.emit(p.x, p.y + 1.2, p.z, { count: 30, color: def.color, speed: 5, up: 1, size: 0.4, life: 0.5, gravity: 0 });
  }

  chainCallout() {
    const el = $('skill-callout');
    el.textContent = 'CHAIN · ' + el.textContent.replace(/^CHAIN · /, '');
    this.dmg.spawn(new THREE.Vector3(this.player.pos.x, this.player.pos.y + 2.8, this.player.pos.z), 'CHAIN +30%', 'switch');
    this.ach.chains = (this.ach.chains || 0) + 1;
    if (this.ach.chains >= 10) this.unlock('chain10');
  }

  gainExp(n) {
    const p = this.player;
    p.exp += n;
    this.dmg.spawn(new THREE.Vector3(p.pos.x, p.pos.y + 2.4, p.pos.z), `+${n} EXP`, 'exp');
    let leveled = false;
    while (p.exp >= p.expToNext) {
      p.exp -= p.expToNext; p.level++; leveled = true;
      p.maxHp += 8; p.hp = p.maxHp; p.damageMul += 0.04;
    }
    if (leveled) {
      const newSkill = SKILL_ORDER.find((id) => SKILLS[id].unlock === p.level);
      if (newSkill && !p.skillSlots.includes(newSkill)) { if (!p.skillSlots[1]) p.skillSlots[1] = newSkill; }
      this.banner(`LEVEL UP · Lv ${p.level}`, newSkill ? `New Sword Skill: ${SKILLS[newSkill].name}` : 'HP fully restored', 2.4);
      this.audio.play('heal');
      this.fx.emit(p.pos.x, p.pos.y + 1, p.pos.z, { count: 90, color: 0x80e0ff, speed: 4, up: 6, size: 0.45, life: 1.2, gravity: -2, jitter: 1.2 });
      this.shockwaves.spawn(p.pos.x, p.pos.y, p.pos.z, { color: 0x80e0ff, maxR: 5, life: 0.6 });
      this.syncSkillButtons();
      if (this.ally.active) { const a = this.ally.body, frac = a.hp / a.maxHp; this.ally.scale(); a.hp = a.maxHp * frac; }
      this.save('level');
    }
  }
  resume() { this.state = 'playing'; this.show(null); this.input.reset(); this.clock.getDelta(); }

  get tier() { return this.world.beacons.filter((b) => b.lit).length; }

  // ---------- combat API used by player/enemies
  nearestEnemy(pos, maxD) {
    let best = null, bd = maxD;
    for (const e of this.enemies) {
      if (e.dead || e.state === 'spawn') continue;
      const d = Math.hypot(e.pos.x - pos.x, e.pos.z - pos.z) - e.radius;
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }
  // who enemies can fight: the hero, plus the ally when present
  combatants() { return this.ally.alive ? [this.player, this.ally.body] : [this.player]; }
  targetFor(e) {
    if (!this.ally.alive || e.cfg.boss && Math.random() < 0.5) return e.target && !e.target.dead && (e.target === this.player || this.ally.alive) ? e.target : this.player;
    // sticky choice: re-evaluate occasionally, prefer whoever is closer
    if (e.target && !e.target.dead && Math.random() > 0.02) return e.target;
    const a = this.ally.body, p = this.player;
    return a.pos.distanceTo(e.pos) < p.pos.distanceTo(e.pos) * 0.8 ? a : p;
  }
  hurtEntity(T, dmg, from, kb, src = null) { if (T === this.player) this.hurtPlayer(dmg, from, kb, src); else if (T === this.ally.body) this.ally.hurt(dmg, from, kb); }

  aimTarget(entity, maxD) {
    const L = this.lockTarget;
    if (entity === this.player && L && !L.dead && L.pos.distanceTo(entity.pos) < maxD + 3) return L;
    return this.nearestEnemy(entity.pos, maxD);
  }

  toggleLock() {
    if (this.lockTarget) { this.lockTarget = null; this.audio.play('ui'); return; }
    // prefer foes in front of the camera, then distance
    const p = this.player.pos, fx = -Math.sin(this.camYaw), fz = -Math.cos(this.camYaw);
    let best = null, bs = Infinity;
    for (const e of this.enemies) {
      if (e.dead || e.state === 'spawn') continue;
      const dx = e.pos.x - p.x, dz = e.pos.z - p.z, d = Math.hypot(dx, dz);
      if (d > 22) continue;
      const score = d * (1.6 - (dx * fx + dz * fz) / (d || 1));
      if (score < bs) { bs = score; best = e; }
    }
    this.lockTarget = best;
    if (best) this.audio.play('enemyShoot');
  }

  updateLock() {
    const L = this.lockTarget, el = $('reticle');
    if (L && (L.dead || L.pos.distanceTo(this.player.pos) > 30)) {
      // auto-advance to the next nearby foe when the target falls
      const next = this.nearestEnemy(this.player.pos, 12);
      this.lockTarget = next && !next.dead ? next : null;
    }
    $('btn-lock').classList.toggle('on', !!this.lockTarget);
    if (!this.lockTarget || this.state !== 'playing') { el.style.opacity = 0; return; }
    const t = this.lockTarget, v = new THREE.Vector3(t.pos.x, t.pos.y + 1.1 * t.cfg.scale, t.pos.z).project(this.camera);
    if (v.z > 1) { el.style.opacity = 0; return; }
    el.style.opacity = 1;
    el.style.transform = `translate(${(v.x * 0.5 + 0.5) * window.innerWidth}px, ${(-v.y * 0.5 + 0.5) * window.innerHeight}px) translate(-50%, -50%) rotate(${this.world.time * 60}deg)`;
  }

  countAlive() { return this.enemies.filter((e) => !e.dead).length; }

  playerStrike(player, s) {
    const f = player.forward();
    let hitAny = false, crit = false;
    for (const e of this.enemies) {
      if (e.dead || e.state === 'spawn') continue;
      const dx = e.pos.x - player.pos.x, dz = e.pos.z - player.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > s.range + e.radius) continue;
      const dot = (dx * f.x + dz * f.z) / (d || 1);
      if (d > e.radius + 0.6 && dot < Math.cos(s.arc / 2)) continue;
      const isCrit = Math.random() < player.critChance;
      // SWITCH: hitting a foe your partner struck in the last 1.5 s deals +50%
      const now = this.world.time, partnerHit = player.isAlly ? e.lastHeroHit : e.lastAllyHit;
      const isSwitch = this.ally.alive && partnerHit !== undefined && now - partnerHit < 1.5;
      if (player.isAlly) e.lastAllyHit = now; else e.lastHeroHit = now;
      // boss weak point: the core is exposed while it recovers from an attack
      const weak = e.cfg.boss && e.state === 'recover';
      const dmg = Math.round(s.dmg * player.atkMul * (isCrit ? 1.8 : 1) * (isSwitch ? 1.5 : 1) * (weak ? 2 : 1) * (0.9 + Math.random() * 0.2));
      if (weak && now - (this.lastWeakFx || 0) > 0.8) { this.lastWeakFx = now; this.dmg.spawn(new THREE.Vector3(e.pos.x, e.pos.y + 2.6 * e.cfg.scale, e.pos.z), 'WEAK POINT ×2', 'switch'); }
      if (isSwitch && !player.isAlly) { const a = this.ally.body; for (const id of a.skillSlots) if (id) a.mastery[id] = (a.mastery[id] || 0) + 0.5; }
      if (isSwitch) { this.ach.switches++; if (player.isAlly) this.ally.say('switchHit'); }
      if (isSwitch && now - (this.lastSwitchFx || 0) > 1.2) { this.lastSwitchFx = now; this.dmg.spawn(new THREE.Vector3(e.pos.x, e.pos.y + 2.4 * e.cfg.scale, e.pos.z), 'SWITCH!', 'switch'); this.audio.play('crit'); }
      const dir = new THREE.Vector3(dx, 0, dz).normalize();
      const killed = e.takeHit(dmg, dir, s.kb);
      if (s.stun && !killed && !e.cfg.boss) { e.state = 'stagger'; e.t = 0; e.stagger = s.stun; e.hideTele(); }
      hitAny = true; crit ||= isCrit;
      const hp = new THREE.Vector3(e.pos.x, e.pos.y + 1.2 * e.cfg.scale, e.pos.z);
      this.dmg.spawn(hp, String(dmg), isCrit ? 'crit' : '');
      this.fx.emit(hp.x - dir.x * e.radius, hp.y, hp.z - dir.z * e.radius, { count: isCrit ? 26 : 14, color: isCrit ? 0xffffff : 0xffb060, speed: 9, up: 2, size: 0.3, life: 0.4, gravity: 10 });
      this.fx.emit(hp.x, hp.y, hp.z, { count: 6, color: e.cfg.color, speed: 5, up: 2, size: 0.4, life: 0.5, gravity: 8 });
      player.ember = Math.min(player.maxEmber, player.ember + 2.5 * player.emberMul);
      if (player.lifesteal) player.hp = Math.min(player.maxHp, player.hp + player.lifesteal);
      if (player.ignite && !killed) { e.burn = 2 + player.ignite; }
      this.addCombo(dmg);
      if (e.cfg.boss && !killed) this.checkBossPhase(e);
    }
    // swings also cut down incoming projectiles
    for (const p of this.projectiles) {
      const dx = p.pos.x - player.pos.x, dz = p.pos.z - player.pos.z, d = Math.hypot(dx, dz);
      if (d < s.range + 0.5 && (dx * f.x + dz * f.z) / (d || 1) > 0 && Math.abs(p.pos.y - player.pos.y - 1) < 2) {
        p.life = 0; this.fx.emit(p.pos.x, p.pos.y, p.pos.z, { count: 14, color: 0xffffff, speed: 6, size: 0.3, life: 0.3 });
        this.dmg.spawn(p.pos, 'PARRY', 'parry'); this.score += 50; hitAny = true; this.ach.parries++;
      }
    }
    if (s.slam && player.flameWave) this.spawnFlameWave(player);
    if (s.slam) {
      const fx = player.pos.x + f.x * 1.8, fz = player.pos.z + f.z * 1.8;
      this.fx.ring(fx, player.pos.y + 0.2, fz, { count: 26, color: 0xffa040, speed: 7, size: 0.45, life: 0.35 });
      this.shockwaves.spawn(fx, player.pos.y, fz, { color: 0xffa040, maxR: 3, life: 0.3 });
    }
    if (hitAny && player.isAlly) { this.audio.play('hit', 0.6); return; }
    if (hitAny) {
      this.hitstop = s.slam || crit ? 0.085 : 0.05;
      this.shake(s.slam ? 0.45 : 0.22);
      this.audio.play(crit ? 'crit' : 'hit', s.slam ? 1.3 : 1);
      this.vibrate(s.slam ? 18 : 8);
    }
  }

  nova(player) {
    const p = player.pos;
    this.audio.play('nova'); this.shake(1.6); this.hitstop = 0.12; this.vibrate(40);
    this.shockwaves.spawn(p.x, p.y, p.z, { color: 0xffa040, maxR: 11, life: 0.6 });
    this.shockwaves.spawn(p.x, p.y, p.z, { color: 0xffffff, maxR: 7, life: 0.4 });
    this.fx.ring(p.x, p.y + 0.5, p.z, { count: 120, color: 0xff9a40, speed: 18, size: 0.9, life: 0.7 });
    this.fx.emit(p.x, p.y + 1, p.z, { count: 160, color: 0xffc070, speed: 14, up: 6, size: 0.6, life: 1.2, gravity: 4 });
    for (const e of this.enemies) {
      if (e.dead || e.state === 'spawn') continue;
      const dx = e.pos.x - p.x, dz = e.pos.z - p.z, d = Math.hypot(dx, dz);
      if (d > 10 + e.radius) continue;
      const dmg = Math.round((e.cfg.boss ? 160 : 95) * player.atkMul * (1 - d / 22));
      const killed = e.takeHit(dmg, new THREE.Vector3(dx, 0, dz).normalize(), 20);
      this.dmg.spawn(new THREE.Vector3(e.pos.x, e.pos.y + 1.5 * e.cfg.scale, e.pos.z), String(dmg), 'crit');
      this.addCombo(dmg);
      if (e.cfg.boss && !killed) this.checkBossPhase(e);
    }
    for (const pr of this.projectiles) if (pr.pos.distanceTo(p) < 12) pr.life = 0;
    if (this.enemies.filter((e) => !e.dead && Math.hypot(e.pos.x - p.x, e.pos.z - p.z) < 10 + e.radius).length + this.enemies.filter((e) => e.dead && e.removeT < 0.05).length >= 5) this.unlock('nova5');
    this.banner('EMBER NOVA', '', 1);
  }

  burnTick(e) {
    const dmg = Math.round(6 * this.player.atkMul);
    e.hp -= dmg; e.flash = 0.05;
    this.dmg.spawn(new THREE.Vector3(e.pos.x, e.pos.y + 1.6 * e.cfg.scale, e.pos.z), String(dmg), 'burn');
    this.score += dmg;
    if (e.hp <= 0) e.die(); else if (e.cfg.boss) this.checkBossPhase(e);
  }

  spawnFlameWave(player) {
    const f = player.forward();
    const mesh = new THREE.Mesh(new THREE.ConeGeometry(1.2, 2.2, 8, 1, true), new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    mesh.rotation.x = Math.PI / 2; mesh.rotation.z = -player.yaw;
    const wrap = new THREE.Group(); wrap.add(mesh);
    wrap.position.set(player.pos.x + f.x * 1.5, player.pos.y + 0.9, player.pos.z + f.z * 1.5);
    wrap.rotation.y = player.yaw; mesh.rotation.set(Math.PI / 2, 0, 0);
    this.scene.add(wrap);
    this.waves.push({ mesh: wrap, dir: f.clone(), t: 0, hit: new Set(), dmg: Math.round(28 * player.atkMul * player.flameWave) });
  }

  updateFlameWaves(dt) {
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i]; w.t += dt;
      w.mesh.position.addScaledVector(w.dir, dt * 16);
      w.mesh.position.y = this.world.height(w.mesh.position.x, w.mesh.position.z) + 0.9;
      w.mesh.scale.setScalar(1 + w.t * 1.5);
      w.mesh.children[0].material.opacity = 0.8 * (1 - w.t / 0.7);
      this.fx.emit(w.mesh.position.x, w.mesh.position.y, w.mesh.position.z, { count: 3, color: 0xff8030, speed: 2, up: 2, size: 0.7, life: 0.4, gravity: -2, jitter: 1.5 });
      for (const e of this.enemies) {
        if (e.dead || e.state === 'spawn' || w.hit.has(e)) continue;
        if (Math.hypot(e.pos.x - w.mesh.position.x, e.pos.z - w.mesh.position.z) < e.radius + 1.6 + w.t * 1.5) {
          w.hit.add(e);
          const killed = e.takeHit(w.dmg, w.dir, 8);
          if (this.player.ignite && !killed) e.burn = 2 + this.player.ignite;
          this.dmg.spawn(new THREE.Vector3(e.pos.x, e.pos.y + 1.4 * e.cfg.scale, e.pos.z), String(w.dmg), 'crit');
          this.addCombo(w.dmg);
          if (e.cfg.boss && !killed) this.checkBossPhase(e);
        }
      }
      if (w.t > 0.7) { this.scene.remove(w.mesh); w.mesh.children[0].geometry.dispose(); w.mesh.children[0].material.dispose(); this.waves.splice(i, 1); }
    }
  }

  offerBoons() {
    const choices = rollBoons(this.player.boons);
    const box = $('boon-cards'); box.innerHTML = '';
    choices.forEach((b) => {
      const el = document.createElement('button');
      el.className = 'boon';
      el.innerHTML = `<i>${b.icon}</i><b>${b.name}</b><span>${b.desc}</span>`;
      el.addEventListener('click', (e) => {
        e.preventDefault();
        b.apply(this.player); this.player.boons.push(b.id);
        this.audio.play('heal');
        this.state = 'playing'; this.show(null); this.input.reset(); this.clock.getDelta();
        this.save('boon');
      });
      box.appendChild(el);
    });
    this.state = 'boon'; this.show('boons');
  }

  // first-run contextual hints
  updateTutorial(dt) {
    const T = this.tut; if (T.step >= 99) return;
    // situational prompts (grabbed, dive, fishing…) take the hint line; the tutorial waits
    if (this._hint2Active) return;
    T.t += dt;
    const hint = (txt, btn = null) => {
      const h = $('hint'); if (h.dataset.txt !== txt) { h.dataset.txt = txt; h.innerHTML = txt; } h.classList.toggle('show', !!txt);
      // ring the button being taught
      document.querySelectorAll('.act.teach').forEach((b) => { if (b.id !== btn) b.classList.remove('teach'); });
      if (btn && txt) $(btn).classList.add('teach');
    };
    const p = this.player;
    const touch = matchMedia('(pointer: coarse)').matches;
    if (T.step === 0) { hint(touch ? 'Drag on the <b>left</b> side to move · drag on the <b>right</b> to look' : '<b>WASD</b> to move · drag mouse to look'); if (T.t > 2 && Math.hypot(p.vel.x, p.vel.z) > 3) { T.step = 1; T.t = 0; } }
    else if (T.step === 1) { hint('Follow the <b>◆ marker</b> to the first beacon'); if (T.t > 4) { T.step = 2; T.t = 0; hint(''); } }
    else if (T.step === 2) { if (this.nearestEnemy(p.pos, 12)) { T.step = 3; T.t = 0; } }
    else if (T.step === 3) { hint(touch ? 'Tap <b>⚔</b> (or anywhere on the right) to strike · 3 hits make a combo' : '<b>J</b> or click to strike · 3 hits make a combo', 'btn-attack'); if (T.t > 5) { T.step = 4; T.t = 0; } }
    else if (T.step === 4) { hint(touch ? 'Tap <b>»</b> to dash through attacks when the ground glows' : '<b>Shift</b> to dash through attacks when the ground glows', 'btn-dash'); if (T.t > 5) { T.step = 5; T.t = 0; hint(''); } }
    else if (T.step === 5) { if (p.ember >= p.maxEmber) { hint(touch ? 'Ember full! Tap <b>✹</b> to unleash an Ember Nova' : 'Ember full! Press <b>E</b> for Ember Nova', 'btn-nova'); T.step = 6; T.t = 0; } }
    else if (T.step === 6) { if (T.t > 5 || p.ember < p.maxEmber) { hint(''); T.step = 99; store.set('tutorialDone', true); } }
  }

  addCombo(dmg) {
    this.combo++; this.comboT = 2.5; this.maxCombo = Math.max(this.maxCombo, this.combo);
    const mult = 1 + Math.floor(this.combo / 10) * 0.5;
    this.score += Math.round(dmg * 2 * mult);
  }

  hurtPlayer(dmg, from, kb = 8, src = null) {
    const p = this.player;
    // timed parry: a swing started within 0.22 s of a melee blow, facing the attacker, deflects it
    if (src && !src.cfg.boss && p.attack && p.attack.t < 0.22 && !p.dead && this.state === 'playing') {
      const f = p.forward(), dx = src.pos.x - p.pos.x, dz = src.pos.z - p.pos.z, d = Math.hypot(dx, dz) || 1;
      if ((dx * f.x + dz * f.z) / d > 0.3) {
        src.parried = true; src.state = 'stagger'; src.t = 0; src.stagger = 1.4; src.hideTele();
        src.vel.x += (dx / d) * 9; src.vel.z += (dz / d) * 9;
        const sp = new THREE.Vector3(p.pos.x + f.x, p.pos.y + 1.3, p.pos.z + f.z);
        this.fx.emit(sp.x, sp.y, sp.z, { count: 36, color: 0xffffff, speed: 9, size: 0.35, life: 0.35, gravity: 4 });
        this.dmg.spawn(sp, 'PARRY!', 'switch'); this.audio.play('crit'); this.hitstop = 0.12; this.shake(0.3); this.vibrate(20);
        p.ember = Math.min(p.maxEmber, p.ember + 15);
        this.ach.parries = (this.ach.parries || 0) + 1;
        this.ach.ripostes = (this.ach.ripostes || 0) + 1;
        if (this.ach.ripostes >= 10) this.unlock('riposte');
        return;
      }
    }
    if (p.dead || this.state !== 'playing') return;
    if (p.invuln > 0) {
      // dashing through an attack at the last moment = Perfect Evade
      if (p.dashT > 0 && this.slowmo <= 0 && this.world.time - (this.lastEvade || -9) > 2) this.perfectEvade();
      return;
    }
    dmg = Math.max(1, Math.round(dmg * (1 - p.armor) * (this.hasMod('glass') ? 1.5 : 1)));
    p.hp -= dmg; p.invuln = 0.8; p.hurtT = 0.8; p.lastHurt = 0;
    const dir = new THREE.Vector3(p.pos.x - from.x, 0, p.pos.z - from.z).normalize();
    p.vel.x += dir.x * kb; p.vel.z += dir.z * kb; p.vel.y = Math.max(p.vel.y, kb * 0.35);
    p.attack = null;
    this.dmg.spawn(new THREE.Vector3(p.pos.x, p.pos.y + 2, p.pos.z), '-' + dmg, 'hurt');
    this.fx.emit(p.pos.x, p.pos.y + 1.2, p.pos.z, { count: 18, color: 0xff3040, speed: 6, size: 0.35, life: 0.5, gravity: 8 });
    this.shake(0.7); this.audio.play('hurt'); this.vibrate(30);
    this.combo = 0;
    const v = $('vignette'); v.classList.remove('hit'); void v.offsetWidth; if (!this.settings.calm) v.classList.add('hit');
    if (p.hp <= 0 && p.revive > 0) {
      p.revive--; p.hp = Math.round(p.maxHp * 0.5); p.invuln = 2.5;
      this.banner('PHOENIX ASH', 'The flame rekindles', 2);
      this.nova(p);
      return;
    }
    if (p.hp <= 0) {
      p.hp = 0; p.dead = true; p.root.visible = false;
      this.fx.emit(p.pos.x, p.pos.y + 1, p.pos.z, { count: 120, color: 0xffa040, speed: 9, up: 4, size: 0.6, life: 1.5, gravity: 5 });
      this.gameOverT = 2.0;
    }
  }

  // a Brine Lurker has the hero: rooted, slowly hurt, mash attack to escape
  grabPlayer(enemy) {
    const p = this.player;
    this.afflict(enemy.type, 'grab');
    p.grabT = 2.4; p.grabBy = enemy; p.grabTick = 0;
    this.hurtPlayer(enemy.cfg?.dmg ? Math.round(enemy.cfg.dmg * 0.5) : 8, enemy.pos, 0);
    this.dmg.spawn(new THREE.Vector3(p.pos.x, p.pos.y + 2.6, p.pos.z), 'GRABBED', 'parry');
    this.hint2(matchMedia('(pointer: coarse)').matches ? 'Grabbed! Mash ⚔ to break free' : 'Grabbed! Mash J to break free');
    this.vibrate(60);
  }
  releaseGrab(escaped) {
    const p = this.player, e = p.grabBy;
    p.grabT = 0; p.grabBy = null; p.rootT = 0; this.hint2('');
    if (escaped) {
      this.audio.play('shatter'); this.shake(0.2);
      this.fx.emit(p.pos.x, 0.1, p.pos.z, { count: 30, color: 0xd8f4ff, speed: 6, up: 4, size: 0.4, life: 0.6, gravity: 6 });
      if (e && !e.dead && e.hp > 0) { e.stagger = Math.max(e.stagger || 0, 1.2); e.cd = Math.max(e.cd || 0, 2.5); }
      p.invuln = Math.max(p.invuln, 0.6);
    }
  }

  applyStatus(kind, t, src = null) {
    const p = this.player;
    if (src) this.afflict(src, kind);
    if (kind === 'slow') p.slowT = Math.max(p.slowT || 0, t);
    if (kind === 'root') p.rootT = Math.max(p.rootT || 0, t);
    this.dmg.spawn(new THREE.Vector3(p.pos.x, p.pos.y + 2.6, p.pos.z), kind === 'slow' ? 'SLOWED' : 'ROOTED', 'parry');
  }

  spawnSpikes(x, y, z, color) {
    const mat = new THREE.MeshStandardMaterial({ color: 0x3a5a2a, emissive: color, emissiveIntensity: 0.6, flatShading: true });
    const g = new THREE.Group();
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2, r = i === 0 ? 0 : 0.6 + Math.random() * 1.3;
      const sp = new THREE.Mesh(new THREE.ConeGeometry(0.22, 1.6 + Math.random(), 5), mat);
      sp.position.set(Math.cos(a) * r, 0.7, Math.sin(a) * r); sp.rotation.set((Math.random() - 0.5) * 0.5, 0, (Math.random() - 0.5) * 0.5);
      g.add(sp);
    }
    g.position.set(x, y, z); this.scene.add(g);
    this.fx.emit(x, y + 0.5, z, { count: 30, color: 0x6a4a2a, speed: 5, up: 4, size: 0.5, life: 0.6, gravity: 10 });
    this.props.push({ g, t: 0, life: 1.1, kind: 'spikes' });
  }

  spawnFirePatch(x, z) {
    const y = this.world.height(x, z);
    const m = new THREE.Mesh(this.firePatchGeo, new THREE.MeshBasicMaterial({ color: 0xff5010, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.position.set(x, y + 0.07, z); this.scene.add(m);
    this.props.push({ g: m, t: 0, life: 3, kind: 'fire', tick: 0 });
  }

  updateProps(dt) {
    const p = this.player;
    for (let i = this.props.length - 1; i >= 0; i--) {
      const o = this.props[i]; o.t += dt;
      const k = o.t / o.life;
      if (o.kind === 'spikes') { o.g.scale.y = k < 0.15 ? k / 0.15 : k > 0.8 ? Math.max(0.01, (1 - k) / 0.2) : 1; }
      else if (o.kind === 'fire') {
        o.g.material.opacity = 0.7 * (1 - k);
        if (Math.random() < dt * 10) this.fx.emit(o.g.position.x, o.g.position.y, o.g.position.z, { count: 1, color: 0xff7020, speed: 0.5, up: 2, size: 0.5, life: 0.5, gravity: -1, jitter: 1 });
        o.tick -= dt;
        if (o.tick <= 0 && Math.hypot(p.pos.x - o.g.position.x, p.pos.z - o.g.position.z) < 1.1 && p.pos.y - o.g.position.y < 0.6) { o.tick = 0.5; this.hurtPlayer(6, o.g.position, 0); }
      }
      if (k >= 1) { this.scene.remove(o.g); o.g.traverse((c) => { if (c.material && o.kind !== 'fire') c.material.dispose(); }); if (o.kind === 'fire') o.g.material.dispose(); this.props.splice(i, 1); }
    }
  }

  // obsidian shards that tumble, bounce and fade when a Hollow breaks
  shatter(e) {
    if (!this.debrisGeo) {
      this.debrisGeo = new THREE.TetrahedronGeometry(0.22, 0);
      this.debrisMat = new THREE.MeshStandardMaterial({ color: 0x1a1224, roughness: 0.3, metalness: 0.7, flatShading: true });
      this.debris = [];
    }
    const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(e.cfg.color).multiplyScalar(1.6) });
    const n = e.cfg.boss ? 26 : 9, s = e.cfg.scale;
    for (let i = 0; i < n; i++) {
      if (this.debris.length > 140) { const old = this.debris.shift(); this.scene.remove(old.m); }
      const m = new THREE.Mesh(this.debrisGeo, i % 3 === 0 ? glow : this.debrisMat);
      m.position.set(e.pos.x + (Math.random() - 0.5) * s, e.pos.y + (0.5 + Math.random()) * s, e.pos.z + (Math.random() - 0.5) * s);
      m.scale.setScalar(s * (0.6 + Math.random() * 0.9)); m.castShadow = true;
      this.scene.add(m);
      const a = Math.random() * Math.PI * 2, sp = 2 + Math.random() * 5 * s;
      this.debris.push({ m, v: new THREE.Vector3(Math.cos(a) * sp, 3 + Math.random() * 5, Math.sin(a) * sp), w: new THREE.Vector3(Math.random() * 10, Math.random() * 10, Math.random() * 10), t: 0, life: 1.4 + Math.random() * 0.6, s0: m.scale.x, glow: m.material === glow ? glow : null });
    }
  }
  updateDebris(dt) {
    if (!this.debris) return;
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i]; d.t += dt;
      d.v.y -= 20 * dt; d.m.position.addScaledVector(d.v, dt);
      const gy = this.world.height(d.m.position.x, d.m.position.z) + 0.1;
      if (d.m.position.y < gy) { d.m.position.y = gy; d.v.y = Math.abs(d.v.y) * 0.35; d.v.x *= 0.6; d.v.z *= 0.6; d.w.multiplyScalar(0.6); }
      d.m.rotation.x += d.w.x * dt; d.m.rotation.y += d.w.y * dt; d.m.rotation.z += d.w.z * dt;
      const k = d.t / d.life;
      if (k > 0.65) d.m.scale.setScalar(d.s0 * Math.max(0.01, (1 - k) / 0.35));
      if (k >= 1) { this.scene.remove(d.m); if (d.glow && !this.debris.some((o) => o !== d && o.glow === d.glow)) d.glow.dispose(); this.debris.splice(i, 1); }
    }
  }

  plungeImpact(player, fall) {
    const p = player.pos, r = 4.5;
    const dmgBase = Math.min(140, 40 + Math.max(0, fall) * 4);
    this.audio.play('slam'); this.shake(0.9); this.hitstop = 0.08; this.vibrate(30);
    this.shockwaves.spawn(p.x, p.y, p.z, { color: player.weapon.color, maxR: r + 1, life: 0.45 });
    this.fx.ring(p.x, p.y + 0.3, p.z, { count: 50, color: player.weapon.color, speed: 12, size: 0.7, life: 0.5 });
    this.fx.emit(p.x, p.y + 0.5, p.z, { count: 30, color: 0xc8b090, speed: 6, up: 5, size: 0.5, life: 0.7, gravity: 10 });
    let hits = 0;
    for (const e of this.enemies) {
      if (e.dead || e.state === 'spawn') continue;
      const dx = e.pos.x - p.x, dz = e.pos.z - p.z, d = Math.hypot(dx, dz);
      if (d > r + e.radius) continue;
      const dmg = Math.round(dmgBase * player.atkMul * (1 - d / (r * 2.5)));
      const killed = e.takeHit(dmg, new THREE.Vector3(dx, 0, dz).normalize(), 12);
      this.dmg.spawn(new THREE.Vector3(e.pos.x, e.pos.y + 1.5 * e.cfg.scale, e.pos.z), String(dmg), 'crit');
      this.addCombo(dmg); hits++;
      if (e.cfg.boss && !killed) this.checkBossPhase(e);
    }
    if (hits) this.dmg.spawn(new THREE.Vector3(p.x, p.y + 2.6, p.z), 'PLUNGE', 'switch');
    player.invuln = Math.max(player.invuln, 0.3);
  }

  perfectEvade() {
    const p = this.player;
    this.lastEvade = this.world.time; this.slowmo = 1.4;
    p.ember = Math.min(p.maxEmber, p.ember + 20); p.invuln = Math.max(p.invuln, 0.5);
    this.dmg.spawn(new THREE.Vector3(p.pos.x, p.pos.y + 2.2, p.pos.z), 'PERFECT EVADE', 'switch');
    this.fx.emit(p.pos.x, p.pos.y + 1, p.pos.z, { count: 50, color: 0x80e0ff, speed: 6, up: 2, size: 0.5, life: 0.6, gravity: 0 });
    this.audio.play('crit'); this.vibrate(25);
    if (!this.settings.calm) this.canvas.classList.add('slowmo');
    this.ach.evades = (this.ach.evades || 0) + 1;
  }

  vibrate(ms) {
    if (store.get('haptics', true) === false) return;
    // native app: Taptic Engine via Capacitor; web: Vibration API where it exists (not iOS Safari)
    if (window.Capacitor?.isNativePlatform?.()) { Haptics.impact({ style: ms >= 30 ? ImpactStyle.Heavy : ms >= 15 ? ImpactStyle.Medium : ImpactStyle.Light }).catch(() => {}); return; }
    try { navigator.vibrate?.(ms); } catch { /* unsupported */ }
  }
  shake(a) { if (this.settings.calm) return; this.shakeAmt = Math.min(2, this.shakeAmt + a); }

  spawnEnemy(type, x, z, opts = {}) {
    // each floor mixes in its own special Hollow in place of some Husks/Wisps
    const sp = this.world.theme.special;
    if (sp && !opts.noSpecial && (type === 'husk' || type === 'wisp') && Math.random() < 0.4) type = sp;
    // shield-bearers join from Floor 2
    if (this.floor >= 2 && type === 'husk' && !opts.noSpecial && Math.random() < 0.2) type = 'guard';
    // the dark belongs to the Wisps
    if ((this.world.night || 0) > 0.5 && type === 'husk' && !opts.noSpecial && Math.random() < 0.4) type = 'wisp';
    // keep spawns on land
    for (let i = 0; i < 8 && this.world.height(x, z) < 0.8; i++) { x *= 0.85; z *= 0.85; }
    const e = new Enemy(this, type, x, z, { tier: this.tier, ...opts });
    if (this.hasMod('iron')) { e.hp = e.maxHp = Math.round(e.maxHp * 1.5); }
    // elites: rare on floors 2-5, common from floor 6 on
    const eliteChance = this.floor >= 6 ? 0.25 + Math.min(0.2, (this.floor - 6) * 0.03) : this.floor >= 2 ? 0.06 : 0;
    if (!e.cfg.boss && !opts.noElite && Math.random() < eliteChance) e.applyAffix(['shielded', 'hasted', 'vampiric'][Math.floor(Math.random() * 3)]);
    this.enemies.push(e);
    return e;
  }

  spawnProjectile(x, y, z, target, speed, dmg, color, delay = 0) {
    const mesh = new THREE.Mesh(this.projGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(2.2) }));
    mesh.position.set(x, y, z);
    this.scene.add(mesh);
    const dir = new THREE.Vector3(target.x - x, (target.y + 1) - y, target.z - z).normalize();
    this.projectiles.push({ mesh, pos: mesh.position, vel: dir.multiplyScalar(speed), dmg: Math.round(dmg), life: 4, delay, color });
  }

  explosion(x, y, z, r, dmg, color, source) {
    this.audio.play('slam'); this.shake(0.6);
    this.shockwaves.spawn(x, y, z, { color, maxR: r, life: 0.35 });
    this.fx.emit(x, y + 0.8, z, { count: 60, color, speed: 11, up: 3, size: 0.6, life: 0.6, gravity: 6 });
    const p = this.player;
    if (Math.hypot(p.pos.x - x, p.pos.z - z) < r + p.radius) this.hurtPlayer(dmg, new THREE.Vector3(x, y, z), 12);
    // the blast hurts other Hollow too
    for (const e of this.enemies) {
      if (e === source || e.dead || e.state === 'spawn') continue;
      const d = Math.hypot(e.pos.x - x, e.pos.z - z);
      if (d < r + e.radius) {
        const killed = e.takeHit(dmg * 2, new THREE.Vector3(e.pos.x - x, 0, e.pos.z - z).normalize(), 10);
        this.dmg.spawn(new THREE.Vector3(e.pos.x, e.pos.y + 1.4 * e.cfg.scale, e.pos.z), String(dmg * 2), 'burn');
        if (e.cfg.boss && !killed) this.checkBossPhase(e);
      }
    }
  }

  spawnMeteor(x, z, delay, dmg) {
    const y = this.world.height(x, z);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.1, 1, 32), new THREE.MeshBasicMaterial({ color: 0xff4020, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.set(x, y + 0.12, z); ring.scale.setScalar(2.4);
    const rock = new THREE.Mesh(this.projGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff6020).multiplyScalar(2) }));
    rock.scale.setScalar(2.2); rock.visible = false;
    this.scene.add(ring, rock);
    this.meteors.push({ x, y, z, t: 0, delay, dmg: Math.round(dmg), ring, rock });
  }

  // arena vents (floor 6+ boss fights): telegraph, then a pillar of fire that hurts anything standing on it
  updateVents(dt) {
    const live = this.boss && !this.boss.dead && this.boss.state !== 'spawn' && this.floor >= 6 && !this.cine;
    this.vents = this.vents || [];
    if (live) {
      this.ventT = (this.ventT ?? 4) - dt;
      if (this.ventT <= 0) {
        this.ventT = 5.5 + Math.random() * 2;
        for (let i = 0; i < 3; i++) {
          const a = Math.random() * Math.PI * 2, r = 4 + Math.random() * 11, x = Math.cos(a) * r, z = Math.sin(a) * r, y = this.world.height(x, z);
          const ring = new THREE.Mesh(new THREE.RingGeometry(0.1, 1, 28), new THREE.MeshBasicMaterial({ color: 0xff6a20, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
          ring.rotation.x = -Math.PI / 2; ring.position.set(x, y + 0.13, z); ring.scale.setScalar(2.2); this.scene.add(ring);
          this.vents.push({ x, y, z, ring, t: 0, fuse: 1.4 + i * 0.25 });
        }
      }
    }
    for (let i = this.vents.length - 1; i >= 0; i--) {
      const v = this.vents[i]; v.t += dt;
      v.ring.material.opacity = 0.3 + 0.5 * (Math.sin(v.t * 18) * 0.5 + 0.5);
      if (Math.random() < dt * 25) this.fx.emit(v.x, v.y + 0.2, v.z, { count: 1, color: 0xff8030, speed: 1, up: 2, size: 0.4, life: 0.4, gravity: -1, jitter: 1.6 });
      if (v.t >= v.fuse) {
        this.explosion(v.x, v.y, v.z, 2.2, Math.round(this.player.maxHp * 0.12), 0xff5a20, null);
        this.fx.emit(v.x, v.y + 1, v.z, { count: 50, color: 0xffa040, speed: 3, up: 14, size: 0.8, life: 0.8, gravity: 4, jitter: 1 });
        this.scene.remove(v.ring); v.ring.geometry.dispose(); v.ring.material.dispose(); this.vents.splice(i, 1);
      }
    }
  }

  updateMeteors(dt) {
    for (let i = this.meteors.length - 1; i >= 0; i--) {
      const m = this.meteors[i]; m.t += dt;
      const k = m.t / m.delay;
      m.ring.material.opacity = 0.3 + 0.5 * k * (Math.sin(m.t * 20) * 0.3 + 0.7);
      m.ring.scale.setScalar(2.4 * (0.4 + 0.6 * Math.min(1, k)));
      if (k > 0.6) {
        m.rock.visible = true;
        const fall = (k - 0.6) / 0.4;
        m.rock.position.set(m.x - 8 * (1 - fall), m.y + 30 * (1 - fall), m.z - 4 * (1 - fall));
        this.fx.emit(m.rock.position.x, m.rock.position.y, m.rock.position.z, { count: 2, color: 0xff7030, speed: 1, up: 0, size: 1, life: 0.4, gravity: 0 });
      }
      if (k >= 1) {
        this.explosion(m.x, m.y, m.z, 2.4, m.dmg, 0xff5020, null);
        this.scene.remove(m.ring, m.rock); m.ring.geometry.dispose(); m.ring.material.dispose(); m.rock.material.dispose();
        this.meteors.splice(i, 1);
      }
    }
  }

  spawnRingHazard(x, y, z, count, dmg, color) {
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this.hazardGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(1.8), transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      mesh.position.set(x, y, z); mesh.scale.set(0.01, 1, 0.01); mesh.visible = false;
      this.scene.add(mesh);
      this.hazards.push({ mesh, r: 1, delay: i * 0.7, speed: 10, maxR: 24, dmg: Math.round(dmg), hit: false });
    }
  }

  dropWeapon(e) {
    const w = rollWeapon(this.floor, { minRarity: e.cfg.boss ? 1 : 0, luck: e.cfg.boss ? 1 : 0 });
    const r = rarityOf(w);
    const g = new THREE.Group();
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.2, 0.04), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: w.color, emissiveIntensity: 2.5 }));
    blade.position.y = 0.8; g.add(blade);
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.07, 0.1), new THREE.MeshStandardMaterial({ color: 0xe0b050, metalness: 0.8, roughness: 0.3 }));
    guard.position.y = 0.2; g.add(guard);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.6, 9, 10, 1, true), new THREE.MeshBasicMaterial({ color: r.color, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    beam.position.y = 4.5; g.add(beam);
    const y = this.world.height(e.pos.x, e.pos.z);
    g.position.set(e.pos.x, y + 0.1, e.pos.z);
    this.scene.add(g);
    this.loot.push({ w, g, blade, t: 0 });
  }

  updateLoot(dt) {
    const p = this.player;
    for (let i = this.loot.length - 1; i >= 0; i--) {
      const L = this.loot[i]; L.t += dt;
      L.g.rotation.y += dt * 1.5; L.blade.position.y = 0.8 + Math.sin(L.t * 3) * 0.15;
      if (L.t > 0.6 && Math.hypot(p.pos.x - L.g.position.x, p.pos.z - L.g.position.z) < 1.6 && !p.dead) {
        const r = rarityOf(L.w);
        if (p.inventory.length >= 12) { p.gold += this.scrapValue(L.w); this.banner('Bag full', `${L.w.name} scrapped for ${this.scrapValue(L.w)} gold`, 1.6); }
        else { p.inventory.push(L.w); this.lootToast(L.w); }
        this.audio.play(L.w.rarity === 'common' ? 'pickup' : 'heal');
        this.fx.emit(L.g.position.x, L.g.position.y + 1, L.g.position.z, { count: 40, color: r.color, speed: 5, up: 3, size: 0.4, life: 0.6, gravity: 3 });
        this.scene.remove(L.g); L.g.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
        this.loot.splice(i, 1);
        this.save('loot');
      }
    }
  }

  scrapValue(w) { return Math.round((20 + w.atk * 2) * ({ common: 1, rare: 2, epic: 4, legendary: 8 }[w.rarity] || 1)); }

  // ---------- merchant
  openShop() {
    this.state = 'shop'; this.show('shop'); this.renderShop();
  }
  renderQuest() {
    const q = this.quest, el = $('quest-panel');
    if (!q && this.questsDone >= 3) { el.innerHTML = '<p class="empty-note">"That\u2019s all the work I have on this floor. Safe travels."</p>'; return; }
    const offer = q || makeQuest(this, this.questsDone);
    const done = q && q.have >= q.need;
    el.innerHTML = `<div class="quest"><div><small>${q ? (done ? 'Complete' : 'Active request') : 'Request'} · ${this.questsDone + 1}/3</small><b>${offer.title}</b><span>${offer.desc}</span>
      <em>Reward: ${offer.reward.gold} gold · ${offer.reward.exp} EXP</em></div>
      ${!q ? '<button id="q-accept">Accept</button>' : done ? '<button id="q-claim" class="primary">Claim reward</button>' : `<span class="q-prog">${q.have}/${q.need}</span>`}</div>`;
    $('q-accept')?.addEventListener('click', () => { this.quest = offer; if (offer.kind === 'fetch') this.placeSatchel(); this.audio.play('ui'); this.renderQuest(); this.save('quest'); });
    $('q-claim')?.addEventListener('click', () => {
      const r = this.quest.reward; this.player.gold += r.gold; this.quest = null; this.questsDone++;
      this.audio.play('victory'); this.renderShop(); this.gainExp(r.exp); this.save('quest');
    });
  }

  placeSatchel() {
    const q = this.quest; if (!q || q.kind !== 'fetch' || q.have) return;
    const g = new THREE.Group();
    const bag = new THREE.Mesh(new THREE.DodecahedronGeometry(0.45, 0), new THREE.MeshStandardMaterial({ color: 0x8a5a2a, flatShading: true }));
    bag.scale.set(1, 0.8, 0.7); g.add(bag);
    const glow = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.5, 7, 8, 1, true), new THREE.MeshBasicMaterial({ color: 0x60ff9a, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    glow.position.y = 3.5; g.add(glow);
    g.position.set(q.x, this.world.height(q.x, q.z) + 0.4, q.z);
    this.scene.add(g); this.satchel = g;
  }

  questKill(e) {
    const q = this.quest;
    if (q && q.kind === 'hunt' && q.have < q.need && e.type === q.type) { q.have++; if (q.have >= q.need) this.banner('Request complete', 'Return to the merchant for your reward', 2); }
  }

  updateTablets() {
    const p = this.player.pos, themeIdx = (this.floor - 1) % LORE.length;
    let near = null;
    for (const t of this.world.tablets) {
      t.glyph.material.emissiveIntensity = 1.5 + Math.sin(this.world.time * 2 + t.idx) * 0.8;
      if (Math.hypot(p.x - t.x, p.z - t.z) < 2.6) near = t;
    }
    const el = $('lore-card');
    if (near) {
      const key = `${themeIdx}:${near.idx}`;
      this.ach.lore = this.ach.lore || {};
      if (!this.ach.lore[key]) { this.ach.lore[key] = 1; this.audio.play('pickup'); this.save('lore'); }
      if (el.dataset.key !== key) { el.dataset.key = key; el.innerHTML = `<small>Ancient tablet · ${Object.keys(this.ach.lore).length} / ${LORE.length * 2} read</small><p>${LORE[themeIdx][near.idx]}</p>`; }
      el.classList.add('show');
    } else { el.classList.remove('show'); el.dataset.key = ''; }
  }

  updateChests(dt) {
    const p = this.player;
    for (const c of this.world.chests) {
      if (c.opened) { c.lidPivot.rotation.x = damp(c.lidPivot.rotation.x, -1.9, 6, dt); continue; }
      const d = Math.hypot(p.pos.x - c.x, p.pos.z - c.z);
      if (!c.woke && d < 22) {
        // an elite pack guards every chest
        c.woke = true; c.guards = [];
        for (let i = 0; i < 3; i++) {
          const a = (i / 3) * Math.PI * 2;
          const e = this.spawnEnemy(['husk', 'brute', 'wisp'][i], c.x + Math.cos(a) * 4, c.z + Math.sin(a) * 4, { noElite: true });
          e.applyAffix(['shielded', 'hasted', 'vampiric'][Math.floor(Math.random() * 3)]); c.guards.push(e);
        }
        this.banner('Guarded chest', 'Defeat the elite guards to open it', 2);
      }
      const guarded = c.guards && c.guards.some((e) => !e.dead);
      if (!guarded && c.woke && d < 2.2 && !p.dead) {
        c.hold += dt;
        $('chest-hold').hidden = false; $('chest-hold').style.setProperty('--k', String(Math.min(1, c.hold / 1.2)));
        if (c.hold >= 1.2) this.openChest(c);
      } else if (d < 2.6) { c.hold = 0; $('chest-hold').hidden = true; }
    }
    if (!this.world.chests.some((c) => !c.opened && c.woke && Math.hypot(p.pos.x - c.x, p.pos.z - c.z) < 2.2)) $('chest-hold').hidden = true;
  }

  openChest(c, fromMimic = false) {
    if (!fromMimic && !c.mimicChecked) {
      c.mimicChecked = true;
      if (Math.random() < 0.17) {
        // it bites back
        $('chest-hold').hidden = true; c.group.visible = false;
        const m = this.spawnEnemy('brute', c.x, c.z, { noElite: true, noSpecial: true });
        m.name = 'Gilded Mimic'; m.hp = m.maxHp = Math.round(m.maxHp * 2.2); m.exp *= 3; m.mimicOf = c; m.cfg.speed *= 1.3;
        m.m.glowMat.emissive.setHex(0xffc040); m.m.bodyMat.color.setHex(0x8a5a20);
        this.banner('Mimic!', 'The chest was alive', 1.8); this.audio.play('roar'); this.shake(0.6);
        this.unlock('mimic');
        return;
      }
    }
    c.opened = true; c.group.visible = true; $('chest-hold').hidden = true;
    const p = this.player, gold = Math.round(200 * (1 + (this.floor - 1) * 0.6));
    p.gold += gold;
    const w = rollWeapon(this.floor, { minRarity: 1, luck: 0.8 });
    if (p.inventory.length < 12) { p.inventory.push(w); this.lootToast(w); } else p.gold += this.scrapValue(w);
    this.audio.play('victory'); this.shake(0.3);
    this.fx.emit(c.x, this.world.height(c.x, c.z) + 1, c.z, { count: 80, color: 0xffd060, speed: 6, up: 6, size: 0.5, life: 1, gravity: 6 });
    if (fromMimic) p.gold += gold;
    this.banner(fromMimic ? 'Mimic slain' : 'Chest opened', `${fromMimic ? gold * 2 : gold} gold`, 1.8);
    this.save('chest');
  }

  updateQuest() {
    const q = this.quest, p = this.player.pos;
    if (q && q.kind === 'fetch' && !q.have && this.satchel) {
      this.satchel.rotation.y += 0.02;
      if (Math.hypot(p.x - q.x, p.z - q.z) < 1.8) {
        q.have = 1; this.scene.remove(this.satchel); this.satchel = null;
        this.audio.play('pickup'); this.banner('Satchel found', 'Return it to the merchant', 2); this.save('quest');
      }
    }
    $('quest-line').textContent = questLine(q);
  }

  // Forge: three blades of one rarity become one of the next rarity (weakest three are used)
  renderForge() {
    const p = this.player, el = $('forge-panel'); el.innerHTML = '';
    const rows = [];
    for (let ri = 0; ri < RARITIES.length - 1; ri++) {
      const same = p.inventory.filter((w) => w.rarity === RARITIES[ri].id);
      if (same.length < 3) continue;
      const cost = 100 * (ri + 1) * this.floor, ok = p.gold >= cost;
      rows.push({ ri, same, cost, ok });
    }
    if (!rows.length) { el.innerHTML = '<p class="empty-note">Forge: bring 3 spare blades of the same rarity to fuse them into a stronger one.</p>'; return; }
    for (const r of rows) {
      const from = RARITIES[r.ri], to = RARITIES[r.ri + 1];
      const row = document.createElement('div'); row.className = 'ware forge';
      row.innerHTML = `<i>⚒</i><div><b>Forge: 3 <span style="color:${from.css}">${from.name}</span> → 1 <span style="color:${to.css}">${to.name}</span></b><span>Uses your 3 weakest ${from.name.toLowerCase()} blades.</span></div><button ${r.ok ? '' : 'disabled'}>${r.cost}g</button>`;
      row.querySelector('button').onclick = () => {
        if (p.gold < r.cost) return;
        const used = [...r.same].sort((a, b) => a.atk - b.atk).slice(0, 3);
        p.inventory = p.inventory.filter((w) => !used.includes(w));
        p.gold -= r.cost;
        const w = rollWeapon(this.floor, { rarity: r.ri + 1 });
        p.inventory.push(w); this.lootToast(w);
        this.audio.play('slam'); this.audio.play('heal'); this.shake(0.3);
        this.renderShop(); this.save('forge');
      };
      el.appendChild(row);
    }
  }

  renderShop() {
    this.renderQuest();
    this.renderForge();
    const p = this.player;
    $('shop-gold').textContent = `${p.gold.toLocaleString()} gold`;
    const box = $('shop-items'); box.innerHTML = '';
    // tide shell trade (shells gathered in the Tidewrack lagoons)
    if ((p.shells || 0) > 0 || this.world.theme.lagoons) {
      const have = p.shells || 0, ok = have >= 4 && p.inventory.length < 12;
      const el = document.createElement('div');
      el.className = 'ware' + (ok ? '' : ' off');
      el.innerHTML = `<i>🐚</i><div><b>Shell trade (${have} held)</b><span>Four tide shells for a Rare-or-better blade.</span></div><button id="shell-trade" ${ok ? '' : 'disabled'}>4 🐚</button>`;
      el.querySelector('button').onclick = () => {
        if ((p.shells || 0) < 4 || p.inventory.length >= 12) return;
        p.shells -= 4; this.tally('traded', 4); const w = rollWeapon(Math.max(this.floor, 6), { minRarity: 1 });
        p.inventory.push(w); this.lootToast(w); this.audio.play('victory'); this.renderShop(); this.save('shop');
      };
      box.appendChild(el);
    }
    for (const it of SHOP) {
      const price = it.price(this), ok = p.gold >= price && it.can(this);
      const owned = it.id === 'potion' ? ` (${p.potions}/5)` : (it.id === 'whet' || it.id === 'charm') ? ` · bought ${p.upgrades[it.id] || 0}` : '';
      const el = document.createElement('div');
      el.className = 'ware' + (ok ? '' : ' off');
      el.innerHTML = `<i>${it.icon}</i><div><b>${it.name}${owned}</b><span>${it.desc}</span></div><button ${ok ? '' : 'disabled'}>${price}g</button>`;
      el.querySelector('button').onclick = () => {
        if (p.gold < price || !it.can(this)) return;
        p.gold -= price; it.buy(this); this.audio.play('pickup'); this.renderShop(); this.save('shop');
      };
      box.appendChild(el);
    }
  }
  closeShop() { this.state = 'playing'; this.show(null); this.input.reset(); this.clock.getDelta(); }

  // ---------- fishing: cast, wait for the bite, strike in time
  updateFishing(dt) {
    const d = this.world.dock; if (!d) return;
    const p = this.player, near = Math.hypot(p.pos.x - d.x, p.pos.z - d.z) < 3.2 && !p.dead;
    const F = this.fish;
    $('btn-fish').hidden = !(near && !F);
    if (near && !F && this.input.consume('fish')) {
      this.fish = { t: 0, bite: 2 + Math.random() * 4, window: 0.75 };
      d.bob.visible = true; this.audio.play('jump');
      this.hint2('Wait for the bobber to dip… then strike (⚔ / J)!');
      return;
    }
    if (!F) return;
    F.t += dt;
    d.bob.position.y = 0.05 + Math.sin(F.t * 3) * 0.04 - (F.t > F.bite && F.t < F.bite + F.window ? 0.25 : 0);
    if (!near || Math.hypot(p.vel.x, p.vel.z) > 2) { this.endFish(); return; }
    const biting = F.t > F.bite && F.t < F.bite + F.window;
    if (biting && !F.alerted) { F.alerted = true; this.dmg.spawn(new THREE.Vector3(d.bob.position.x, 1.2, d.bob.position.z), '!', 'crit'); this.audio.play('ui'); this.vibrate(20); }
    if (this.input.consume('attack')) {
      p.attack = null;
      if (biting) this.catchFish(); else { this.hint2(F.t < F.bite ? 'Too early. It got spooked.' : ''); this.endFish(); }
      return;
    }
    if (F.t > F.bite + F.window) { this.hint2('It got away…'); this.endFish(); }
  }
  endFish() { this.fish = null; if (this.world.dock) this.world.dock.bob.visible = false; setTimeout(() => this.hint2(''), 1500); }
  hint2(txt) { this._hint2Active = !!txt; const h = $('hint'); h.innerHTML = txt; h.classList.toggle('show', !!txt); h.dataset.txt = txt; }
  catchFish() {
    const p = this.player, r = Math.random();
    let msg;
    if (r < 0.12) { p.ember = p.maxEmber; msg = 'Ember Koi! Nova meter filled'; this.unlock('koi'); }
    else if (r < 0.32 && p.potions < 5) { p.potions++; msg = 'Fished up a Healing Draught'; }
    else if (r < 0.62 && p.fish < 5) { p.fish++; msg = `Caught a Silverfin · cook it at the bonfire (${p.fish}/5)`; }
    else { const g = Math.round((30 + Math.random() * 90) * (1 + (this.floor - 1) * 0.3)); p.gold += g; msg = `Caught a fish · ${g} gold`; }
    this.audio.play('pickup');
    this.fx.emit(this.world.dock.bob.position.x, 0.4, this.world.dock.bob.position.z, { count: 30, color: 0xc0e8ff, speed: 4, up: 4, size: 0.35, life: 0.6, gravity: 9 });
    this.banner('Catch!', msg, 1.8); this.endFish(); this.save('fish');
  }

  cook() {
    const p = this.player;
    p.fish--; p.mealT = 120;
    this.audio.play('heal');
    this.fx.emit(this.world.bonfire.x, this.world.height(this.world.bonfire.x, this.world.bonfire.z) + 1.2, this.world.bonfire.z, { count: 30, color: 0xffd090, speed: 1.5, up: 3, size: 0.4, life: 1, gravity: -1 });
    this.banner('Grilled Silverfin', '+20% attack and HP regen for 2 minutes', 2.2);
    this.save('cook');
  }

  campTalk(lines) {
    const el = $('camp'); let i = 0;
    const next = () => {
      if (i >= lines.length) { el.classList.remove('show'); return; }
      const [who, txt] = lines[i++];
      el.innerHTML = `<b class="${who === 'Seren' ? 'ally' : ''}">${who === 'You' ? esc(this.player.name) : who}</b><span>${txt}</span>`;
      el.classList.add('show');
      this.campT = setTimeout(next, 3200);
    };
    clearTimeout(this.campT); next();
  }

  rest() {
    const p = this.player;
    p.sitT = 3.2; p.vel.set(0, 0, 0);
    const bf = this.world.bonfire; p.yaw = Math.atan2(bf.x - p.pos.x, bf.z - p.pos.z);
    if (this.ally.active && !this.ally.body.dead) {
      // Seren takes the other side of the fire
      const a = this.ally.body, ang = Math.atan2(p.pos.z - bf.z, p.pos.x - bf.x) + Math.PI * 0.7;
      a.pos.set(bf.x + Math.cos(ang) * 2, this.world.height(bf.x + Math.cos(ang) * 2, bf.z + Math.sin(ang) * 2), bf.z + Math.sin(ang) * 2);
      a.vel.set(0, 0, 0); a.yaw = Math.atan2(bf.x - a.pos.x, bf.z - a.pos.z); a.sitT = 3.2;
    }
    p.hp = p.maxHp; p.slowT = 0; p.rootT = 0;
    if (this.ally.active && !this.ally.body.dead) this.ally.body.hp = this.ally.body.maxHp;
    this.world.nightTarget = (this.world.nightTarget || 0) > 0.5 ? 0 : 1;
    this.audio.play('heal');
    this.fx.emit(p.pos.x, p.pos.y + 1, p.pos.z, { count: 50, color: 0xffb060, speed: 2, up: 3, size: 0.4, life: 1, gravity: -1, jitter: 1 });
    this.banner(this.world.nightTarget ? 'Night falls' : 'Dawn breaks', 'Rested: HP fully restored', 2.2);
    // New Year's Day: the first rest of the year rewards every player once (local date, not per slot)
    const now = new Date(), nyKey = 'firstLight' + now.getFullYear();
    if (now.getMonth() === 0 && now.getDate() === 1 && !store.get(nyKey, false) && !this.daily && !this.rush) {
      store.set(nyKey, true);
      const bonus = 200 + this.floor * 50; p.gold += bonus;
      setTimeout(() => this.banner('First Light', `A new year dawns over the archipelago · +${bonus} gold`, 3), 2400);
      this.fx.emit(p.pos.x, p.pos.y + 2, p.pos.z, { count: 80, color: 0xffe0a0, speed: 4, up: 5, size: 0.5, life: 1.6, gravity: -0.5, jitter: 1.2 });
      if (this.ally.active && !this.ally.body.dead) this.ally.say('newyear', true);
    }
    const idx = (this.floor - 1) % CAMP.length, talk = this.floor > CAMP.length ? CAMP2[idx] : CAMP[idx];
    this.ach.camps = this.ach.camps || {};
    if (talk && this.ally.active && !this.ally.body.dead && !this.ach.camps[this.floor]) { this.ach.camps[this.floor] = 1; this.campTalk(talk); }
    this.save('rest');
  }

  drinkPotion() {
    const p = this.player;
    if (p.potions <= 0 || p.dead || p.hp >= p.maxHp) return;
    p.potions--; const heal = Math.round(p.maxHp * 0.5);
    p.hp = Math.min(p.maxHp, p.hp + heal);
    this.audio.play('heal');
    this.dmg.spawn(new THREE.Vector3(p.pos.x, p.pos.y + 2, p.pos.z), '+' + heal, 'heal');
    this.fx.emit(p.pos.x, p.pos.y + 1, p.pos.z, { count: 40, color: 0x60ff9a, speed: 3, up: 4, size: 0.4, life: 0.8, gravity: -1, jitter: 0.8 });
  }

  lootToast(w) {
    const r = rarityOf(w), el = $('loot-toast');
    el.innerHTML = `<small style="color:${r.css}">${r.name} ${CLASS_NAMES[w.cls || 'sword'].toLowerCase()}</small><b style="color:${r.css}">${esc(w.name)}</b><span>ATK +${w.atk}%${w.crit ? ` · Crit +${w.crit}%` : ''}${w.cdr ? ` · Skill CD −${w.cdr}%` : ''}</span><em>Equip it from the menu</em>`;
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  }

  dropLoot(e) {
    if (Math.random() < dropChance(e.type) * (this.iron ? 1.5 : 1)) this.dropWeapon(e);
    const n = Math.ceil(e.cfg.ember / 2);
    for (let i = 0; i < n; i++) this.spawnPickup('shard', e.pos);
    if (!e.cfg.boss && Math.random() < (this.player.hp < 50 ? 0.35 : 0.15)) this.spawnPickup('heal', e.pos);
  }
  spawnPickup(kind, at) {
    const mesh = new THREE.Mesh(kind === 'shard' ? this.shardGeo : this.healGeo, kind === 'shard' ? this.shardMat : this.healMat);
    const a = Math.random() * Math.PI * 2, s = 2 + Math.random() * 3;
    mesh.position.set(at.x, at.y + 1.2, at.z);
    this.scene.add(mesh);
    this.pickups.push({ kind, mesh, vel: new THREE.Vector3(Math.cos(a) * s, 5 + Math.random() * 3, Math.sin(a) * s), t: 0 });
  }

  onEnemyKilled(e) {
    this.kills++; this.score += e.cfg.score * (1 + this.tier * 0.5);
    this.audio.play('shatter'); this.shake(e.cfg.boss ? 2 : 0.3);
    this.dropLoot(e);
    this.gainExp(e.exp);
    this.unlock('first');
    this.ach.slain = this.ach.slain || {}; this.ach.slain[e.type] = (this.ach.slain[e.type] || 0) + 1;
    this.questKill(e);
    if (e.mimicOf) this.openChest(e.mimicOf, true);
    if (e.cfg.boss) this.unlock('boss');
    const gold = Math.round((e.cfg.boss ? 300 : e.cfg.score / 12) * (1 + (this.floor - 1) * 0.4) * (this.iron ? 1.5 : 1) * (this.hasMod('iron') ? 2 : 1));
    this.player.gold += gold;
    const other = e.cfg.boss && [this.boss, this.twin].find((b) => b && b !== e && !b.dead);
    if (other) {
      // the surviving twin enrages and takes over the boss bar
      this.boss = other; this.twin = null;
      other.phase = Math.max(other.phase, 2); other.cfg.speed *= 1.25; other.hp = Math.min(other.maxHp, other.hp + other.maxHp * 0.15);
      this.hitstop = 0.25; this.audio.play('roar'); this.shake(1);
      this.banner(`${e.name} falls`, `${other.name} is enraged!`, 2.4);
      this.ally.say('phase', true);
      return;
    }
    if (e.cfg.boss) {
      if (this.floor >= 6) this.unlock('twins');
      this.hitstop = 0.4;
      if (this.rush) this.rush.nextT = 3; else this.gateT = 2.5;
      this.banner(`${e.name} falls`, `Floor ${this.floor} cleared`, 3.2);
      this.audio.play('victory');
      for (const o of this.enemies) if (!o.dead && o !== e) o.die();
    }
  }

  // ---------- achievements
  unlock(id) {
    if (!this.ach || this.ach.got[id] || this.slot === null) return;
    const a = ACHIEVEMENTS.find((x) => x.id === id); if (!a) return;
    this.ach.got[id] = Date.now();
    const el = $('ach-toast');
    el.innerHTML = `<small>Achievement</small><b>${a.name}</b><span>${a.desc}</span>`;
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    this.audio.play('beacon');
  }
  checkAchievements() {
    const p = this.player;
    if (p.weapon.cls === 'dual') this.unlock('dual');
    if (this.maxCombo >= 25) this.unlock('combo25');
    if (this.floor >= 2) this.unlock('floor2');
    if (this.floor >= 5) this.unlock('floor5');
    if (this.relicsFound >= 6) this.unlock('relics');
    if (p.gold >= 5000) this.unlock('rich');
    if (p.level >= 20) this.unlock('lv20');
    if (Object.keys(p.mastery).some((id) => p.masteryRank(id) >= 5)) this.unlock('mastery');
    if (p.weapon.rarity === 'legendary' || p.inventory.some((w) => w.rarity === 'legendary')) this.unlock('legend');
    if (this.ach.parries >= 10) this.unlock('parry10');
    if (this.ach.switches >= 10) this.unlock('switch10');
    if ((this.ach.evades || 0) >= 10) this.unlock('evade10');
  }
  renderRecords() {
    const got = this.ach.got;
    $('tab-records').innerHTML = `<p class="empty-note">${Object.keys(got).length} / ${ACHIEVEMENTS.length} achievements · ${this.kills} Hollow slain · best combo ${this.maxCombo}</p>
      <h3 class="rec-h">Lore · ${Object.keys(this.ach.lore || {}).length} / ${LORE.length * 2} tablets</h3>
      <div class="beasts">${LORE.map((pair, ti) => pair.map((txt, j) => (this.ach.lore || {})[`${ti}:${j}`] ? `<div class="beast"><span>${txt}</span></div>` : '<div class="beast unknown"><b>???</b><span>An unread tablet.</span></div>').join('')).join('')}</div>
      <h3 class="rec-h">Bestiary</h3>
      <div class="beasts">${BESTIARY.map((b) => { const n = (this.ach.slain || {})[b.type] || 0; const af = (this.ach.afflict || {})[b.type] || {}, fx = [['slow', 'slowed'], ['root', 'rooted'], ['grab', 'grabbed']].filter(([k]) => af[k]).map(([k, w]) => `${w} you ${af[k]}×`).join(' · ');
        return n ? `<div class="beast"><b>${b.name}</b><small>${n} slain${fx ? ` · ${fx}` : ''}</small><span>${b.lore}</span><em>${b.tip}</em></div>` : '<div class="beast unknown"><b>???</b><span>Not yet encountered.</span></div>'; }).join('')}</div>
      <h3 class="rec-h">Achievements</h3>
      <div class="achlist">${ACHIEVEMENTS.map((a) => `<div class="ach ${got[a.id] ? 'got' : ''}"><i>${got[a.id] ? '★' : '☆'}</i><div><b>${a.name}</b><span>${a.desc}</span></div></div>`).join('')}</div>`;
  }

  // ---------- floor gate (appears after the floor boss falls)
  openGate(announce) {
    this.cleared = true; this.bossTriggered = true;
    if (announce && !this.daily && !this.rush) {
      // best clear time for this floor
      const fb = store.get('floorBest', {}), k = String(this.floor), t = Math.round(this.floorTime);
      if (!fb[k] || t < fb[k]) { fb[k] = t; store.set('floorBest', fb); if (t > 0) this.banner('New floor record', `Floor ${this.floor} in ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`, 2.2); }
    }
    this.world.altarCrystal.visible = false;
    const g = new THREE.Group();
    const stone = new THREE.MeshStandardMaterial({ color: 0xd8cce0, flatShading: true, roughness: 0.6 });
    for (const sx of [-1, 1]) { const pil = new THREE.Mesh(new THREE.BoxGeometry(0.9, 6, 0.9), stone); pil.position.set(sx * 2.4, 3, 0); pil.castShadow = true; g.add(pil); }
    const top = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.9, 1.1), stone); top.position.y = 6.3; top.castShadow = true; g.add(top);
    const uniforms = { uTime: { value: 0 }, uColor: { value: new THREE.Color(0x80d0ff) } };
    const portal = new THREE.Mesh(new THREE.PlaneGeometry(3.9, 5.8), new THREE.ShaderMaterial({
      uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform float uTime; uniform vec3 uColor; varying vec2 vUv;
        void main(){ vec2 p = (vUv - 0.5) * vec2(1.0, 1.5); float r = length(p); float a = atan(p.y, p.x);
          float swirl = sin(a * 5.0 + r * 18.0 - uTime * 4.0) * 0.5 + 0.5;
          float edge = smoothstep(0.75, 0.2, r);
          vec3 c = mix(uColor, vec3(1.0), smoothstep(0.25, 0.0, r)) * (0.6 + swirl * 0.8);
          gl_FragColor = vec4(c * 1.6, edge * (0.55 + swirl * 0.45)); }`,
    }));
    portal.position.y = 3; g.add(portal);
    const y = this.world.altarY - 0.2;
    g.position.set(0, y, 0);
    this.scene.add(g);
    this.gate = { g, uniforms, t: 0 };
    if (announce) {
      this.banner(`Floor ${this.floor + 1} gate opened`, 'Step through the gate at the altar to ascend', 3);
      this.ally.say('gate', true);
      this.audio.play('beacon');
      this.save('cleared');
    }
  }

  updateGate(dt) {
    const G = this.gate; G.t += dt; G.uniforms.uTime.value = G.t;
    // face the player so the swirl always reads
    G.g.rotation.y = Math.atan2(this.player.pos.x, this.player.pos.z);
    if (Math.random() < dt * 30) this.fx.emit((Math.random() - 0.5) * 3.5, G.g.position.y + Math.random() * 6, (Math.random() - 0.5) * 3.5, { count: 1, color: 0x80d0ff, speed: 0.5, up: 1, size: 0.4, life: 0.8, gravity: -1 });
    const p = this.player.pos;
    if (G.t > 1 && Math.hypot(p.x, p.z) < 1.6 && !this.player.dead) {
      this.audio.play('victory'); this.shake(0.6);
      this.fx.emit(p.x, p.y + 1, p.z, { count: 150, color: 0x80d0ff, speed: 10, up: 6, size: 0.6, life: 1.2, gravity: 2 });
      this.endRun(true);
    }
  }

  checkBossPhase(b) {
    if (b.phase === 2 && b.hp < b.maxHp * 0.25) {
      b.phase = 3;
      this.banner('The sky burns', 'Watch for falling stars!', 2.2); this.audio.play('roar'); this.shake(1.4);
      b.beginAttack('meteor');
      return;
    }
    if (b.phase === 1 && b.hp < b.maxHp * 0.5) {
      b.phase = 2; b.cfg.speed *= 1.25;
      this.banner(`${b.name} is enraged`, '', 2); this.ally.say('phase', true); this.audio.play('roar'); this.shake(1.2);
      b.beginAttack('summon');
    }
  }

  // ---------- progression: trials at beacons, ambient spawns, boss
  updateProgression(dt) {
    const p = this.player;
    // start trial when stepping onto an unlit beacon platform
    if (!this.trial && !this.boss) {
      for (let i = 0; i < this.world.beacons.length; i++) {
        const b = this.world.beacons[i];
        if (!b.lit && Math.hypot(p.pos.x - b.x, p.pos.z - b.z) < 6) {
          this.trial = { i, wave: 0, waves: 3, next: 0.8, active: false };
          this.banner(b.name, 'Defend the flame!', 2.4);
          this.audio.play('trial');
          break;
        }
      }
    }
    if (this.trial) {
      const t = this.trial, b = this.world.beacons[t.i];
      const trialAlive = this.enemies.some((e) => e.trial && !e.dead);
      if (!t.active) {
        t.next -= dt;
        if (t.next <= 0) {
          t.active = true;
          const tier = this.tier, w = t.wave;
          const husks = 3 + w + tier, wisps = (w > 0 ? 1 : 0) + tier, brutes = (w === 2 ? 1 : 0) + (tier >= 1 && w >= 1 ? 1 : 0) + (tier === 2 ? 1 : 0);
          const shards = tier >= 1 ? tier + (w === 1 ? 1 : 0) : (w === 2 ? 1 : 0);
          const list = [...Array(husks).fill('husk'), ...Array(wisps).fill('wisp'), ...Array(brutes).fill('brute'), ...Array(shards).fill('shard')];
          list.forEach((type, k) => {
            const a = (k / list.length) * Math.PI * 2 + Math.random() * 0.5;
            const r = 9 + Math.random() * 4;
            this.spawnEnemy(type, b.x + Math.cos(a) * r, b.z + Math.sin(a) * r, { trial: true });
          });
          if (w > 0) this.banner(`Wave ${w + 1} / ${t.waves}`, '', 1.4);
        }
      } else if (!trialAlive) {
        t.wave++; t.active = false; t.next = 1.6;
        b.progress = t.wave / t.waves;
        if (t.wave >= t.waves) {
          this.world.lightBeacon(t.i);
          this.unlock('beacon');
          this.ally.say('beacon', true);
          this.audio.play('beacon'); this.shake(0.8);
          this.fx.emit(b.x, b.y + 7, b.z, { count: 200, color: 0xffa040, speed: 12, up: 8, size: 0.7, life: 1.6, gravity: 5 });
          this.shockwaves.spawn(b.x, b.y, b.z, { color: 0xffa040, maxR: 16, life: 0.9 });
          p.hp = Math.min(p.maxHp, p.hp + 50); p.ember = p.maxEmber;
          // permanent upgrade per beacon: ember blessing
          p.damageMul += 0.15; p.maxHp += 15; p.hp += 15;
          this.score += 2000;
          const lit = this.tier;
          if (lit < 3) this.banner('BEACON LIT', `${lit} / 3 — Blade +15%, Vitality +15`, 3);
          else this.banner('ALL BEACONS LIT', 'Return to the altar…', 3.5);
          this.trial = null;
          this.pendingBoonT = 2.6;
        }
      }
    }
    if (this.pendingBoonT > 0) { this.pendingBoonT -= dt; if (this.pendingBoonT <= 0) this.offerBoons(); }
    // hidden relics
    for (const r of this.world.relics) {
      if (r.taken || Math.hypot(p.pos.x - r.x, p.pos.z - r.z) > 1.8 || Math.abs(p.pos.y + 1 - r.group.position.y) > 3) continue;
      r.taken = true; r.group.visible = false; this.relicsFound++;
      p.damageMul += 0.05; p.maxHp += 10; p.hp += 10; this.score += 1000;
      this.audio.play('beacon');
      this.fx.emit(r.x, r.group.position.y, r.z, { count: 80, color: 0x40e0ff, speed: 8, up: 4, size: 0.5, life: 1, gravity: 3 });
      this.banner(`Relic ${this.relicsFound} / ${this.world.relics.length}`, 'Blade +5% · Vitality +10', 2.2);
      this.save('relic');
    }
    // sky relic above the highest peak (reach it by gliding up the peak's updraft)
    const sr = this.world.skyRelic;
    if (sr && !sr.taken) {
      sr.gem.rotation.y += dt * 1.2; sr.ring.rotation.x = this.world.time; sr.ring.rotation.y = this.world.time * 0.7;
      if (Math.hypot(p.pos.x - sr.x, p.pos.z - sr.z) < 2.4 && Math.abs(p.pos.y + 1 - sr.y) < 2.8) {
        sr.taken = true; sr.group.visible = false;
        p.damageMul += 0.1; p.maxHp += 20; p.hp += 20; this.score += 3000; p.gold += 300;
        this.audio.play('victory'); this.shake(0.4);
        this.fx.emit(sr.x, sr.y, sr.z, { count: 160, color: 0xffd080, speed: 10, up: 4, size: 0.6, life: 1.4, gravity: 3 });
        this.banner('Sky Relic', 'Blade +10% · Vitality +20 · 300 gold', 2.6);
        this.unlock('sky'); this.tally('sky'); this.save('relic');
      }
    }
    // held by a lurker: drowning damage, and it lets go on its own after a while
    if (p.grabT > 0) {
      p.grabTick += dt; p.grabHeld = (p.grabHeld || 0) + dt;
      if (p.grabTick > 0.6) { p.grabTick = 0; this.hurtPlayer(4, p.grabBy?.pos || p.pos, 0); }
      if (Math.random() < dt * 10) this.fx.emit(p.pos.x, 0.05, p.pos.z, { count: 2, color: 0xc0f0ff, speed: 2, up: 2, size: 0.3, life: 0.4, gravity: 6 });
      if (p.grabHeld > 4 || !p.grabBy || p.grabBy.dead || !p.swimming) { p.grabHeld = 0; this.releaseGrab(false); }
    } else p.grabHeld = 0;
    // festive nights on Emberfall Isle: fireworks in the upper-middle band of the view (below the objective banner)
    if (this.world.festive && (this.world.night || 0) > 0.5 && !document.body.classList.contains('calm') && this.state === 'playing') {
      this._fwT = (this._fwT ?? 1) - dt;
      if (this._fwT <= 0) {
        this._fwT = 1.4 + Math.random() * 2;
        const cam = this.camera.position, v = (this._fwV ||= new THREE.Vector3());
        v.set((Math.random() - 0.5) * 1.3, 0.05 + Math.random() * 0.3, 0.5).unproject(this.camera).sub(cam).normalize().multiplyScalar(34 + Math.random() * 10).add(cam);
        v.y = Math.max(v.y, p.pos.y + 1);
        const cols = [0xff5a3a, 0xffc040, 0x60e0a0, 0x7ab0ff, 0xff80d0];
        this.fx.emit(v.x, v.y, v.z, { count: 90, color: cols[Math.floor(Math.random() * cols.length)], speed: 14, up: 1, size: 1.6, life: 1.8, gravity: 2.5, drag: 1.6, jitter: 0.4 });
        this.audio.play('land');
        this.tally('fireworks');
        // Seren's reaction to the season's first fireworks (Jan 1 still counts as the December season)
        const now = new Date(), sk = 'fwSeason' + (now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear());
        if (!store.get(sk, false) && this.ally.active && !this.ally.body.dead) { store.set(sk, true); this.ally.say('fireworks', true); }
      }
    }
    // underwater look while diving: tint + caustics overlay, bubbles trailing up from the hero
    const dd = p.isAlly ? 0 : (p.diveDepth || 0), uw = clamp((dd - 0.25) / 0.5, 0, 1);
    if (uw !== this._uw) { this._uw = uw; $('underwater').style.opacity = uw.toFixed(2); this.audio.setMuffle?.(uw); }
    if (uw > 0.3 && Math.random() < dt * 14) this.fx.emit(p.pos.x, p.pos.y + 0.8 - dd * 1.6, p.pos.z, { count: 1, color: 0xd8f8ff, speed: 0.4, up: 3, size: 0.22, life: 0.9, gravity: -2 });
    // tide shells bob on the lagoons; swim through one to pick it up (trade them to the merchant)
    for (const o of this.world.shells || []) {
      if (o.taken) continue;
      o.mesh.position.y = 0.15 + Math.sin(this.world.time * 2 + o.ph) * 0.08; o.mesh.rotation.y += dt * 0.8;
      if (Math.hypot(p.pos.x - o.x, p.pos.z - o.z) < 1.6 && p.pos.y < 1) {
        o.taken = true; o.mesh.visible = false; p.shells = (p.shells || 0) + 1;
        this.audio.play('pickup');
        this.fx.emit(o.x, 0.3, o.z, { count: 24, color: 0xffb0c8, speed: 4, up: 3, size: 0.35, life: 0.7, gravity: 5 });
        this.banner('Tide Shell', `${p.shells} held · the merchant trades 4 for a rare blade`, 1.6);
        if (p.shells >= 12) this.unlock('shells');
        this.tally('shells');
        this.save('shell');
      }
    }
    // sunken relic on the deepest lagoon bed (swim over it and dive)
    const sk = this.world.sunkenRelic;
    if (sk && !sk.taken) {
      sk.gem.rotation.y += dt; sk.lid.rotation.x = -0.6 - Math.sin(this.world.time * 1.4) * 0.15;
      if (Math.random() < dt * 4) this.fx.emit(sk.x, sk.y + 1, sk.z, { count: 1, color: 0xc0f0ff, speed: 0.3, up: 2.5, size: 0.25, life: 1.2, gravity: -1 });
      const near = Math.hypot(p.pos.x - sk.x, p.pos.z - sk.z);
      const showHint = near < 6 && p.swimming && !(p.diveT > 0);
      if (showHint !== !!this._diveHint) { this._diveHint = showHint; this.hint2(showHint ? 'Jump to dive for the Sunken Relic' : ''); }
      if (near < 2.6 && p.diveT > 0.3 && p.diveT < 1.3) {
        sk.taken = true; sk.group.visible = false; this._diveHint = false; this.hint2('');
        p.damageMul += 0.05; p.maxHp += 30; p.hp += 30; this.score += 2500; p.gold += 250;
        this.audio.play('victory'); this.shake(0.3);
        this.fx.emit(sk.x, 0.2, sk.z, { count: 140, color: 0x80e8ff, speed: 8, up: 6, size: 0.5, life: 1.3, gravity: 4 });
        this.banner('Sunken Relic', 'Blade +5% · Vitality +30 · 250 gold', 2.6);
        this.unlock('pearl'); this.tally('sunken'); this.ally.say('pearl', true); this.save('relic');
      }
    }
    // boss trigger
    if (this.tier === 3 && !this.bossTriggered && Math.hypot(p.pos.x, p.pos.z) < 22) {
      this.bossTriggered = true;
      this.world.altarCrystal.material.emissiveIntensity = 5;
      this.boss = this.spawnEnemy('warden', 0, -2, { tier: 0 });
      this.twin = null;
      if (this.floor >= 6) {
        // second cycle: two guardians share the arena, each a bit frailer
        this.twin = this.spawnEnemy('warden', 7, -6, { tier: 0 });
        this.twin.name = bossName(this.floor, 1);
        for (const b of [this.boss, this.twin]) b.hp = b.maxHp = Math.round(b.maxHp * 0.65);
        this.twin.cd = 2.5; // stagger their first attacks
      }
      this.ally.say('boss', true);
      this.bossIntro(this.boss);
      this.banner(this.twin ? `${this.boss.name} & ${this.twin.name}` : `${this.boss.name} rises`, this.twin ? `Twin guardians · fell one and the other rages` : `Floor ${this.floor} Boss · jump over its shockwaves!`, 3);
      document.querySelector('#bossbar .name').textContent = `${this.boss.name} · Lv ${this.boss.level}`;
      this.shake(1);
    }
    // ambient roaming spawns (keep the world alive)
    if (!this.trial && !(this.boss && !this.boss.dead)) {
      this.spawnTimer -= dt;
      const cap = 3 + this.tier * 2;
      if (this.spawnTimer <= 0) {
        this.spawnTimer = (9 + Math.random() * 6 - this.tier * 1.5) * (this.hasMod('swarm') ? 0.5 : 1);
        const roaming = this.enemies.filter((e) => !e.dead && !e.trial).length;
        if (roaming < cap) {
          const a = Math.random() * Math.PI * 2, r = 20 + Math.random() * 8;
          let cx = p.pos.x + Math.cos(a) * r, cz = p.pos.z + Math.sin(a) * r;
          const dc = Math.hypot(cx, cz); if (dc < 22) { cx *= 22 / Math.max(dc, 0.1); cz *= 22 / Math.max(dc, 0.1); }
          const n = 1 + Math.floor(Math.random() * (2 + this.tier));
          for (let k = 0; k < n; k++) {
            const roll = Math.random();
            const type = roll < 0.15 + this.tier * 0.08 && this.tier > 0 ? 'brute' : roll < 0.4 ? 'wisp' : roll < 0.55 && this.tier > 0 ? 'shard' : 'husk';
            this.spawnEnemy(type, cx + (Math.random() - 0.5) * 6, cz + (Math.random() - 0.5) * 6);
          }
        }
      }
    }
  }

  objective() {
    if (this.boss && !this.boss.dead) return { pos: this.boss.pos, label: 'Boss', text: this.twin && !this.twin.dead ? 'Defeat both guardians' : `Defeat ${this.boss.name}` };
    if (this.cleared) return { pos: new THREE.Vector3(0, this.world.altarY + 3, 0), label: 'Gate', text: `Step through the gate to Floor ${this.floor + 1}` };
    if (this.tier === 3) return { pos: new THREE.Vector3(0, this.world.altarY, 0), label: 'Altar', text: 'Return to the Altar' };
    if (this.trial) { const b = this.world.beacons[this.trial.i]; return { pos: new THREE.Vector3(b.x, b.y + 6, b.z), label: '', text: `Defend the flame — wave ${Math.min(this.trial.wave + 1, 3)}/3` }; }
    let best = null, bd = Infinity;
    for (const b of this.world.beacons) {
      if (b.lit) continue;
      const d = Math.hypot(b.x - this.player.pos.x, b.z - this.player.pos.z);
      if (d < bd) { bd = d; best = b; }
    }
    return { pos: new THREE.Vector3(best.x, best.y + 6, best.z), label: best.name.replace('Beacon of ', ''), text: `Relight the ${best.name}` };
  }

  // ---------- per-frame updates
  updateCamera(dt, photo = false) {
    const p = this.player, inp = this.input;
    const lookActive = Math.abs(inp.look.dx) + Math.abs(inp.look.dy) > 0;
    const sens = this.settings.sens;
    this.camYaw -= inp.look.dx * 0.0065 * sens;
    this.camPitch = clamp(this.camPitch + inp.look.dy * 0.004 * sens * (this.settings.invert ? -1 : 1), 0.08, 1.1);
    this.lookIdle = lookActive ? 0 : this.lookIdle + dt;
    const speed = Math.hypot(p.vel.x, p.vel.z);
    const L = this.lockTarget;
    if (L && !L.dead) {
      // keep the locked foe framed beyond the hero
      const want = Math.atan2(p.pos.x - L.pos.x, p.pos.z - L.pos.z);
      if (this.lookIdle > 0.4) this.camYaw = angleDamp(this.camYaw, want, 4, dt);
    } else if (this.lookIdle > 1.2 && speed > 2 && !p.attack) this.camYaw = angleDamp(this.camYaw, p.yaw + Math.PI, 0.9, dt);
    const bossNear = this.boss && !this.boss.dead && this.boss.pos.distanceTo(p.pos) < 30;
    const targetDist = (bossNear ? 13 : 9.5) + (this.portrait ? 2.5 : 0);
    if (!photo) this.camDist = damp(this.camDist, targetDist, 2, dt);
    const tgt = new THREE.Vector3(p.pos.x, p.pos.y + 1.6, p.pos.z);
    this.camTarget.x = damp(this.camTarget.x, tgt.x, 12, dt);
    this.camTarget.z = damp(this.camTarget.z, tgt.z, 12, dt);
    this.camTarget.y = damp(this.camTarget.y, tgt.y, 7, dt);
    const cp = Math.cos(this.camPitch), sp = Math.sin(this.camPitch);
    const cam = this.camera.position;
    cam.set(this.camTarget.x + Math.sin(this.camYaw) * cp * this.camDist, this.camTarget.y + sp * this.camDist, this.camTarget.z + Math.cos(this.camYaw) * cp * this.camDist);
    const gh = Math.max(this.world.height(cam.x, cam.z), 0) + 0.8;
    if (cam.y < gh) cam.y = gh;
    this.shakeAmt = Math.max(0, this.shakeAmt - dt * 3);
    const s = this.shakeAmt * this.shakeAmt * 0.5;
    cam.x += (Math.random() - 0.5) * s; cam.y += (Math.random() - 0.5) * s; cam.z += (Math.random() - 0.5) * s;
    if (this.cine) {
      const c = this.cine; c.t += dt;
      const k = Math.min(1, c.t / 0.6), out = c.t > c.dur - 0.5 ? (c.t - (c.dur - 0.5)) / 0.5 : 0;
      const bp = c.boss.pos, dir = new THREE.Vector3(p.pos.x - bp.x, 0, p.pos.z - bp.z).normalize();
      const shot = new THREE.Vector3(bp.x + dir.x * 13 + dir.z * 4, bp.y + 5 + c.t * 0.6, bp.z + dir.z * 13 - dir.x * 4);
      const look = new THREE.Vector3(bp.x, bp.y + 3.5, bp.z);
      const w = (1 - Math.pow(1 - k, 3)) * (1 - out * out);
      cam.lerp(shot, w);
      this.camera.lookAt(this.camTarget.clone().lerp(look, w));
      if (c.t >= c.dur) { this.cine = null; document.body.classList.remove('cine'); }
    } else this.camera.lookAt(this.camTarget);
    occluderUniforms.uCamPos.value = cam;
    occluderUniforms.uHeroPos.value = this.camTarget;
  }

  updateProjectiles(dt) {
    const p = this.player;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      if (pr.delay > 0) { pr.delay -= dt; continue; }
      pr.life -= dt;
      pr.pos.addScaledVector(pr.vel, dt);
      pr.mesh.rotation.x += dt * 5; pr.mesh.rotation.y += dt * 7;
      if (this.frame % 2 === 0) this.fx.emit(pr.pos.x, pr.pos.y, pr.pos.z, { count: 1, color: pr.color, speed: 0.5, up: 0, size: 0.5, life: 0.35, gravity: 0 });
      const d = Math.hypot(pr.pos.x - p.pos.x, pr.pos.y - (p.pos.y + 1), pr.pos.z - p.pos.z);
      if (d < 0.9 && !p.dead) {
        const evaded = p.invuln > 0 && p.dashT > 0;
        this.hurtPlayer(pr.dmg, pr.pos, 5);
        if (!evaded) pr.life = 0;
      }
      if (this.ally.alive && pr.life > 0) {
        const a = this.ally.body;
        if (Math.hypot(pr.pos.x - a.pos.x, pr.pos.y - (a.pos.y + 1), pr.pos.z - a.pos.z) < 0.9) { this.ally.hurt(pr.dmg, pr.pos, 5); pr.life = 0; }
      }
      if (pr.pos.y < this.world.height(pr.pos.x, pr.pos.z)) pr.life = 0;
      if (pr.life <= 0) {
        this.fx.emit(pr.pos.x, pr.pos.y, pr.pos.z, { count: 10, color: pr.color, speed: 4, size: 0.35, life: 0.35 });
        this.scene.remove(pr.mesh); pr.mesh.material.dispose();
        this.projectiles.splice(i, 1);
      }
    }
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const h = this.hazards[i];
      if (h.delay > 0) { h.delay -= dt; continue; }
      h.mesh.visible = true;
      h.r += h.speed * dt;
      h.mesh.scale.set(h.r, 1, h.r);
      h.mesh.material.opacity = 0.85 * (1 - h.r / h.maxR);
      const d = Math.hypot(p.pos.x - h.mesh.position.x, p.pos.z - h.mesh.position.z);
      const air = p.pos.y - this.world.height(p.pos.x, p.pos.z);
      if (!h.hit && Math.abs(d - h.r) < 0.6 && air < 0.7) { h.hit = true; this.hurtPlayer(h.dmg, h.mesh.position, 10); }
      if (h.r >= h.maxR) { this.scene.remove(h.mesh); h.mesh.material.dispose(); this.hazards.splice(i, 1); }
    }
  }

  updatePickups(dt) {
    const p = this.player;
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const k = this.pickups[i], m = k.mesh;
      k.t += dt;
      const toP = new THREE.Vector3(p.pos.x - m.position.x, p.pos.y + 1 - m.position.y, p.pos.z - m.position.z);
      const d = toP.length();
      if (k.t > 0.5 && d < 7 && !p.dead) {
        k.vel.lerp(toP.normalize().multiplyScalar(18), 1 - Math.exp(-8 * dt));
      } else {
        k.vel.y -= 18 * dt; k.vel.x *= Math.exp(-2 * dt); k.vel.z *= Math.exp(-2 * dt);
      }
      m.position.addScaledVector(k.vel, dt);
      const gh = this.world.height(m.position.x, m.position.z) + 0.3;
      if (m.position.y < gh) { m.position.y = gh; k.vel.y = Math.abs(k.vel.y) * 0.4; }
      m.rotation.y += dt * 4; m.rotation.x += dt * 2;
      if (d < 1.1 && k.t > 0.3 && !p.dead) {
        if (k.kind === 'shard') { p.ember = Math.min(p.maxEmber, p.ember + 3 * p.emberMul); this.score += 10; this.audio.play('pickup'); }
        else { p.hp = Math.min(p.maxHp, p.hp + 18); this.audio.play('heal'); this.dmg.spawn(new THREE.Vector3(p.pos.x, p.pos.y + 2, p.pos.z), '+18', 'heal'); }
        this.fx.emit(m.position.x, m.position.y, m.position.z, { count: 6, color: k.kind === 'shard' ? 0xffb050 : 0x60ff9a, speed: 3, size: 0.3, life: 0.3 });
        this.scene.remove(m); this.pickups.splice(i, 1);
      } else if (k.t > 25) { this.scene.remove(m); this.pickups.splice(i, 1); }
    }
  }

  get safeZone() { return !(this.boss && !this.boss.dead) && !this.trial; }

  separateEnemies() {
    const es = this.enemies;
    if (this.safeZone) {
      // the altar plaza is a haven: Hollow can't step inside
      for (const e of es) {
        if (e.dead) continue;
        const d = Math.hypot(e.pos.x, e.pos.z), R = 15 + e.radius;
        if (d < R && d > 0.01) { e.pos.x *= R / d; e.pos.z *= R / d; }
      }
    }
    for (let i = 0; i < es.length; i++) {
      const a = es[i]; if (a.dead) continue;
      for (let j = i + 1; j < es.length; j++) {
        const b = es[j]; if (b.dead) continue;
        const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, min = a.radius + b.radius;
        const d2 = dx * dx + dz * dz;
        if (d2 < min * min && d2 > 1e-6) {
          const d = Math.sqrt(d2), push = (min - d) / d * 0.5;
          const wa = a.cfg.boss ? 0.1 : 1, wb = b.cfg.boss ? 0.1 : 1;
          a.pos.x -= dx * push * wa; a.pos.z -= dz * push * wa; b.pos.x += dx * push * wb; b.pos.z += dz * push * wb;
        }
      }
      // keep enemies from overlapping the player
      const p = this.player;
      const dx = p.pos.x - a.pos.x, dz = p.pos.z - a.pos.z, min = a.radius + p.radius, d2 = dx * dx + dz * dz;
      if (d2 < min * min && d2 > 1e-6 && a.state !== 'spawn') { const d = Math.sqrt(d2), push = (min - d) / d; p.pos.x += dx * push * 0.6; p.pos.z += dz * push * 0.6; a.pos.x -= dx * push * 0.4; a.pos.z -= dz * push * 0.4; }
    }
  }

  // ---------- HUD
  setupMinimap() {
    const size = 160;
    this.mini = $('minimap'); this.mini.width = this.mini.height = size;
    this.miniCtx = this.mini.getContext('2d');
    const bg = document.createElement('canvas'); bg.width = bg.height = 256;
    const ctx = bg.getContext('2d'), img = ctx.createImageData(256, 256);
    const T = this.world.theme.ground, toSRGB = (hex) => new THREE.Color().setRGB(((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255, THREE.LinearSRGBColorSpace);
    const water = toSRGB(this.world.theme.water), sand = toSRGB(T.sand), grass = toSRGB(T.grassA).lerp(toSRGB(T.grassB), 0.5), rock = toSRGB(T.rock);
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
      const wx = (x / 256 - 0.5) * ISLAND_R * 2.1, wz = (y / 256 - 0.5) * ISLAND_R * 2.1;
      const h = this.world.height(wx, wz);
      let col;
      if (h < 0.1) col = water; else if (h < 1.4) col = sand; else if (h < 10) col = grass.clone().multiplyScalar(0.8 + h * 0.04); else col = rock.clone().multiplyScalar(1 + (h - 10) * 0.05);
      const c = [Math.min(255, col.r * 255), Math.min(255, col.g * 255), Math.min(255, col.b * 255), h < 0.1 ? 160 : 255];
      const o = (y * 256 + x) * 4; img.data.set(c, o);
    }
    ctx.putImageData(img, 0, 0);
    this.miniBg = bg;
  }

  drawMinimap() {
    const ctx = this.miniCtx, S = this.mini.width, p = this.player.pos;
    const range = 70, k = S / (range * 2);
    ctx.clearRect(0, 0, S, S);
    ctx.save();
    ctx.beginPath(); ctx.arc(S / 2, S / 2, S / 2 - 2, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = 'rgba(20,24,50,0.85)'; ctx.fillRect(0, 0, S, S);
    ctx.translate(S / 2, S / 2);
    ctx.rotate(this.camYaw);
    const W = ISLAND_R * 2.1;
    ctx.globalAlpha = 0.9;
    ctx.drawImage(this.miniBg, (-W / 2 - p.x) * k, (-W / 2 - p.z) * k, W * k, W * k);
    ctx.globalAlpha = 1;
    const dot = (x, z, r, col) => { ctx.fillStyle = col; ctx.beginPath(); ctx.arc((x - p.x) * k, (z - p.z) * k, r, 0, Math.PI * 2); ctx.fill(); };
    dot(0, 0, 5, this.tier === 3 ? '#c080ff' : '#6a5a8a');
    for (const b of this.world.beacons) { dot(b.x, b.z, 6, b.lit ? '#ffa040' : '#2a2a3a'); ctx.strokeStyle = '#ffd090'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc((b.x - p.x) * k, (b.z - p.z) * k, 6, 0, Math.PI * 2); ctx.stroke(); }
    for (const r of this.world.relics) if (!r.taken && Math.hypot(r.x - p.x, r.z - p.z) < 45) dot(r.x, r.z, 3.5, '#40e0ff');
    for (const u of this.world.updrafts) if (Math.hypot(u.x - p.x, u.z - p.z) < 60) { ctx.strokeStyle = 'rgba(255,200,120,.8)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc((u.x - p.x) * k, (u.z - p.z) * k, 3.5, 0, Math.PI * 2); ctx.stroke(); }
    if (this.world.skyRelic && !this.world.skyRelic.taken && Math.hypot(this.world.skyRelic.x - p.x, this.world.skyRelic.z - p.z) < 60) dot(this.world.skyRelic.x, this.world.skyRelic.z, 4.5, '#ffd080');
    const skr = this.world.sunkenRelic; if (skr && !skr.taken && Math.hypot(skr.x - p.x, skr.z - p.z) < 60) dot(skr.x, skr.z, 4.5, '#80e8ff');
    if (this.world.dock && Math.hypot(this.world.dock.x - p.x, this.world.dock.z - p.z) < 60) { ctx.fillStyle = '#c0e8ff'; ctx.font = '10px sans-serif'; ctx.fillText('≈', (this.world.dock.x - p.x) * k - 3, (this.world.dock.z - p.z) * k + 3); }
    for (const c of this.world.chests) if (!c.opened && Math.hypot(c.x - p.x, c.z - p.z) < 50) { ctx.fillStyle = '#e0b050'; ctx.fillRect((c.x - p.x) * k - 3, (c.z - p.z) * k - 2.5, 6, 5); }
    for (const t of this.world.tablets) if (Math.hypot(t.x - p.x, t.z - p.z) < 40) dot(t.x, t.z, 3, '#b0a0ff');
    if (this.quest?.kind === 'fetch' && !this.quest.have) dot(this.quest.x, this.quest.z, 4, '#60ff9a');
    for (const e of this.enemies) if (!e.dead) dot(e.pos.x, e.pos.z, e.cfg.boss ? 6 : 2.5, e.cfg.boss ? '#ff4020' : '#ff4a6a');
    ctx.restore();
    // player arrow (always up, since the map rotates with the camera)
    ctx.save(); ctx.translate(S / 2, S / 2); ctx.rotate(this.camYaw - this.player.yaw + Math.PI);
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(5, 5); ctx.lineTo(0, 2); ctx.lineTo(-5, 5); ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  updateHUD(force = false) {
    const p = this.player;
    $('hp-fill').style.width = (p.hp / p.maxHp) * 100 + '%';
    $('hp-text').textContent = `${Math.ceil(p.hp)} / ${p.maxHp}`;
    $('ember-fill').style.width = (p.ember / p.maxEmber) * 100 + '%';
    $('exp-fill').style.width = (p.exp / p.expToNext) * 100 + '%';
    $('ally').hidden = !this.ally.active;
    if (this.ally.active) { const a = this.ally.body; $('ally-fill').style.width = (a.hp / a.maxHp) * 100 + '%'; $('ally').classList.toggle('down', a.dead); }
    $('meal').hidden = !(p.mealT > 0);
    if (p.mealT > 0) $('meal').textContent = `🍖 ${Math.ceil(p.mealT)}s`;
    $('hero-tag').textContent = `${this.iron ? '⛨ ' : ''}${p.name || 'Wanderer'}  Lv ${p.level}${p.rootT > 0 ? '  · ROOTED' : p.slowT > 0 ? '  · SLOWED' : ''}`;
    $('btn-s1').style.setProperty('--cd', String((p.skillCd[p.skillSlots[0]] || 0) / (SKILLS[p.skillSlots[0]]?.cd || 1)));
    $('btn-s2').style.setProperty('--cd', String((p.skillCd[p.skillSlots[1]] || 0) / (SKILLS[p.skillSlots[1]]?.cd || 1)));
    const ready = p.ember >= p.maxEmber;
    $('btn-nova').classList.toggle('ready', ready);
    $('btn-nova').style.setProperty('--charge', String(p.ember / p.maxEmber));
    $('btn-dash').style.setProperty('--cd', String(p.dashCd / (0.75 * p.dashCdMul)));
    // Ember Whirl priming: ring fills on the attack button while holding through the 3rd strike
    const priming = this.settings.whirl && p.attack && p.attack.i === 2 && this.input.held.has('attack');
    if (priming && !this.wasPriming) this.audio.play('charge');
    this.wasPriming = priming;
    $('btn-attack').classList.toggle('charging', !!priming);
    if (priming) $('btn-attack').style.setProperty('--ch', String(Math.min(1, p.attack.t / p.attack.s.dur)));
    $('score').textContent = Math.round(this.score).toLocaleString();
    $('gold').textContent = `${this.player.gold.toLocaleString()} g`;
    $('btn-potion').querySelector('b').textContent = this.player.potions;
    $('btn-potion').classList.toggle('empty', this.player.potions <= 0);
    $('relics').textContent = `◆ ${this.relicsFound} / ${this.world.relics.length}`;
    const c = $('combo');
    if (this.combo >= 3) { c.classList.add('show'); c.querySelector('b').textContent = this.combo; } else c.classList.remove('show');
    if (this.frame % 10 === 0 || force) {
      const pips = $('pips').children;
      this.world.beacons.forEach((b, i) => pips[i].classList.toggle('lit', b.lit));
      if (this.state === 'playing' || force) $('obj-text').textContent = this.objective().text;
      $('floor-label').textContent = `Floor ${this.floor} · ${this.world.theme.name}`;
    }
    const boss = this.boss && !this.boss.dead && this.boss.state !== 'spawn' ? this.boss : null;
    $('bossbar').classList.toggle('show', !!boss);
    if (boss) {
      // three stacked bars: show the current segment and how many remain (×3, ×2, ×1)
      const seg = boss.maxHp / 3, n = Math.max(1, Math.ceil(boss.hp / seg)), within = (boss.hp - (n - 1) * seg) / seg;
      $('boss-fill').style.width = Math.max(0, within) * 100 + '%';
      $('bossbar').dataset.seg = n;
      $('boss-mult').textContent = '×' + n;
      const tw = this.twin && !this.twin.dead ? this.twin : null;
      $('twin-bar').hidden = !tw;
      if (tw) { $('twin-fill').style.width = (tw.hp / tw.maxHp) * 100 + '%'; $('twin-name').textContent = tw.name; }
      const nm = `${boss.name} · Lv ${boss.level}`, nel = document.querySelector('#bossbar .name');
      if (nel.textContent !== nm) nel.textContent = nm;
    }
  }

  updateWaypoint() {
    const el = $('waypoint');
    if (this.state !== 'playing') { el.style.opacity = 0; return; }
    const o = this.objective();
    const v = o.pos.clone().project(this.camera);
    const w = window.innerWidth, h = window.innerHeight;
    let x = (v.x * 0.5 + 0.5) * w, y = (-v.y * 0.5 + 0.5) * h;
    const behind = v.z > 1;
    if (behind) { x = w - x; y = h - 40; }
    const m = 46;
    const off = behind || x < m || x > w - m || y < m || y > h - m;
    x = clamp(x, m, w - m); y = clamp(y, m + 40, h - m);
    const d = Math.round(Math.hypot(o.pos.x - this.player.pos.x, o.pos.z - this.player.pos.z));
    el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
    el.style.opacity = d < 8 ? 0 : 1;
    el.classList.toggle('edge', off);
    el.querySelector('span').textContent = `${o.label ? o.label + ' · ' : ''}${d}m`;
  }

  // ---------- main loop
  tick() {
    let dt = Math.min(this.clock.getDelta(), 1 / 20);
    this.frame++;
    this.fpsAcc += dt; this.fpsN++;
    if (this.fpsAcc > 1) {
      const fps = this.fpsN / this.fpsAcc;
      $('fps').textContent = Math.round(fps) + ' fps';
      this.fpsAcc = 0; this.fpsN = 0;
      this.adaptResolution(fps);
    }
    this.input.poll();
    if (this.input.consume('pause') || this.input.consume('menu')) { if (this.state === 'playing') this.pause(); else if (this.state === 'paused') this.resume(); }

    if (this.state === 'playing') {
      let sdt = dt;
      if (this.hitstop > 0) { this.hitstop -= dt; sdt = dt * 0.06; }
      // Perfect Evade slow motion: the world crawls, the hero doesn't
      let wdt = sdt;
      if (this.slowmo > 0) { this.slowmo -= dt; wdt = sdt * 0.3; if (this.slowmo <= 0) this.canvas.classList.remove('slowmo'); }
      this.runTime += dt; this.floorTime += dt;
      // periodic autosave when it's calm (no trial, no boss, nothing close)
      this.saveTimer -= dt;
      if (this.frame % 30 === 0) this.checkAchievements();
      if (this.saveTimer <= 0) {
        const calm = !this.trial && !(this.boss && !this.boss.dead) && !this.nearestEnemy(this.player.pos, 15) && !this.player.dead;
        if (calm) this.save('auto'); else this.saveTimer = 5;
      }
      if (this.cine) this.input.reset();
      this.player.update(sdt, this.input, this.camYaw, this);
      for (let i = this.enemies.length - 1; i >= 0; i--) {
        if (this.enemies[i].update(wdt)) { this.enemies[i].dispose(); this.enemies.splice(i, 1); }
      }
      this.ally.update(sdt);
      if (this.input.consume('potion')) this.drinkPotion();
      if (this.input.consume('lock')) this.toggleLock();
      this.updateFishing(sdt);
      const bf = this.world.bonfire, nearB = bf && Math.hypot(this.player.pos.x - bf.x, this.player.pos.z - bf.z) < 3 && !this.player.dead && this.safeZone;
      $('btn-rest').hidden = !nearB;
      if (nearB && this.input.consume('rest')) this.rest();
      $('btn-cook').hidden = !(nearB && this.player.fish > 0);
      if (nearB && this.player.fish > 0 && this.input.consume('cook')) this.cook();
      const m = this.world.merchant, nearM = Math.hypot(this.player.pos.x - m.x, this.player.pos.z - m.z) < 3.4 && !this.player.dead;
      $('btn-trade').hidden = !nearM;
      if (nearM && this.input.consume('trade')) this.openShop();
      this.separateEnemies();
      this.updateProjectiles(wdt);
      this.updatePickups(sdt);
      this.updateFlameWaves(sdt);
      this.updateMeteors(wdt);
      this.updateVents(wdt);
      this.updateProps(wdt);
      this.updateDebris(sdt);
      this.updateLoot(sdt);
      if (this.frame % 3 === 0) { this.updateQuest(); this.updateTablets(); }
      this.updateChests(sdt);
      this.updateTutorial(dt);
      this.updateProgression(sdt);
      this.comboT -= dt; if (this.comboT <= 0) this.combo = 0;
      // music intensity follows nearby threats
      let threat = 0;
      for (const e of this.enemies) if (!e.dead && e.pos.distanceTo(this.player.pos) < 25) threat += e.cfg.boss ? 1 : 0.25;
      this.audio.combat = damp(this.audio.combat, clamp(threat, 0, 1), 1, dt);
      if (this.gameOverT > 0) { this.gameOverT -= dt; if (this.gameOverT <= 0) this.endRun(false); }
      if (this.gateT > 0) { this.gateT -= dt; if (this.gateT <= 0) this.openGate(true); }
      if (this.rush?.nextT > 0) { this.rush.nextT -= dt; if (this.rush.nextT <= 0) { if (this.rush.round < THEMES.length) { this.rush.round++; this.startRushRound(); } else this.endRun(true); } }
      if (this.gate) this.updateGate(dt);
    } else if (this.state === 'title') {
      // slow cinematic orbit on the title screen
      this.camYaw += dt * 0.08;
      this.player.animate(dt, 0, this);
    }
    if (this.state !== 'paused' && this.state !== 'photo') {
      this.world.update(dt, this.player.pos);
      this.fx.update(dt);
      this.shockwaves.update(dt);
    }
    if (this.state === 'photo') {
      this.input.poll();
      // the joystick zooms in photo mode
      this.photoZoom = clamp(this.photoZoom - this.input.move.y * dt * 8, 3, 22);
      this.camDist = this.photoZoom;
      this.lookIdle = -1e9;
      this.updateCamera(dt, true);
    } else this.updateCamera(this.state === 'paused' ? 0 : dt);
    this.dmg.update(dt);
    if (this.state === 'playing' || this.state === 'paused') this.plates.update(this.enemies, this.player.pos); else this.plates.clear();
    this.updateHUD();
    this.updateWaypoint();
    this.updateLock();
    if (this.frame % 2 === 0) this.drawMinimap();
    this.input.endFrame();
    this.composer.render();
    if (this.wantThumb !== undefined && this.wantThumb !== null && this.state === 'playing') {
      // read the canvas right after rendering (no preserveDrawingBuffer needed)
      try {
        const c = this.thumbCanvas || (this.thumbCanvas = Object.assign(document.createElement('canvas'), { width: 192, height: 108 }));
        const src = this.canvas, ar = src.width / src.height, sw = ar > 16 / 9 ? src.height * 16 / 9 : src.width, sh = sw * 9 / 16;
        c.getContext('2d').drawImage(src, (src.width - sw) / 2, (src.height - sh) / 2, sw, sh, 0, 0, 192, 108);
        writeThumb(this.wantThumb, c.toDataURL('image/jpeg', 0.62));
      } catch { /* ignore */ }
      this.wantThumb = null;
    }
  }

  // a shareable result card: scene snapshot + stats, rendered to an image the player can long-press to save
  resultCard(won, title, stats) {
    const W = 1080, H = 608, c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d');
    this.composer.render(); // the WebGL canvas isn't preserved between frames: draw a fresh one to copy
    try { const src = this.canvas, ar = src.width / src.height, sw = ar > W / H ? src.height * W / H : src.width, sh = sw * H / W; x.drawImage(src, (src.width - sw) / 2, (src.height - sh) / 2, sw, sh, 0, 0, W, H); } catch { /* no snapshot */ }
    const g = x.createLinearGradient(0, 0, W, 0); g.addColorStop(0, 'rgba(14,8,30,.92)'); g.addColorStop(0.55, 'rgba(14,8,30,.55)'); g.addColorStop(1, 'rgba(14,8,30,0)');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    x.fillStyle = '#ffa040'; x.font = '900 34px -apple-system, system-ui, sans-serif'; x.fillText('EMBERFALL', 56, 78);
    x.fillStyle = won ? '#ffd27a' : '#ff9a8a'; x.font = '800 52px -apple-system, system-ui, sans-serif'; x.fillText(title, 56, 150);
    x.font = '600 26px -apple-system, system-ui, sans-serif';
    stats.forEach(([k, v], i) => { const y = 220 + i * 50; x.fillStyle = 'rgba(255,246,234,.7)'; x.fillText(k, 56, y); x.fillStyle = '#fff6ea'; x.font = '800 30px -apple-system, system-ui, sans-serif'; x.fillText(v, 330, y); x.font = '600 26px -apple-system, system-ui, sans-serif'; });
    x.fillStyle = 'rgba(255,246,234,.5)'; x.font = '500 20px -apple-system, system-ui, sans-serif'; x.fillText(`${this.player.name || 'Wanderer'} · Lv ${this.player.level} · ${new Date().toLocaleDateString()}`, 56, H - 40);
    return c;
  }

  showResultCard(won, title, stats, holder) {
    const c = this.resultCard(won, title, stats), url = c.toDataURL('image/jpeg', 0.86);
    const box = $(holder);
    box.innerHTML = `<img class="result-card" src="${url}" alt="Result card: ${esc(title)}"><p class="empty-note">Press and hold the card to save or share it.</p>${navigator.canShare ? '<button class="share-btn">Share</button>' : ''}`;
    box.querySelector('.share-btn')?.addEventListener('click', async () => {
      try {
        const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.86));
        const file = new File([blob], 'emberfall-result.jpg', { type: 'image/jpeg' });
        if (navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: 'Emberfall', text: title });
      } catch { /* user cancelled or sharing unavailable */ }
    });
  }

  endRun(won) {
    const lv = this.player.level, clearedFloor = this.floor;
    this.state = won ? 'victory' : 'gameover';
    const score = Math.round(this.score + (won ? Math.max(0, 600 - this.runTime) * 50 : 0));
    const best = store.get('best', 0);
    const isBest = score > best;
    if (isBest) store.set('best', score);
    $('best').textContent = Math.max(best, score).toLocaleString();
    const t = Math.floor(this.runTime), time = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
    const html = `<div><span>Score</span><b>${score.toLocaleString()}${isBest ? ' ★' : ''}</b></div>
      <div><span>Time</span><b>${time}</b></div><div><span>Hollow slain</span><b>${this.kills}</b></div>
      <div><span>Best combo</span><b>${this.maxCombo}</b></div><div><span>Beacons</span><b>${this.tier} / 3</b></div><div><span>Relics</span><b>${this.relicsFound} / ${this.world.relics.length}</b></div><div><span>Level</span><b>${lv}</b></div>`;
    $(won ? 'victory-stats' : 'gameover-stats').innerHTML = html;
    if (this.rush) {
      const t = Math.floor(this.runTime), time = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
      const prev = store.get('rushBest', 0), isBest = won && (!prev || this.runTime < prev);
      if (isBest) store.set('rushBest', this.runTime);
      if (won) { const h = store.get('rushHistory', []); h.push({ t: this.runTime, at: Date.now() }); h.sort((a, b) => a.t - b.t); store.set('rushHistory', h.slice(0, 10)); }
      const line = won ? `<p class="oath">All ${THEMES.length} floor bosses down in ${time}${isBest ? ' · new best!' : prev ? ` · best ${Math.floor(prev / 60)}:${String(Math.floor(prev % 60)).padStart(2, '0')}` : ''}</p>`
        : `<p class="oath">Fell on round ${this.rush.round} of ${THEMES.length}.</p>`;
      $(won ? 'victory-stats' : 'gameover-stats').insertAdjacentHTML('afterbegin', line);
      if (won) { $('victory-title').textContent = 'Boss Rush cleared'; $('btn-again').hidden = true; }
      else { $('btn-retry').hidden = false; $('btn-retry').textContent = 'Retry Boss Rush'; }
      this.show(won ? 'victory' : 'gameover');
      return;
    }
    if (won && clearedFloor >= 5 && !store.get('rushUnlocked', false)) { store.set('rushUnlocked', true); this.banner('Boss Rush unlocked', 'Find it on the title screen', 3); }
    if (this.daily) {
      const bk = this.daily.weekly ? 'weekly' : 'daily', label = this.daily.weekly ? 'Weekly Challenge' : 'Daily Trial';
      const best = store.get(bk, {});
      const prev = best[this.daily.key] || 0, sc = Math.round(this.score + (won ? Math.max(0, 600 - this.runTime) * 50 : 0));
      if (sc > prev) { best[this.daily.key] = sc; store.set(bk, best); }
      const line = `<p class="oath">${label} ${this.daily.key} · ${this.daily.mod.name} · ${this.daily.weekly ? 'this week' : 'today'}'s best ${Math.max(prev, sc).toLocaleString()}${sc > prev ? ' (new!)' : ''}</p>`;
      $(won ? 'victory-stats' : 'gameover-stats').insertAdjacentHTML('afterbegin', line);
      if (won) { $('victory-title').textContent = `${label} cleared`; $('btn-again').hidden = true; }
      else { $('btn-retry').hidden = false; $('btn-retry').textContent = `Retry the ${label}`; }
      this.show(won ? 'victory' : 'gameover');
      return;
    }
    $('btn-again').hidden = false;
    if (won) {
      $('victory-title').textContent = `Floor ${clearedFloor} cleared`;
      // build the next floor behind the results screen and save, so quitting here keeps the progress
      this.floor = clearedFloor + 1;
      this.resetRun({ keepHero: true });
      this.save('ascend');
      $('btn-again').innerHTML = `Ascend to Floor ${this.floor} <small>${this.world.theme.name}</small>`;
    } else if (this.iron) {
      // the oath is kept: the save is gone, the name is remembered
      const fallen = store.get('fallen', []);
      fallen.unshift({ name: this.player.name, level: lv, floor: clearedFloor, at: Date.now() });
      store.set('fallen', fallen.slice(0, 20));
      if (this.slot !== null) { deleteSlot(this.slot); deleteThumb(this.slot); if (lastSlot() === this.slot) setLastSlot(null); }
      $('gameover-stats').insertAdjacentHTML('afterbegin', `<p class="oath">${esc(this.player.name)} kept the Iron Oath and fell on Floor ${clearedFloor}. Their name is engraved in the Hall of the Fallen.</p>`);
      $('btn-retry').hidden = true;
    } else {
      const has = this.slot !== null && readSlot(this.slot);
      $('btn-retry').hidden = false;
      $('btn-retry').textContent = has ? 'Continue from last save' : 'Try again';
    }
    this.showResultCard(won, won ? `Floor ${clearedFloor} cleared` : `Fell on Floor ${clearedFloor}`, [['Score', score.toLocaleString()], ['Time', time], ['Hollow slain', String(this.kills)], ['Best combo', String(this.maxCombo)]], won ? 'victory-card' : 'gameover-card');
    this.show(won ? 'victory' : 'gameover');
  }
}

window.addEventListener('DOMContentLoaded', async () => {
  await hydrateFromNative();
  try { new Game(); } catch (err) {
    console.error(err);
    document.body.insertAdjacentHTML('beforeend', `<div class="fatal">Couldn't start the game: ${err.message}</div>`);
  }
  if ('serviceWorker' in navigator && location.protocol === 'https:' && !window.frameElement) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
});
