import * as THREE from 'three';

// GPU-friendly pooled particle system: one Points draw call for everything.
export class Particles {
  constructor(scene, max = 3000) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.baseSize = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.cursor = 0;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo = geo;
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uScale: { value: 400 } },
      vertexShader: `
        attribute float size; attribute float alpha; attribute vec3 color;
        varying vec3 vCol; varying float vA; uniform float uScale;
        void main(){ vCol = color; vA = alpha;
          vec4 mv = modelViewMatrix * vec4(position,1.0);
          gl_PointSize = size * uScale / -mv.z;
          gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `
        varying vec3 vCol; varying float vA;
        void main(){ vec2 c = gl_PointCoord - 0.5; float d = length(c);
          float a = smoothstep(0.5, 0.0, d); a *= a;
          if (vA <= 0.001) discard;
          gl_FragColor = vec4(vCol * (1.0 + a*1.5), a * vA); }`,
    });
    this.mat = mat;
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  emit(x, y, z, { count = 10, color = 0xffaa55, speed = 5, up = 2, size = 0.4, life = 0.8, gravity = 6, drag = 2, spread = 1, jitter = 0.2 } = {}) {
    const c = new THREE.Color(color);
    for (let n = 0; n < count; n++) {
      const i = this.cursor; this.cursor = (this.cursor + 1) % this.max;
      const th = Math.random() * Math.PI * 2, ph = Math.acos(2 * Math.random() - 1);
      const s = speed * (0.4 + Math.random() * 0.6);
      this.pos[i * 3] = x + (Math.random() - 0.5) * jitter;
      this.pos[i * 3 + 1] = y + (Math.random() - 0.5) * jitter;
      this.pos[i * 3 + 2] = z + (Math.random() - 0.5) * jitter;
      this.vel[i * 3] = Math.sin(ph) * Math.cos(th) * s * spread;
      this.vel[i * 3 + 1] = Math.abs(Math.cos(ph)) * s * 0.6 + up;
      this.vel[i * 3 + 2] = Math.sin(ph) * Math.sin(th) * s * spread;
      const v = 0.85 + Math.random() * 0.3;
      this.col[i * 3] = c.r * v; this.col[i * 3 + 1] = c.g * v; this.col[i * 3 + 2] = c.b * v;
      this.life[i] = this.maxLife[i] = life * (0.6 + Math.random() * 0.6);
      this.baseSize[i] = size * (0.6 + Math.random() * 0.8);
      this.grav[i] = gravity; this.drag[i] = drag;
    }
  }

  // Ring burst on the ground plane
  ring(x, y, z, { count = 40, color = 0xff8844, speed = 10, size = 0.5, life = 0.6 } = {}) {
    const c = new THREE.Color(color);
    for (let n = 0; n < count; n++) {
      const i = this.cursor; this.cursor = (this.cursor + 1) % this.max;
      const a = (n / count) * Math.PI * 2;
      this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
      this.vel[i * 3] = Math.cos(a) * speed; this.vel[i * 3 + 1] = 0.5; this.vel[i * 3 + 2] = Math.sin(a) * speed;
      this.col[i * 3] = c.r; this.col[i * 3 + 1] = c.g; this.col[i * 3 + 2] = c.b;
      this.life[i] = this.maxLife[i] = life; this.baseSize[i] = size; this.grav[i] = 0; this.drag[i] = 3;
    }
  }

  update(dt) {
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) { this.alpha[i] = 0; continue; }
      this.life[i] -= dt;
      const k = Math.max(0, this.life[i] / this.maxLife[i]);
      const dr = Math.exp(-this.drag[i] * dt);
      this.vel[i * 3] *= dr; this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * dr - this.grav[i] * dt; this.vel[i * 3 + 2] *= dr;
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      this.alpha[i] = k;
      this.size[i] = this.baseSize[i] * (0.4 + 0.6 * k);
    }
    const a = this.geo.attributes;
    a.position.needsUpdate = a.color.needsUpdate = a.size.needsUpdate = a.alpha.needsUpdate = true;
  }
  setScale(h) { this.mat.uniforms.uScale.value = h * 0.6; }
}

// Expanding ground shockwave rings (used for slams + nova)
export class Shockwaves {
  constructor(scene) {
    this.scene = scene; this.list = [];
    this.geo = new THREE.RingGeometry(0.85, 1, 48); this.geo.rotateX(-Math.PI / 2);
  }
  spawn(x, y, z, { color = 0xff7a30, maxR = 8, life = 0.5 } = {}) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const m = new THREE.Mesh(this.geo, mat);
    m.position.set(x, y + 0.15, z);
    this.scene.add(m);
    this.list.push({ m, t: 0, life, maxR });
  }
  update(dt) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const s = this.list[i]; s.t += dt;
      const k = s.t / s.life;
      const r = 0.5 + s.maxR * (1 - Math.pow(1 - k, 3));
      s.m.scale.setScalar(r);
      s.m.material.opacity = 1 - k;
      if (k >= 1) { this.scene.remove(s.m); s.m.material.dispose(); this.list.splice(i, 1); }
    }
  }
}

// Floating DOM damage numbers projected from world space
export class DamageNumbers {
  constructor(container, camera) {
    this.container = container; this.camera = camera; this.list = []; this.v = new THREE.Vector3();
    this.pool = [];
  }
  spawn(pos, text, cls = '') {
    const el = this.pool.pop() || document.createElement('div');
    el.className = 'dmg ' + cls; el.textContent = text;
    this.container.appendChild(el);
    this.list.push({ el, p: pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.8, 0, (Math.random() - 0.5) * 0.8)), t: 0 });
  }
  update(dt) {
    const w = window.innerWidth, h = window.innerHeight;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const d = this.list[i]; d.t += dt; d.p.y += dt * 2.2;
      this.v.copy(d.p).project(this.camera);
      const vis = this.v.z < 1;
      const x = (this.v.x * 0.5 + 0.5) * w, y = (-this.v.y * 0.5 + 0.5) * h;
      const k = d.t / 0.9;
      d.el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${k < 0.15 ? 0.6 + k * 4 : 1.2 - k * 0.4})`;
      d.el.style.opacity = vis ? String(1 - Math.max(0, k - 0.5) * 2) : '0';
      if (k >= 1) { d.el.remove(); this.pool.push(d.el); this.list.splice(i, 1); }
    }
  }
  clear() { for (const d of this.list) d.el.remove(); this.list = []; }
}

