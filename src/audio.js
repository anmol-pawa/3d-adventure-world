// Fully synthesized audio (no asset files): SFX + generative ambient score.
export class Audio {
  constructor() { this.ctx = null; this.enabled = true; this.combat = 0; this.mood = 0; this.musVol = 1; this.sfxVol = 1; }

  // Floor moods: chord progression, pad brightness and sparkle octave per themed floor
  static MOODS = [
    { chords: [[146.8, 220, 293.7, 349.2], [116.5, 174.6, 233.1, 293.7], [130.8, 196, 261.6, 329.6], [110, 164.8, 220, 277.2]], cutoff: 900, sparkle: 2 },  // Emberfall: warm D minor
    { chords: [[164.8, 246.9, 329.6, 392], [130.8, 196, 261.6, 329.6], [146.8, 220, 293.7, 370], [123.5, 185, 246.9, 311.1]], cutoff: 1500, sparkle: 4 }, // Frostveil: glassy E minor, high bells
    { chords: [[130.8, 196, 261.6, 329.6], [174.6, 220, 261.6, 349.2], [146.8, 220, 293.7, 370], [196, 246.9, 293.7, 392]], cutoff: 1100, sparkle: 2 },   // Verdant: bright C major, pastoral
    { chords: [[110, 164.8, 220, 261.6], [103.8, 155.6, 207.7, 261.6], [98, 146.8, 196, 233.1], [92.5, 138.6, 185, 233.1]], cutoff: 650, sparkle: 1 },     // Ashen: low, chromatic descent
    { chords: [[155.6, 233.1, 311.1, 392], [138.6, 207.7, 277.2, 349.2], [123.5, 185, 246.9, 311.1], [146.8, 220, 293.7, 370]], cutoff: 1300, sparkle: 4 }, // Starfall: lydian shimmer
    { chords: [[146.8, 185, 220, 277.2], [123.5, 164.8, 207.7, 246.9], [130.8, 174.6, 220, 261.6], [110, 146.8, 185, 220]], cutoff: 1000, sparkle: 2 },     // Tidewrack: watery D major 7ths
  ];
  setMood(i) { this.mood = i % Audio.MOODS.length; if (this.padFilter) this.padFilter.frequency.setTargetAtTime(Audio.MOODS[this.mood].cutoff, this.ctx.currentTime, 2); }

  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const c = this.ctx;
    this.master = c.createGain(); this.master.gain.value = 0.8;
    this.comp = c.createDynamicsCompressor();
    // muffle filter (fully open normally; closes while the hero is underwater)
    this.muffle = c.createBiquadFilter(); this.muffle.type = 'lowpass'; this.muffle.frequency.value = 20000;
    this.master.connect(this.muffle); this.muffle.connect(this.comp); this.comp.connect(c.destination);
    this.sfx = c.createGain(); this.sfx.gain.value = 0.9 * this.sfxVol; this.sfx.connect(this.master);
    this.music = c.createGain(); this.music.gain.value = 0.32 * this.musVol; this.music.connect(this.master);
    // shared noise buffer
    const len = c.sampleRate * 1.5;
    this.noiseBuf = c.createBuffer(1, len, c.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    // reverb-ish delay for space
    this.delay = c.createDelay(); this.delay.delayTime.value = 0.23;
    this.fb = c.createGain(); this.fb.gain.value = 0.3;
    this.wet = c.createGain(); this.wet.gain.value = 0.25;
    this.delay.connect(this.fb); this.fb.connect(this.delay); this.delay.connect(this.wet); this.wet.connect(this.master);
    this.startMusic();
  }

  setMuffle(k) { if (this.muffle) this.muffle.frequency.setTargetAtTime(20000 * Math.pow(500 / 20000, k), this.ctx.currentTime, 0.08); }
  // 0..1 sliders from Settings; kept so they apply when the context is created later
  setVolumes(mus, sfx) {
    this.musVol = mus; this.sfxVol = sfx;
    if (this.music) this.music.gain.value = 0.32 * mus;
    if (this.sfx) this.sfx.gain.value = 0.9 * sfx;
  }
  setMuted(m) { if (this.master) this.master.gain.value = m ? 0 : 0.8; }

