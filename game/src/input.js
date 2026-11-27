// AURORA RUN — input.js
// Keyboard + mouse drag + touch (joystick kiri + throttle kanan, hanya pointer kasar).
// Output: { throttle (stateful 0..1), bankTarget, pitchTarget } tiap frame.
import { clamp } from './math.js';

export class Input {
  constructor(doc, canvas, callbacks) {
    this.doc = doc;
    this.cb = callbacks || {};
    this.keys = new Set();
    this.throttle = 0;
    this.dragBank = 0; this.dragPitch = 0;
    this.joyBank = 0; this.joyPitch = 0;
    this.dragging = false;
    this._dragStart = null;
    this._joyId = null; this._joyStart = null;
    this._thrId = null;
    this._bindKeyboard();
    this._bindMouse(canvas);
    this._bindTouch();
  }

  _bindKeyboard() {
    const down = (e) => {
      if (e.repeat) return;
      this.keys.add(e.code);
      if (e.code === 'KeyC' && this.cb.onCamera) this.cb.onCamera();
      if (e.code === 'KeyM' && this.cb.onMute) this.cb.onMute();
      if ((e.code === 'Escape' || e.code === 'KeyP') && this.cb.onPause) this.cb.onPause();
      if (e.code === 'Enter' && this.cb.onConfirm) this.cb.onConfirm();
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    };
    const up = (e) => this.keys.delete(e.code);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', () => this.keys.clear());
  }

  _bindMouse(canvas) {
    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse') return;
      this.dragging = true;
      this._dragStart = { x: e.clientX, y: e.clientY };
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!this.dragging || !this._dragStart) return;
      const dx = (e.clientX - this._dragStart.x) / 220;
      const dy = (e.clientY - this._dragStart.y) / 220;
      this.dragBank = clamp(dx, -1, 1) * 1.1;
      this.dragPitch = clamp(-dy, -1, 1) * 0.45;
    });
    const end = () => { this.dragging = false; this.dragBank = 0; this.dragPitch = 0; };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
  }

  _bindTouch() {
    const joy = this.doc.getElementById('joy');
    const knob = this.doc.getElementById('joy-knob');
    const thr = this.doc.getElementById('thr');
    const fill = this.doc.getElementById('thr-fill');
    if (!joy || !thr) return;
    const joyRect = () => joy.getBoundingClientRect();
    joy.addEventListener('pointerdown', (e) => {
      this._joyId = e.pointerId; this._joyStart = { x: e.clientX, y: e.clientY };
      joy.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    joy.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this._joyId || !this._joyStart) return;
      const r = joyRect();
      const dx = clamp((e.clientX - (r.left + r.width / 2)) / (r.width / 2), -1, 1);
      const dy = clamp((e.clientY - (r.top + r.height / 2)) / (r.height / 2), -1, 1);
      this.joyBank = dx * 1.1;
      this.joyPitch = -dy * 0.45;
      knob.style.transform = `translate(calc(-50% + ${dx * 34}px), calc(-50% + ${dy * 34}px))`;
    });
    const joyEnd = (e) => {
      if (e.pointerId !== this._joyId) return;
      this._joyId = null; this.joyBank = 0; this.joyPitch = 0;
      knob.style.transform = 'translate(-50%, -50%)';
    };
    joy.addEventListener('pointerup', joyEnd);
    joy.addEventListener('pointercancel', joyEnd);
    const setThr = (e) => {
      const r = thr.getBoundingClientRect();
      const f = clamp(1 - (e.clientY - r.top) / r.height, 0, 1);
      this.throttle = f;
      fill.style.height = (f * 100) + '%';
    };
    thr.addEventListener('pointerdown', (e) => { this._thrId = e.pointerId; thr.setPointerCapture(e.pointerId); setThr(e); });
    thr.addEventListener('pointermove', (e) => { if (e.pointerId === this._thrId) setThr(e); });
    thr.addEventListener('pointerup', () => { this._thrId = null; });
    thr.addEventListener('pointercancel', () => { this._thrId = null; });
  }

  // Dipanggil tiap frame: throttle stateful (W/S atau slider), bank/pitch dari
  // keyboard + drag mouse + joystick (dijumlah, dibatasi).
  read(dt) {
    if (this.keys.has('KeyW') || this.keys.has('Equal')) this.throttle = clamp(this.throttle + dt * 0.55, 0, 1);
    if (this.keys.has('KeyS') || this.keys.has('Minus')) this.throttle = clamp(this.throttle - dt * 0.55, 0, 1);
    if (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.keys.has('Space')) this.throttle = 1;
    let bank = 0; let pitch = 0;
    if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) bank -= 1.0;
    if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) bank += 1.0;
    if (this.keys.has('ArrowUp')) pitch += 0.38;
    if (this.keys.has('ArrowDown')) pitch -= 0.30;
    bank += this.dragBank + this.joyBank;
    pitch += this.dragPitch + this.joyPitch;
    return {
      throttle: this.throttle,
      bankTarget: clamp(bank, -1.15, 1.15),
      pitchTarget: clamp(pitch, -0.5, 0.5),
    };
  }

  reset() {
    this.throttle = 0;
    this.dragBank = 0; this.dragPitch = 0; this.joyBank = 0; this.joyPitch = 0;
  }
}
