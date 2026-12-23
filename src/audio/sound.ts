// Every sound is made on the spot with Web Audio: wood, brass, guns, a snare and a quiet room.
export class Sound {
  private ctx: AudioContext | null = null; private out!: GainNode; private room!: GainNode; private hiss!: AudioBuffer; private verb!: ConvolverNode;
  muted = localStorage.getItem('gg.muted') === '1';

  /** Browsers only allow sound after a press, so this is called from the first one. */
  wake(): void {
    if (this.ctx) { void this.ctx.resume(); return; }
    const c = (this.ctx = new AudioContext()), press = c.createDynamicsCompressor(); this.out = c.createGain(); this.out.gain.value = this.muted ? 0 : 0.9; this.out.connect(press).connect(c.destination);
    this.hiss = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = this.hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.verb = c.createConvolver(); const ir = c.createBuffer(2, c.sampleRate * 1.5, c.sampleRate); for (let k = 0; k < 2; k++) { const a = ir.getChannelData(k); for (let i = 0; i < a.length; i++) a[i] = (Math.random() * 2 - 1) * (1 - i / a.length) ** 3.6; } this.verb.buffer = ir; const wet = c.createGain(); wet.gain.value = 0.22; this.verb.connect(wet).connect(this.out);
    this.room = c.createGain(); this.room.gain.value = 0.5; this.room.connect(this.out); this.fire();
  }
  toggle(): boolean { this.muted = !this.muted; localStorage.setItem('gg.muted', this.muted ? '1' : '0'); if (this.ctx) this.out.gain.setTargetAtTime(this.muted ? 0 : 0.9, this.ctx.currentTime, 0.03); return this.muted; }