  _env(g, t, a, peak, dec) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec);
  }
  _noise(t, dur, type, f0, f1, peak, q = 1, dest = this.sfx) {
    const c = this.ctx, src = c.createBufferSource(); src.buffer = this.noiseBuf;
    const f = c.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = c.createGain(); this._env(g, t, 0.005, peak, dur);
    src.connect(f); f.connect(g); g.connect(dest);
    src.start(t, Math.random()); src.stop(t + dur + 0.05);
  }
  _tone(t, dur, type, f0, f1, peak, dest = this.sfx, a = 0.005) {
    const c = this.ctx, o = c.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = c.createGain(); this._env(g, t, a, peak, dur);
    o.connect(g); g.connect(dest); o.start(t); o.stop(t + a + dur + 0.05);
  }

  play(name, intensity = 1) {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime, r = 0.92 + Math.random() * 0.16;
    switch (name) {
      case 'swing': this._noise(t, 0.16, 'bandpass', 2400 * r, 600, 0.35, 2); break;
      case 'swing3': this._noise(t, 0.24, 'bandpass', 3200 * r, 400, 0.45, 2); this._tone(t, 0.2, 'sawtooth', 220, 110, 0.06); break;
      case 'hit':
        this._tone(t, 0.12, 'sine', 160 * r, 50, 0.7 * intensity);
        this._noise(t, 0.08, 'highpass', 3000, 1500, 0.35 * intensity, 0.7);
        break;
      case 'crit':
        this._tone(t, 0.2, 'sine', 120, 40, 0.9);
        this._noise(t, 0.15, 'highpass', 5000, 2000, 0.5, 0.7);
        this._tone(t, 0.25, 'triangle', 880, 1320, 0.12, this.delay);
        break;
      case 'shatter':
        this._noise(t, 0.4, 'highpass', 6000 * r, 2500, 0.4, 1);
        for (let i = 0; i < 4; i++) this._tone(t + i * 0.03, 0.15, 'triangle', (1200 + Math.random() * 1800), 800, 0.06, this.delay);
        break;
      case 'dash': this._noise(t, 0.25, 'bandpass', 600, 3000, 0.4, 1.5); break;
      case 'jump': this._tone(t, 0.12, 'sine', 300, 600, 0.15); break;
      case 'land': this._noise(t, 0.08, 'lowpass', 400, 100, 0.25); break;
      case 'pickup': [0, 0.05, 0.1].forEach((d, i) => this._tone(t + d, 0.12, 'sine', [880, 1108, 1320][i] * r, [880, 1108, 1320][i], 0.1, this.delay)); break;
      case 'heal': [0, 0.08, 0.16, 0.24].forEach((d, i) => this._tone(t + d, 0.3, 'sine', [523, 659, 784, 1046][i], [523, 659, 784, 1046][i], 0.12, this.delay)); break;
      case 'hurt': this._tone(t, 0.25, 'sawtooth', 200, 60, 0.3); this._noise(t, 0.2, 'lowpass', 1200, 200, 0.4); break;
      case 'nova':
        this._tone(t, 1.2, 'sine', 90, 30, 1.0);
        this._noise(t, 1.0, 'lowpass', 4000, 80, 0.8, 0.7);
        this._tone(t, 0.8, 'sawtooth', 440, 880, 0.08, this.delay);
        break;
      case 'enemyShoot': this._tone(t, 0.25, 'square', 700 * r, 200, 0.06); break;
      case 'windup': this._tone(t, 0.35, 'sawtooth', 80, 160, 0.08); break;
      case 'slam': this._tone(t, 0.5, 'sine', 70, 25, 1.0); this._noise(t, 0.4, 'lowpass', 900, 60, 0.7); break;
      case 'beacon':
        [261.6, 329.6, 392, 523.3, 659.3].forEach((f, i) => this._tone(t + i * 0.09, 2.2, 'triangle', f, f, 0.1, this.delay, 0.02));
        this._noise(t, 1.5, 'lowpass', 300, 3000, 0.3);
        break;
      case 'trial': [196, 233, 294].forEach((f, i) => this._tone(t + i * 0.15, 0.9, 'sawtooth', f, f, 0.08, this.delay, 0.02)); break;
      case 'roar': this._tone(t, 1.4, 'sawtooth', 110, 45, 0.4); this._noise(t, 1.2, 'bandpass', 500, 150, 0.6, 1); break;
      case 'victory': [392, 523, 659, 784, 1046].forEach((f, i) => this._tone(t + i * 0.18, 1.6, 'triangle', f, f, 0.12, this.delay, 0.02)); break;
      case 'charge': this._tone(t, 0.32, 'triangle', 220, 880, 0.12); this._tone(t + 0.05, 0.3, 'sine', 440, 1320, 0.06, this.delay); break;
      case 'ui': this._tone(t, 0.06, 'sine', 1200, 1000, 0.08); break;
    }
  }

  // Generative score: slow pad chord progression + pulse that rises with combat intensity.
  startMusic() {
    const c = this.ctx;
    const padFilter = c.createBiquadFilter(); padFilter.type = 'lowpass'; padFilter.frequency.value = 900; padFilter.Q.value = 0.5;
    padFilter.connect(this.music);
    const lfo = c.createOscillator(); lfo.frequency.value = 0.07;
    const lfoG = c.createGain(); lfoG.gain.value = 400; lfo.connect(lfoG); lfoG.connect(padFilter.frequency); lfo.start();
    this.padFilter = padFilter;
    let step = 0;
    const barLen = 6.4;
    const schedule = () => {
      if (!this.ctx) return;
      const t = c.currentTime + 0.1;
      const M = Audio.MOODS[this.mood], chords = M.chords;
      const ch = chords[step % chords.length];
      ch.forEach((f, i) => {
        for (const det of [-6, 6]) {
          const o = c.createOscillator(); o.type = i === 0 ? 'triangle' : 'sawtooth';
          o.frequency.value = f; o.detune.value = det;
          const g = c.createGain();
          g.gain.setValueAtTime(0.0001, t);
          g.gain.linearRampToValueAtTime(i === 0 ? 0.09 : 0.035, t + 1.8);
          g.gain.linearRampToValueAtTime(0.0001, t + barLen + 1.5);
          o.connect(g); g.connect(padFilter); o.start(t); o.stop(t + barLen + 1.6);
        }
      });
      // combat pulse: kick + hat on 8ths, gain from combat intensity
      const ci = this.combat;
      if (ci > 0.05) {
        const beat = barLen / 16;
        for (let b = 0; b < 16; b++) {
          const bt = t + b * beat;
          if (b % 4 === 0 || (ci > 0.6 && b % 8 === 6)) this._tone(bt, 0.3, 'sine', 110, 38, 0.5 * ci, this.music);
          if (b % 2 === 1) this._noise(bt, 0.04, 'highpass', 8000, 6000, 0.12 * ci, 0.7, this.music);
          if (b % 4 === 2 && ci > 0.3) this._tone(bt, 0.18, 'square', ch[0] * 2, ch[0] * 2, 0.04 * ci, this.music);
        }
      }
      // sparse arpeggio sparkle
      for (let k = 0; k < 3; k++) {
        if (Math.random() < 0.6) {
          const f = ch[1 + Math.floor(Math.random() * 3)] * M.sparkle;
          this._tone(t + Math.random() * barLen, 1.2, 'sine', f, f, 0.03, this.delay, 0.01);
        }
      }
      step++;
      this.musicTimer = setTimeout(schedule, barLen * 1000);
    };
    schedule();
  }
}
