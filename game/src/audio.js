// Tiny WebAudio synth: engine hum, ring chime, warning beeps, impacts.
export class SoundBank {
  constructor() { this.ctx = null; this.muted = false; this.engine = null; }
  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const osc = this.ctx.createOscillator(), gain = this.ctx.createGain(), filter = this.ctx.createBiquadFilter();
    osc.type = 'sawtooth'; osc.frequency.value = 82;
    filter.type = 'lowpass'; filter.frequency.value = 420;
    gain.gain.value = 0;
    osc.connect(filter).connect(gain).connect(this.ctx.destination);
    osc.start();
    this.engine = { osc, gain, filter };
  }
  setEngine(speedRatio, flying) {
    if (!this.engine) return;
    const t = this.ctx.currentTime;
    this.engine.osc.frequency.setTargetAtTime(70 + speedRatio * 90, t, 0.1);
    this.engine.filter.frequency.setTargetAtTime(360 + speedRatio * 700, t, 0.1);
    this.engine.gain.gain.setTargetAtTime(this.muted || !flying ? 0 : 0.035, t, 0.15);
  }
  tone(freq, dur, type = 'sine', vol = 0.12, slideTo = null) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator(), gain = this.ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(t); osc.stop(t + dur + 0.02);
  }
  ring() { this.tone(880, 0.16, 'sine', 0.14); this.tone(1318, 0.24, 'sine', 0.1); }
  star() { this.tone(1568, 0.12, 'triangle', 0.12, 2093); }
  miss() { this.tone(220, 0.25, 'square', 0.05, 160); }
  warn() { this.tone(1180, 0.09, 'square', 0.045); }
  hit() { this.tone(140, 0.35, 'sawtooth', 0.16, 55); }
  shot() { this.tone(1500, 0.14, 'sawtooth', 0.05, 300); }
  fanfare() { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => this.tone(f, 0.3, 'triangle', 0.13), i * 130)); }
}
