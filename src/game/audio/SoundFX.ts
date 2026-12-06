// Процедурные звуки через WebAudio (без внешних файлов). Можно отключить.
export class SoundFX {
  enabled = true;
  private ctx?: AudioContext;
  private lastHit = 0;

  private ensure(): AudioContext | undefined {
    if (!this.enabled) return undefined;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return undefined;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  private tone(f: number, d: number, type: OscillatorType, v: number, to?: number): void {
    const c = this.ensure();
    if (!c) return;
    const t = c.currentTime;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + d);
    g.gain.setValueAtTime(v, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g);
    g.connect(c.destination);
    o.start(t);
    o.stop(t + d);
  }

  hit(): void {
    const now = performance.now();
    if (now - this.lastHit < 60) return;
    this.lastHit = now;
    this.tone(160 + Math.random() * 60, 0.07, 'square', 0.04, 90);
  }
  breakBlock(): void { this.tone(220, 0.14, 'sawtooth', 0.05, 60); }
  pickup(): void { this.tone(660, 0.06, 'triangle', 0.04, 990); }
  coin(): void { this.tone(880, 0.08, 'square', 0.04); setTimeout(() => this.tone(1320, 0.1, 'square', 0.04), 70); }
  error(): void { this.tone(120, 0.16, 'sawtooth', 0.05); }
}
