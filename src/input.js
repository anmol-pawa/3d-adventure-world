// Touch-first input: floating left joystick, right-side camera drag, action buttons.
// Keyboard + mouse fallback for desktop testing.
export class Input {
  constructor(root) {
    this.move = { x: 0, y: 0 };      // -1..1, y = forward
    this.look = { dx: 0, dy: 0 };    // accumulated camera drag (pixels)
    this.pressed = new Set();        // edge-triggered actions this frame
    this.held = new Set();
    this.keys = new Set();
    this.joyTouch = null; this.lookTouch = null;
    this.joyBase = document.getElementById('joy-base');
    this.joyKnob = document.getElementById('joy-knob');
    this.root = root;
    this.joyRadius = 56;

    const opts = { passive: false };
    root.addEventListener('touchstart', (e) => this.onTouchStart(e), opts);
    root.addEventListener('touchmove', (e) => this.onTouchMove(e), opts);
    root.addEventListener('touchend', (e) => this.onTouchEnd(e), opts);
    root.addEventListener('touchcancel', (e) => this.onTouchEnd(e), opts);

    document.querySelectorAll('[data-action]').forEach((btn) => {
      const action = btn.dataset.action;
      const down = (e) => { e.preventDefault(); e.stopPropagation(); this.pressed.add(action); this.held.add(action); btn.classList.add('down'); };
      const up = (e) => { e.preventDefault(); e.stopPropagation(); this.held.delete(action); btn.classList.remove('down'); };
      btn.addEventListener('touchstart', down, opts);
      btn.addEventListener('touchend', up, opts);
      btn.addEventListener('touchcancel', up, opts);
      btn.addEventListener('mousedown', down);
      btn.addEventListener('mouseup', up);
      btn.addEventListener('mouseleave', up);
    });

    const keymap = { KeyC: 'cook', KeyB: 'fish', KeyG: 'rest', KeyT: 'lock', KeyH: 'potion', KeyF: 'trade', KeyU: 'skill1', KeyI: 'skill2', Tab: 'menu', Space: 'jump', KeyJ: 'attack', KeyK: 'dash', ShiftLeft: 'dash', KeyL: 'nova', KeyE: 'nova', Escape: 'pause', KeyP: 'pause' };
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this.keys.add(e.code);
      const a = keymap[e.code]; if (a) { this.pressed.add(a); this.held.add(a); }
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      const a = keymap[e.code]; if (a) this.held.delete(a);
    });
    // Mouse: click attack, drag to look (desktop)
    let dragging = false, lx = 0, ly = 0;
    root.addEventListener('mousedown', (e) => { if (e.button === 0) { this.pressed.add('attack'); } dragging = e.button === 2 || e.button === 0; lx = e.clientX; ly = e.clientY; });
    window.addEventListener('mousemove', (e) => { if (dragging && e.buttons) { this.look.dx += e.clientX - lx; this.look.dy += e.clientY - ly; lx = e.clientX; ly = e.clientY; } });
    window.addEventListener('mouseup', () => { dragging = false; });
    root.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  onTouchStart(e) {
    e.preventDefault();
    // two-finger downward swipe opens the status menu
    if (e.touches.length === 2) this.swipe = { y: (e.touches[0].clientY + e.touches[1].clientY) / 2, done: false };
    for (const t of e.changedTouches) {
      const leftSide = this.lefty ? t.clientX > window.innerWidth * 0.55 : t.clientX < window.innerWidth * 0.45;
      if (leftSide && this.joyTouch === null) {
        this.joyTouch = { id: t.identifier, ox: t.clientX, oy: t.clientY };
        this.joyBase.style.transform = `translate(${t.clientX}px, ${t.clientY}px)`;
        this.joyKnob.style.transform = `translate(${t.clientX}px, ${t.clientY}px)`;
        this.joyBase.classList.add('active'); this.joyKnob.classList.add('active');
      } else if (!leftSide && this.lookTouch === null) {
        this.lookTouch = { id: t.identifier, x: t.clientX, y: t.clientY, t0: performance.now(), moved: 0 };
      }
    }
  }
  onTouchMove(e) {
    e.preventDefault();
    if (this.swipe && e.touches.length === 2 && !this.swipe.done) {
      const y = (e.touches[0].clientY + e.touches[1].clientY) / 2;
      if (y - this.swipe.y > 70) { this.swipe.done = true; this.pressed.add('menu'); }
    }
    for (const t of e.changedTouches) {
      if (this.joyTouch && t.identifier === this.joyTouch.id) {
        let dx = t.clientX - this.joyTouch.ox, dy = t.clientY - this.joyTouch.oy;
        const len = Math.hypot(dx, dy), r = this.joyRadius;
        if (len > r) {
          // drag the base along so the stick never "runs out"
          const over = len - r;
          this.joyTouch.ox += (dx / len) * over; this.joyTouch.oy += (dy / len) * over;
          dx = t.clientX - this.joyTouch.ox; dy = t.clientY - this.joyTouch.oy;
          this.joyBase.style.transform = `translate(${this.joyTouch.ox}px, ${this.joyTouch.oy}px)`;
        }
        this.move.x = dx / r; this.move.y = -dy / r;
        this.joyKnob.style.transform = `translate(${t.clientX}px, ${t.clientY}px)`;
      } else if (this.lookTouch && t.identifier === this.lookTouch.id) {
        const dx = t.clientX - this.lookTouch.x, dy = t.clientY - this.lookTouch.y;
        this.look.dx += dx; this.look.dy += dy;
        this.lookTouch.moved += Math.abs(dx) + Math.abs(dy);
        this.lookTouch.x = t.clientX; this.lookTouch.y = t.clientY;
      }
    }
  }
  onTouchEnd(e) {
    e.preventDefault();
    if (e.touches.length < 2) this.swipe = null;
    for (const t of e.changedTouches) {
      if (this.joyTouch && t.identifier === this.joyTouch.id) {
        this.joyTouch = null; this.move.x = 0; this.move.y = 0;
        this.joyBase.classList.remove('active'); this.joyKnob.classList.remove('active');
      } else if (this.lookTouch && t.identifier === this.lookTouch.id) {
        // A quick tap on the right side (not a drag) = attack. Makes one-thumb play viable.
        if (this.lookTouch.moved < 12 && performance.now() - this.lookTouch.t0 < 250) this.pressed.add('attack');
        this.lookTouch = null;
      }
    }
  }

  // Game controllers (Xbox / PlayStation / MFi) through the Gamepad API
  pollGamepad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const gp = pads && [...pads].find((p) => p && p.connected);
    if (!gp) { this.padActive = false; return; }
    const dz = (v) => (Math.abs(v) < 0.15 ? 0 : v);
    const lx = dz(gp.axes[0] || 0), ly = dz(gp.axes[1] || 0), rx = dz(gp.axes[2] || 0), ry = dz(gp.axes[3] || 0);
    if (lx || ly) { this.move.x = lx; this.move.y = -ly; this.padMoving = true; }
    else if (this.padMoving) { this.move.x = 0; this.move.y = 0; this.padMoving = false; }
    this.look.dx += rx * 14; this.look.dy += ry * 9;
    // standard mapping: 0 A, 1 B, 2 X, 3 Y, 4 LB, 5 RB, 6 LT, 7 RT, 9 Start, 8 Back/Select
    const map = { 0: 'jump', 1: 'dash', 2: 'attack', 3: 'nova', 4: 'skill1', 5: 'skill2', 6: 'potion', 7: 'lock', 9: 'pause', 8: 'menu', 12: 'trade' };
    const prev = this.padPrev || [];
    gp.buttons.forEach((b, i) => {
      const down = b.pressed || b.value > 0.5;
      if (down && !prev[i] && map[i]) this.pressed.add(map[i]);
      prev[i] = down;
    });
    this.padPrev = prev;
    if (!this.padActive) { this.padActive = true; document.body.classList.add('pad'); }
  }

  // Called once per frame by the game
  poll() {
    this.pollGamepad();
    if (!this.joyTouch && !this.padMoving) {
      let x = 0, y = 0;
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) y += 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) y -= 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
      const l = Math.hypot(x, y) || 1;
      this.move.x = x / l; this.move.y = y / l;
      if (this.keys.has('KeyQ')) this.look.dx -= 6;
      if (this.keys.has('KeyR')) this.look.dx += 6;
    }
    const len = Math.hypot(this.move.x, this.move.y);
    if (len > 1) { this.move.x /= len; this.move.y /= len; }
  }
  consume(action) { if (this.pressed.has(action)) { this.pressed.delete(action); return true; } return false; }
  endFrame() { this.pressed.clear(); this.look.dx = 0; this.look.dy = 0; }
  reset() { this.pressed.clear(); this.held.clear(); this.move.x = this.move.y = 0; }
}