// Floating MMO-style nameplates over enemies: name, level and HP bar.
export class Nameplates {
  constructor(container, camera) {
    this.container = container; this.camera = camera; this.map = new Map(); this.v = new THREE.Vector3();
  }
  update(enemies, focus) {
    const w = window.innerWidth, h = window.innerHeight, seen = new Set();
    for (const e of enemies) {
      if (e.dead || e.cfg.boss) continue;
      const d = e.pos.distanceTo(focus);
      if (d > 24) continue;
      seen.add(e);
      let el = this.map.get(e);
      if (!el) {
        el = document.createElement('div'); el.className = 'plate' + (e.affix ? ' elite' : '');
        el.innerHTML = `<div class="pn"><b>${e.name}</b> <i>Lv ${e.level}</i></div><div class="pb"><div></div></div>`;
        el._fill = el.querySelector('.pb div');
        this.container.appendChild(el); this.map.set(e, el);
      }
      this.v.set(e.pos.x, e.pos.y + (e.type === 'wisp' ? 3.4 : 2.3) * e.cfg.scale, e.pos.z).project(this.camera);
      if (this.v.z > 1) { el.style.opacity = '0'; continue; }
      const x = (this.v.x * 0.5 + 0.5) * w, y = (-this.v.y * 0.5 + 0.5) * h;
      el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
      el.style.opacity = String(Math.min(1, (24 - d) / 6));
      el._fill.style.width = Math.max(0, e.hp / e.maxHp) * 100 + '%';
      el.classList.toggle('danger', e.state === 'windup');
    }
    for (const [e, el] of this.map) if (!seen.has(e)) { el.remove(); this.map.delete(e); }
  }
  clear() { for (const el of this.map.values()) el.remove(); this.map.clear(); }
}
