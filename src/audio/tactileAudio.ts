import type { PieceSymbol } from 'chess.js';

export class TactileChessAudio {
  public enabled = true;
  private ctx: AudioContext | null = null;

  public ensureContext(): void {
    if (!this.enabled) return;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public playPickupSound(): void {
    if (!this.enabled) return;
    this.ensureContext();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(168, now);
    osc.frequency.exponentialRampToValueAtTime(295, now + 0.055);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.075, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  private triggerWoodImpact(timeOffset = 0, massFactor = 1.0, intensity = 1.0): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + timeOffset;

    // 1. Deep mahogany board resonance
    const bodyOsc = this.ctx.createOscillator();
    const bodyGain = this.ctx.createGain();
    const baseFreq = 138 / Math.pow(massFactor, 0.25) + (Math.random() - 0.5) * 8;
    bodyOsc.type = 'triangle';
    bodyOsc.frequency.setValueAtTime(baseFreq * 1.45, t);
    bodyOsc.frequency.exponentialRampToValueAtTime(baseFreq * 0.62, t + 0.13);

    bodyGain.gain.setValueAtTime(0.001, t);
    bodyGain.gain.linearRampToValueAtTime(0.32 * intensity, t + 0.005);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, t + 0.15);

    bodyOsc.connect(bodyGain);
    bodyGain.connect(this.ctx.destination);
    bodyOsc.start(t);
    bodyOsc.stop(t + 0.16);

    // 2. Boxwood / Ebony weighted piece knock
    const knockOsc = this.ctx.createOscillator();
    const knockGain = this.ctx.createGain();
    const knockFreq = 360 / Math.pow(massFactor, 0.2) + (Math.random() - 0.5) * 18;
    knockOsc.type = 'sine';
    knockOsc.frequency.setValueAtTime(knockFreq, t);
    knockOsc.frequency.exponentialRampToValueAtTime(140, t + 0.055);

    knockGain.gain.setValueAtTime(0.001, t);
    knockGain.gain.linearRampToValueAtTime(0.24 * intensity, t + 0.003);
    knockGain.gain.exponentialRampToValueAtTime(0.001, t + 0.065);

    knockOsc.connect(knockGain);
    knockGain.connect(this.ctx.destination);
    knockOsc.start(t);
    knockOsc.stop(t + 0.07);

    // 3. Crisp felt-on-lacquer transient click
    const bufferSize = Math.floor(this.ctx.sampleRate * 0.035);
    const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.25));
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1450, t);
    filter.Q.setValueAtTime(2.2, t);

    const noiseGain = this.ctx.createGain();
    noiseGain.gain.setValueAtTime(0.2 * intensity, t);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, t + 0.032);

    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(this.ctx.destination);
    noise.start(t);
  }

  public playMoveSound(pieceType: PieceSymbol = 'p'): void {
    if (!this.enabled) return;
    this.ensureContext();
    const massMap: Record<PieceSymbol, number> = {
      p: 0.85,
      n: 1.05,
      b: 1.05,
      r: 1.15,
      q: 1.28,
      k: 1.35,
    };
    const mass = massMap[pieceType] ?? 1.0;
    this.triggerWoodImpact(0, mass, 0.95);
    this.triggerWoodImpact(0.042, mass * 0.9, 0.2);
  }

  public playCaptureSound(pieceType: PieceSymbol = 'p'): void {
    if (!this.enabled) return;
    this.ensureContext();
    const massMap: Record<PieceSymbol, number> = {
      p: 0.95,
      n: 1.15,
      b: 1.15,
      r: 1.25,
      q: 1.35,
      k: 1.4,
    };
    const mass = massMap[pieceType] ?? 1.1;
    this.triggerWoodImpact(0, mass * 1.15, 1.22);
    this.triggerWoodImpact(0.095, 0.9, 0.45);
  }

  public playCastleSound(): void {
    if (!this.enabled) return;
    this.ensureContext();
    this.triggerWoodImpact(0, 1.3, 1.0);
    this.triggerWoodImpact(0.14, 1.15, 0.92);
  }

  public playCheckSound(): void {
    if (!this.enabled) return;
    this.ensureContext();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const freqs = [587.33, 880];
    freqs.forEach((f, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + idx * 0.06);

      gain.gain.setValueAtTime(0.001, now + idx * 0.06);
      gain.gain.linearRampToValueAtTime(0.085, now + idx * 0.06 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.06 + 0.36);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now + idx * 0.06);
      osc.stop(now + idx * 0.06 + 0.38);
    });
  }

  public playGameOverSound(playerWon = true): void {
    if (!this.enabled) return;
    this.ensureContext();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const notes = playerWon ? [440, 554.37, 659.25, 880] : [440, 415.3, 392.0, 349.23];
    notes.forEach((freq, i) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + i * 0.11);

      gain.gain.setValueAtTime(0.001, now + i * 0.11);
      gain.gain.linearRampToValueAtTime(0.1, now + i * 0.11 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.11 + 0.55);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now + i * 0.11);
      osc.stop(now + i * 0.11 + 0.58);
    });
  }

  public dispose(): void {
    if (this.ctx && this.ctx.state !== 'closed') {
      this.ctx.close().catch(() => {});
    }
    this.ctx = null;
  }
}