  private env(peak: number, dur: number, t: number, to: AudioNode[] = [this.out, this.verb]): GainNode { const g = this.ctx!.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); for (const n of to) g.connect(n); return g; }
  private noise(f: number, q: number, peak: number, dur: number, t: number, type: BiquadFilterType = 'bandpass', to?: AudioNode[]): BiquadFilterNode { const s = this.ctx!.createBufferSource(), b = this.ctx!.createBiquadFilter(); s.buffer = this.hiss; b.type = type; b.frequency.value = f; b.Q.value = q; s.connect(b).connect(this.env(peak, dur, t, to)); s.start(t, Math.random()); s.stop(t + dur + 0.05); return b; }
  private tone(f: number, peak: number, dur: number, t: number, type: OscillatorType = 'sine', end = f): void { const o = this.ctx!.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); if (end !== f) o.frequency.exponentialRampToValueAtTime(end, t + dur * 0.7); o.connect(this.env(peak, dur, t)); o.start(t); o.stop(t + dur + 0.05); }

  /** Weighted metal set down on wood. */
  place(k: number): void { if (!this.ctx) return; const t = this.ctx.currentTime, v = 0.93 + Math.random() * 0.14; this.tone(168 * v, 0.42 * k, 0.11, t, 'sine', 92); this.noise(1150 * v, 1.6, 0.36 * k, 0.05, t); this.noise(3400 * v, 5, 0.07 * k, 0.03, t); for (const [f, g] of [[2710, 0.02], [4130, 0.011]]) this.tone(f * v, g * k, 0.32, t); }
  lift(): void { if (!this.ctx) return; const t = this.ctx.currentTime; this.noise(2300, 2, 0.05, 0.05, t); this.tone(3100, 0.006, 0.2, t); }
  capture(gun: boolean): void {
    if (!this.ctx) return; const t = this.ctx.currentTime;
    if (gun) { this.tone(125, 1, 0.75, t, 'sine', 30); this.noise(2400, 0.4, 0.9, 0.09, t, 'lowpass'); this.noise(480, 0.5, 0.75, 0.95, t, 'lowpass').frequency.exponentialRampToValueAtTime(70, t + 0.8); this.tone(1900, 0.03, 0.7, t + 0.16); }
    else { this.tone(115, 0.7, 0.32, t, 'sine', 45); this.noise(750, 0.6, 0.5, 0.24, t, 'lowpass').frequency.exponentialRampToValueAtTime(130, t + 0.2); for (const f of [1870, 2930, 4390]) this.tone(f * (0.97 + Math.random() * 0.06), 0.022, 0.5, t + 0.01); }
  }
  no(): void { if (!this.ctx) return; const t = this.ctx.currentTime; this.tone(150, 0.16, 0.1, t, 'triangle', 110); }
  tap(): void { if (!this.ctx) return; const t = this.ctx.currentTime; this.noise(2600, 3, 0.1, 0.03, t); this.tone(520, 0.035, 0.05, t); }
  tick(): void { if (!this.ctx) return; const t = this.ctx.currentTime; this.noise(3800, 8, 0.22, 0.03, t); }
  private snare(t: number, k = 1): void { this.noise(2100, 0.5, 0.17 * k, 0.1, t, 'highpass'); this.tone(195, 0.12 * k, 0.07, t, 'triangle', 150); }
  /** Two sharp raps for check. */
  check(): void { if (!this.ctx) return; const t = this.ctx.currentTime + 0.05; this.snare(t, 1.2); this.snare(t + 0.11, 1.5); }
  private horn(f: number, t: number, dur: number, k = 1): void {
    const c = this.ctx!, lp = c.createBiquadFilter(), g = c.createGain(); lp.type = 'lowpass'; lp.Q.value = 0.8; lp.frequency.setValueAtTime(f * 1.4, t); lp.frequency.linearRampToValueAtTime(f * 5.5, t + 0.06); lp.frequency.linearRampToValueAtTime(f * 3, t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.13 * k, t + 0.035); g.gain.setValueAtTime(0.11 * k, t + dur * 0.75); g.gain.linearRampToValueAtTime(0, t + dur + 0.06); lp.connect(g); g.connect(this.out); g.connect(this.verb);
    for (const d of [-4, 4]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = d; o.connect(lp); o.start(t); o.stop(t + dur + 0.1); }
  }
  /** Snare roll in, as a match begins. */
  muster(): void { if (!this.ctx) return; const t = this.ctx.currentTime + 0.1; for (let i = 0; i < 14; i++) this.snare(t + i * 0.045, 0.25 + i * 0.05); this.snare(t + 0.72, 1.4); }
  /** An original bugle figure, on the notes a bugle can play. */
  victory(): void { if (!this.ctx) return; const t = this.ctx.currentTime + 0.9, G = 392, C = 523.25, E = 659.25, H = 783.99; for (const [f, at, d] of [[G, 0, 0.13], [C, 0.17, 0.13], [E, 0.34, 0.13], [C, 0.51, 0.13], [E, 0.68, 0.3], [H, 1.04, 0.95]]) this.horn(f, t + at, d); this.horn(C, t + 1.04, 0.95, 0.6); this.horn(E, t + 1.04, 0.95, 0.6); for (let i = 0; i < 20; i++) this.snare(t + 1.04 + i * 0.045, 0.7 - i * 0.03); }
  drawn(): void { if (!this.ctx) return; const t = this.ctx.currentTime + 0.4; this.horn(392, t, 0.45, 0.8); this.horn(523.25, t + 0.55, 0.9, 0.7); }

  /** A low fire in the grate and a clock on the wall. */
  private fire(): void {
    const c = this.ctx!, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.hiss; s.loop = true; f.type = 'lowpass'; f.frequency.value = 210; g.gain.value = 0.05; s.connect(f).connect(g).connect(this.room); s.start();
    const crack = () => { if (c.state === 'running' && !document.hidden) for (let i = 0, n = 1 + Math.floor(Math.random() * 3); i < n; i++) this.noise(1200 + Math.random() * 3400, 3, 0.015 + Math.random() * 0.045, 0.015 + Math.random() * 0.02, c.currentTime + Math.random() * 0.15, 'bandpass', [this.room]); setTimeout(crack, 200 + Math.random() * 1500); }; crack();
    let side = 0; setInterval(() => { if (c.state === 'running' && !document.hidden) this.noise(side++ % 2 ? 2100 : 2500, 12, 0.05, 0.03, c.currentTime, 'bandpass', [this.room]); }, 1000);
  }
}
