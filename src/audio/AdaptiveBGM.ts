import { AlertLevel } from '../core/EventBus';

/**
 * 4-stem adaptive generative stealth soundtrack for Act 1 ("铁窗暗涌"):
 * - Stem 1: Dark ambient brooding drone & low string pad
 * - Stem 2: Southeast Asian dark pentatonic/Phrygian plucked motif
 * - Stem 3: Suspicion/Search analog sub-bass pulse + metallic clock tick
 * - Stem 4: Lockdown chase industrial percussion + rapid heartbeat sub
 */
export class AdaptiveBGM {
  private ctx: AudioContext;
  private dest: GainNode;
  private droneGain: GainNode;
  private motifGain: GainNode;
  private pulseGain: GainNode;
  private combatGain: GainNode;

  private alertLevel: AlertLevel = 'relaxed';
  private mode: 'menu' | 'intro' | 'gameplay' | 'captured' = 'menu';
  private actTheme = 1;

  private stepTimer = 0;
  private stepIndex = 0;
  private barCount = 0;

  // Act 1: D Phrygian; Act 2: E Phrygian Cat-Pool; Act 3: C Phrygian Cavern; Act 4/5: G Phrygian Storm & Dawn Chase
  private readonly scaleAct1 = [146.83, 155.56, 174.61, 220.0, 233.08, 293.66, 311.13, 349.23, 440.0];
  private readonly scaleAct2 = [164.81, 174.61, 196.0, 246.94, 261.63, 329.63, 349.23, 392.0, 493.88];
  private readonly scaleAct3 = [130.81, 138.59, 155.56, 196.0, 207.65, 261.63, 277.18, 311.13, 392.0];
  private readonly scaleAct45 = [196.0, 207.65, 233.08, 293.66, 311.13, 392.0, 415.3, 466.16, 587.33];
  private readonly motifAct1 = [0, -1, 3, -1, 1, -1, 4, 3, -1, 5, -1, 3, 1, -1, 0, -1];
  private readonly motifAct2 = [0, 3, -1, 5, 1, -1, 4, 3, 0, -1, 6, 5, 3, -1, 1, 0];
  private readonly motifAct3 = [0, -1, -1, 1, -1, 4, -1, 3, 0, -1, 1, -1, -1, 3, 1, -1];
  private readonly motifAct45 = [0, 0, 3, 1, 5, 3, 4, 1, 0, 5, 6, 5, 4, 3, 1, 0];
  private readonly bassPattern = [0, -1, 0, -1, 1, -1, 0, -1];

  constructor(ctx: AudioContext, dest: GainNode) {
    this.ctx = ctx;
    this.dest = dest;

    this.droneGain = ctx.createGain();
    this.motifGain = ctx.createGain();
    this.pulseGain = ctx.createGain();
    this.combatGain = ctx.createGain();

    this.droneGain.gain.value = 0.24;
    this.motifGain.gain.value = 0.16;
    this.pulseGain.gain.value = 0.001;
    this.combatGain.gain.value = 0.001;

    this.droneGain.connect(dest);
    this.motifGain.connect(dest);
    this.pulseGain.connect(dest);
    this.combatGain.connect(dest);

    this.startDrone();
  }

