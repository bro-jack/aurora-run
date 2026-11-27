// AURORA RUN — audio.js
// Semua suara disintesis WebAudio (tanpa file, tanpa lagu komersial):
// mesin jet + angin (SFX) dan musik dramatis original (pad minor + bass pulse,
// intensitas naik saat bahaya/final). Musik mulai setelah interaksi pertama.
const NOTE = { A2: 110.0, B2: 123.47, C3: 130.81, D3: 146.83, E3: 164.81, F2: 87.31, G2: 98.0, A3: 220.0, C4: 261.63, E4: 329.63, G3: 196.0, F3: 174.61 };
// Progresi pad: Am - F - C - G (minor dramatis, original).
const CHORDS = [
  [NOTE.A2, NOTE.C3, NOTE.E3, NOTE.A3],
  [NOTE.F2, NOTE.A2, NOTE.C3, NOTE.F3],
  [NOTE.C3, NOTE.E3, NOTE.G3, NOTE.C4],
  [NOTE.G2, NOTE.B2, NOTE.D3, NOTE.G3],
];
const BPM = 100;
const BEAT = 60 / BPM;

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.musicOn = true;
    this.intensity = 0.25; // 0 tenang .. 1 final/bahaya
    this._engine = null;
    this._wind = null;
    this._musicTimer = null;
    this._nextNote = 0;
    this._chordIdx = 0;
    this._beatInBar = 0;
  }

  // Dipanggil dari gesture pertama (klik LAUNCH / tombol apa pun).
  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return true;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
    } catch (e) { return false; }
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    this.master.connect(this.ctx.destination);
    this._startEngine();
    this._startWind();
    this._startMusic();
    return true;
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.8;
  }

  setMusicOn(on) { this.musicOn = on; }

  setIntensity(v) { this.intensity = Math.max(0, Math.min(1, v)); }

  _noiseBuffer(seconds = 2) {
    const buf = this.ctx.createBuffer(1, this.ctx.sampleRate * seconds, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i += 1) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  _startEngine() {
    const ctx = this.ctx;
    const g = ctx.createGain(); g.gain.value = 0;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 320; lp.Q.value = 1.2;
    const o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 52;
    const o2 = ctx.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = 78.5;
    o1.connect(lp); o2.connect(lp); lp.connect(g); g.connect(this.master);
    o1.start(); o2.start();
    this._engine = { g, lp, o1, o2 };
  }

  _startWind() {
    const ctx = this.ctx;
    const src = ctx.createBufferSource(); src.buffer = this._noiseBuffer(3); src.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 700; bp.Q.value = 0.6;
    const g = ctx.createGain(); g.gain.value = 0;
    src.connect(bp); bp.connect(g); g.connect(this.master);
    src.start();
    this._wind = { g, bp };
  }

  // Update kontinu dari state terbang (dipanggil tiap frame).
  updateFlight({ throttle, speed }) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (this._engine) {
      const base = 40 + throttle * 55 + speed * 0.25;
      this._engine.o1.frequency.setTargetAtTime(base, t, 0.1);
      this._engine.o2.frequency.setTargetAtTime(base * 1.5 + 1.5, t, 0.1);
      this._engine.lp.frequency.setTargetAtTime(240 + throttle * 900, t, 0.15);
      this._engine.g.gain.setTargetAtTime(0.05 + throttle * 0.11, t, 0.1);
    }
    if (this._wind) {
      this._wind.g.gain.setTargetAtTime(Math.min(0.16, speed * 0.0011), t, 0.2);
      this._wind.bp.frequency.setTargetAtTime(500 + speed * 6, t, 0.2);
    }
  }

  _blip(freq, dur, type = 'sine', gain = 0.25, when = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const o = this.ctx.createOscillator(); o.type = type; o.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + dur + 0.05);
  }

  ring() { this._blip(880, 0.35, 'sine', 0.3); this._blip(1318.5, 0.5, 'sine', 0.22, 0.09); }
  deadCenter() { this._blip(1046.5, 0.3, 'sine', 0.3); this._blip(1568, 0.4, 'sine', 0.25, 0.07); this._blip(2093, 0.55, 'sine', 0.2, 0.14); }
  click() { this._blip(660, 0.08, 'square', 0.08); }
  warn() { this._blip(440, 0.18, 'square', 0.12); this._blip(415, 0.18, 'square', 0.12, 0.2); }

  win() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this._blip(f, 0.7, 'triangle', 0.28, i * 0.13));
  }

  crash() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource(); src.buffer = this._noiseBuffer(1);
    const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.5, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.8);
    src.connect(lp); lp.connect(g); g.connect(this.master);
    src.start(t); src.stop(t + 0.9);
    this._blip(55, 0.7, 'sine', 0.5);
  }

  // --- Musik dramatis: scheduler chord pad + bass pulse, intensitas naik ---
  _startMusic() {
    this._nextNote = this.ctx.currentTime + 0.1;
    this._musicTimer = setInterval(() => this._scheduleMusic(), 90);
  }

  _padChord(freqs, when, dur) {
    const ctx = this.ctx;
    const cutoff = 500 + this.intensity * 2200;
    for (const f of freqs) {
      for (const det of [-4, 4]) {
        const o = ctx.createOscillator(); o.type = 'sawtooth';
        o.frequency.value = f; o.detune.value = det;
        const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = cutoff;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, when);
        g.gain.linearRampToValueAtTime(0.035, when + dur * 0.3);
        g.gain.setValueAtTime(0.035, when + dur * 0.7);
        g.gain.linearRampToValueAtTime(0, when + dur);
        o.connect(lp); lp.connect(g); g.connect(this.master);
        o.start(when); o.stop(when + dur + 0.05);
      }
    }
  }

  _bass(freq, when, dur) {
    const ctx = this.ctx;
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(0.16, when + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    o.connect(g); g.connect(this.master);
    o.start(when); o.stop(when + dur + 0.05);
  }

  _scheduleMusic() {
    if (!this.ctx || !this.musicOn || this.muted) return;
    const ahead = this.ctx.currentTime + 0.35;
    while (this._nextNote < ahead) {
      const when = this._nextNote;
      // Pad: satu chord per 4 beat (1 bar).
      if (this._beatInBar === 0) {
        this._padChord(CHORDS[this._chordIdx], when, BEAT * 4);
        this._chordIdx = (this._chordIdx + 1) % CHORDS.length;
      }
      // Bass pulse tiap beat; saat intensitas tinggi, tiap setengah beat.
      const root = CHORDS[this._chordIdx][0] / 2;
      this._bass(root, when, BEAT * 0.9);
      if (this.intensity > 0.6 && this._beatInBar % 2 === 1) this._bass(root * 2, when + BEAT / 2, BEAT * 0.4);
      this._nextNote += BEAT;
      this._beatInBar = (this._beatInBar + 1) % 4;
    }
  }

  // Nilai hitungan untuk verifikasi (VM tanpa audio output): state mesin musik.
  debugState() {
    return {
      ctx: !!this.ctx,
      state: this.ctx ? this.ctx.state : 'none',
      muted: this.muted,
      musicOn: this.musicOn,
      intensity: this.intensity,
      chordIdx: this._chordIdx,
      bpm: BPM,
      chords: CHORDS.length,
    };
  }
}
