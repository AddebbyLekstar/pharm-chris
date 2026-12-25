/**
 * Warm Lagos Afrobeats-Lofi / Highlife background soundtrack synthesized in real time
 * via Web Audio API. Zero external asset dependencies, starts cleanly on first user
 * interaction, and grooves gently while you run Pharm Chris Chemist.
 */

class LagosMusicEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private timer: number | null = null;
  private step = 0;
  public playing = false;
  public muted = false;

  // 16-step warm Afrobeats chord progression (Fmaj7 -> Em7 -> Dm7 -> Cmaj7)
  private readonly chords: number[][] = [
    [174.61, 220.0, 261.63, 329.63], // Fmaj7
    [164.81, 196.0, 246.94, 293.66], // Em7
    [146.83, 174.61, 220.0, 261.63], // Dm7
    [130.81, 164.81, 196.0, 246.94], // Cmaj7
  ];

  // Classic Lagos 3-3-2 / Afrobeats rimshot & kick pattern (16 steps)
  private readonly kickSteps = new Set([0, 6, 8, 14]);
  private readonly rimSteps = new Set([3, 6, 11, 14]);
  private readonly shakerSteps = new Set([0, 2, 4, 6, 8, 10, 12, 14]);

  public start(): void {
    if (this.playing || typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    try {
      if (!this.ctx) {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : 0.22;
        this.masterGain.connect(this.ctx.destination);
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      this.playing = true;
      // 102 BPM -> 16th note = 147ms
      this.timer = window.setInterval(() => this.playStep(), 147);
    } catch {
      this.playing = false;
    }
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.22, this.ctx.currentTime, 0.08);
    }
    if (!this.playing && !this.muted) this.start();
    return this.muted;
  }

  public stop(): void {
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
    this.playing = false;
  }

  private playStep(): void {
    if (!this.ctx || !this.masterGain || this.muted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const barStep = this.step % 16;
    const chordIdx = Math.floor(this.step / 16) % this.chords.length;
    const chord = this.chords[chordIdx];

    // 1. Warm Rhodes Electric Piano pad on beat 1 & gentle syncopated stab on step 10
    if (barStep === 0 || barStep === 10) {
      const dur = barStep === 0 ? 1.45 : 0.65;
      const vol = barStep === 0 ? 0.065 : 0.038;
      for (const freq of chord) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(vol, now + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0008, now + dur);
        osc.connect(g);
        g.connect(this.masterGain);
        osc.start(now);
        osc.stop(now + dur + 0.02);
      }
    }

    // 2. Warm Afrobeats Log-Drum / Sub Bass on steps 0, 6, 12
    if (barStep === 0 || barStep === 6 || barStep === 12) {
      const root = chord[0] * 0.5;
      const bass = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      bass.type = 'triangle';
      bass.frequency.setValueAtTime(root * 1.04, now);
      bass.frequency.exponentialRampToValueAtTime(root, now + 0.08);
      g.gain.setValueAtTime(0.18, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      bass.connect(g);
      g.connect(this.masterGain);
      bass.start(now);
      bass.stop(now + 0.36);
    }

    // 3. Soft Afrobeats Kick
    if (this.kickSteps.has(barStep)) {
      const kick = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      kick.type = 'sine';
      kick.frequency.setValueAtTime(118, now);
      kick.frequency.exponentialRampToValueAtTime(42, now + 0.09);
      g.gain.setValueAtTime(0.24, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      kick.connect(g);
      g.connect(this.masterGain);
      kick.start(now);
      kick.stop(now + 0.16);
    }

    // 4. Crisp Rimshot Clave
    if (this.rimSteps.has(barStep)) {
      const rim = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      rim.type = 'triangle';
      rim.frequency.setValueAtTime(760, now);
      rim.frequency.exponentialRampToValueAtTime(310, now + 0.032);
      g.gain.setValueAtTime(0.09, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
      rim.connect(g);
      g.connect(this.masterGain);
      rim.start(now);
      rim.stop(now + 0.05);
    }

    // 5. Soft Highlife Guitar / Kalimba Pluck melody
    if (barStep === 4 || barStep === 9 || barStep === 14) {
      const note = chord[(barStep + chordIdx) % chord.length] * 2;
      const pluck = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      pluck.type = 'sine';
      pluck.frequency.setValueAtTime(note, now);
      g.gain.setValueAtTime(0.045, now);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.28);
      pluck.connect(g);
      g.connect(this.masterGain);
      pluck.start(now);
      pluck.stop(now + 0.3);
    }

    // 6. Subtle Shaker Tick
    if (this.shakerSteps.has(barStep)) {
      const sh = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      sh.type = 'square';
      sh.frequency.setValueAtTime(4200 + (barStep % 4) * 350, now);
      g.gain.setValueAtTime(0.012, now);
      g.gain.exponentialRampToValueAtTime(0.0005, now + 0.024);
      sh.connect(g);
      g.connect(this.masterGain);
      sh.start(now);
      sh.stop(now + 0.03);
    }

    this.step = (this.step + 1) % 64;
  }
}

export const lagosMusic = new LagosMusicEngine();