  private startDrone(): void {
    const freqs = [36.71, 73.42, 110.0]; // D1, D2, A2
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 210;
    filter.Q.value = 1.4;
    filter.connect(this.droneGain);

    // Slow LFO breathing on the drone filter
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 0.085;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 75;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    lfo.start();

    freqs.forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      osc.type = idx === 0 ? 'sine' : 'sawtooth';
      osc.frequency.value = f;
      osc.detune.value = idx === 1 ? -6 : idx === 2 ? 5 : 0;
      const g = this.ctx.createGain();
      g.gain.value = idx === 0 ? 0.55 : 0.16;
      osc.connect(g);
      g.connect(filter);
      osc.start();
    });
  }

  setMode(mode: 'menu' | 'intro' | 'gameplay' | 'captured'): void {
    this.mode = mode;
    this.updateStemMix();
  }

  setActTheme(act: number): void {
    this.actTheme = act;
  }

  setAlertLevel(level: AlertLevel): void {
    if (this.alertLevel === level) return;
    this.alertLevel = level;
    this.updateStemMix();
  }

  private updateStemMix(): void {
    const now = this.ctx.currentTime;
    let drone = 0.26;
    let motif = 0.18;
    let pulse = 0.001;
    let combat = 0.001;

    if (this.mode === 'menu') {
      drone = 0.28;
      motif = 0.2;
      pulse = 0.05;
    } else if (this.mode === 'intro') {
      drone = 0.34;
      motif = 0.15;
      pulse = 0.1;
    } else if (this.mode === 'captured') {
      drone = 0.36;
      motif = 0.04;
      pulse = 0.16;
      combat = 0.08;
    } else {
      switch (this.alertLevel) {
        case 'relaxed':
          drone = 0.24;
          motif = 0.19;
          pulse = 0.001;
          combat = 0.001;
          break;
        case 'suspicious':
          drone = 0.28;
          motif = 0.14;
          pulse = 0.24;
          combat = 0.001;
          break;
        case 'searching':
          drone = 0.32;
          motif = 0.08;
          pulse = 0.36;
          combat = 0.15;
          break;
        case 'lockdown':
          drone = 0.34;
          motif = 0.05;
          pulse = 0.42;
          combat = 0.45;
          break;
      }
    }

    this.droneGain.gain.setTargetAtTime(drone, now, 0.55);
    this.motifGain.gain.setTargetAtTime(motif, now, 0.55);
    this.pulseGain.gain.setTargetAtTime(pulse, now, 0.35);
    this.combatGain.gain.setTargetAtTime(combat, now, 0.25);
  }

  update(dt: number): void {
    // Tempo increases under Act 5 live breakout or lockdown (92 -> 128 BPM)
    const bpm = this.actTheme === 5 ? 126 : this.alertLevel === 'lockdown' ? 124 : this.alertLevel === 'searching' ? 110 : this.actTheme === 4 ? 102 : 92;
    const eighthDur = 60 / bpm / 2;

    this.stepTimer += dt;
    while (this.stepTimer >= eighthDur) {
      this.stepTimer -= eighthDur;
      this.triggerStep(this.stepIndex);
      this.stepIndex = (this.stepIndex + 1) % 16;
      if (this.stepIndex === 0) this.barCount++;
    }
  }

  private triggerStep(step: number): void {
    const now = this.ctx.currentTime;

    // Stem 2: Act-specific dark motif
    if (this.motifGain.gain.value > 0.02) {
      const scale = this.actTheme >= 4 ? this.scaleAct45 : this.actTheme === 3 ? this.scaleAct3 : this.actTheme === 2 ? this.scaleAct2 : this.scaleAct1;
      const pattern = this.actTheme >= 4 ? this.motifAct45 : this.actTheme === 3 ? this.motifAct3 : this.actTheme === 2 ? this.motifAct2 : this.motifAct1;
      const noteIdx = pattern[step];
      if (noteIdx >= 0 && (this.actTheme >= 4 || this.actTheme === 2 || this.barCount % 2 === 0 || step % 4 === 0)) {
        const freq = scale[noteIdx] * (this.barCount % 4 === 3 && step > 8 ? 0.5 : 1);
        this.playPluck(freq, now, this.actTheme >= 4 ? 0.28 : this.actTheme === 3 ? 0.62 : this.actTheme === 2 ? 0.34 : 0.48);
      }
    }

    // Stem 3: Tension bass pulse + industrial metallic tick
    if (this.pulseGain.gain.value > 0.015) {
      const bassNote = this.bassPattern[step % 8];
      if (bassNote >= 0) {
        const f =
          this.actTheme === 3
            ? bassNote === 0
              ? 32.7
              : 34.65
            : this.actTheme === 2
              ? bassNote === 0
                ? 41.2
                : 43.65
              : bassNote === 0
                ? 55.0
                : 58.27;
        this.playSubPulse(f, now);
      }
      if (step % 2 === 1) {
        this.playMetalTick(now, step % 4 === 3 ? 0.16 : 0.08);
      }
    }

    // Stem 4: High-alert percussion & heartbeat
    if (this.combatGain.gain.value > 0.015) {
      if (step % 4 === 0 || step === 10 || step === 14) {
        this.playIndustrialKick(now, step % 4 === 0 ? 0.55 : 0.35);
      }
      if (step === 4 || step === 12) {
        this.playMetallicSlam(now);
      }
    }
  }

  private playPluck(freq: number, time: number, dur: number): void {
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);

    const harmonic = this.ctx.createOscillator();
    harmonic.type = 'sine';
    harmonic.frequency.setValueAtTime(freq * 2.01, time);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(freq * 5, time);
    filter.frequency.exponentialRampToValueAtTime(Math.max(180, freq * 1.1), time + dur);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.001, time);
    env.gain.linearRampToValueAtTime(0.24, time + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0008, time + dur);

    osc.connect(filter);
    harmonic.connect(filter);
    filter.connect(env);
    env.connect(this.motifGain);

    osc.start(time);
    harmonic.start(time);
    osc.stop(time + dur + 0.03);
    harmonic.stop(time + dur + 0.03);
  }

  private playSubPulse(freq: number, time: number): void {
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(220, time);
    filter.frequency.exponentialRampToValueAtTime(75, time + 0.24);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.001, time);
    env.gain.linearRampToValueAtTime(0.32, time + 0.015);
    env.gain.exponentialRampToValueAtTime(0.001, time + 0.28);

    osc.connect(filter);
    filter.connect(env);
    env.connect(this.pulseGain);
    osc.start(time);
    osc.stop(time + 0.3);
  }

  private playMetalTick(time: number, amp: number): void {
    const osc = this.ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1480 + Math.random() * 240, time);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 2600;
    filter.Q.value = 5;

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(amp, time);
    env.gain.exponentialRampToValueAtTime(0.001, time + 0.045);

    osc.connect(filter);
    filter.connect(env);
    env.connect(this.pulseGain);
    osc.start(time);
    osc.stop(time + 0.055);
  }

  private playIndustrialKick(time: number, amp: number): void {
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(118, time);
    osc.frequency.exponentialRampToValueAtTime(34, time + 0.16);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(amp, time);
    env.gain.exponentialRampToValueAtTime(0.001, time + 0.22);

    osc.connect(env);
    env.connect(this.combatGain);
    osc.start(time);
    osc.stop(time + 0.24);
  }

  private playMetallicSlam(time: number): void {
    const len = Math.floor(this.ctx.sampleRate * 0.14);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.28));
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 920;
    bp.Q.value = 2.4;
    const g = this.ctx.createGain();
    g.gain.value = 0.28;
    src.connect(bp);
    bp.connect(g);
    g.connect(this.combatGain);
    src.start(time);
  }
}
