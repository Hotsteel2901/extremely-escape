import { SurfaceType } from '../core/EventBus';

export class FoleySynth {
  private ctx: AudioContext;
  private dest: GainNode;
  private noiseBuffer: AudioBuffer;

  constructor(ctx: AudioContext, dest: GainNode) {
    this.ctx = ctx;
    this.dest = dest;

    // Reusable 1.5s white noise buffer for transient/foley shaping
    const len = Math.floor(ctx.sampleRate * 1.5);
    this.noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
  }

  private createOutputNode(position?: [number, number, number], volume = 1): AudioNode {
    const gain = this.ctx.createGain();
    gain.gain.value = volume;

    if (position) {
      const panner = this.ctx.createPanner();
      panner.panningModel = 'HRTF';
      panner.distanceModel = 'inverse';
      panner.refDistance = 2.2;
      panner.maxDistance = 32;
      panner.rolloffFactor = 1.35;
      panner.positionX.value = position[0];
      panner.positionY.value = position[1];
      panner.positionZ.value = position[2];
      gain.connect(panner);
      panner.connect(this.dest);
    } else {
      gain.connect(this.dest);
    }
    return gain;
  }

  playFootstep(surface: SurfaceType, volume: number, position?: [number, number, number]): void {
    const now = this.ctx.currentTime;
    const out = this.createOutputNode(position, volume * 0.65);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();

    let freq = 650;
    let q = 1.2;
    let dur = 0.085;
    if (surface === 'tile') {
      freq = 1350 + Math.random() * 220;
      q = 1.8;
      dur = 0.065;
    } else if (surface === 'metal') {
      freq = 2100 + Math.random() * 400;
      q = 4.2;
      dur = 0.11;
    } else if (surface === 'water') {
      freq = 1800 + Math.random() * 500;
      q = 0.8;
      dur = 0.13;
    } else if (surface === 'wood') {
      freq = 440 + Math.random() * 90;
      q = 2.0;
      dur = 0.09;
    } else if (surface === 'gravel') {
      freq = 2400 + Math.random() * 600;
      q = 0.9;
      dur = 0.11;
    } else {
      freq = 780 + Math.random() * 140;
      q = 1.3;
    }

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freq, now);
    filter.Q.value = q;

    env.gain.setValueAtTime(0.001, now);
    env.gain.linearRampToValueAtTime(0.75, now + 0.008);
    env.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(filter);
    filter.connect(env);
    env.connect(out);
    src.start(now, Math.random() * 0.8, dur + 0.02);

    // Heel low thump
    const thump = this.ctx.createOscillator();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(surface === 'metal' ? 190 : 96, now);
    thump.frequency.exponentialRampToValueAtTime(42, now + 0.06);
    const tg = this.ctx.createGain();
    tg.gain.setValueAtTime(0.32, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    thump.connect(tg);
    tg.connect(out);
    thump.start(now);
    thump.stop(now + 0.07);
  }

  playThunder(volume = 0.5): void {
    const now = this.ctx.currentTime;
    const out = this.createOutputNode(undefined, volume);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(145, now);
    lp.frequency.exponentialRampToValueAtTime(48, now + 2.8);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.001, now);
    env.gain.linearRampToValueAtTime(0.7, now + 0.18);
    env.gain.exponentialRampToValueAtTime(0.25, now + 1.1);
    env.gain.exponentialRampToValueAtTime(0.001, now + 3.0);

    src.connect(lp);
    lp.connect(env);
    env.connect(out);
    src.start(now);
    src.stop(now + 3.1);
  }

  playSfx(id: string, position?: [number, number, number], volume = 1, pitch = 1): void {
    const now = this.ctx.currentTime;
    const out = this.createOutputNode(position, volume);

    switch (id) {
      case 'radio_squelch':
        this.playRadioSquelch(now, out);
        break;
      case 'flashlight':
        this.playClick(now, out, 1950 * pitch, 0.025, 0.35);
        break;
      case 'door_open':
        this.playDoorCreak(now, out, 280, 420);
        break;
      case 'door_close':
        this.playBluntThud(now, out, 120, 0.48);
        break;
      case 'door_locked':
        this.playClick(now, out, 380, 0.05, 0.45);
        this.playClick(now + 0.075, out, 310, 0.05, 0.38);
        break;
      case 'breaker_trip':
        this.playBluntThud(now, out, 180, 0.65);
        this.playTone(now + 0.02, out, 320, 72, 0.28, 'sawtooth', 0.2);
        break;
      case 'lockpick_tick':
        this.playClick(now, out, 2600 * pitch, 0.022, 0.32);
        break;
      case 'lockpick_unlock':
        this.playClick(now, out, 1800, 0.04, 0.45);
        this.playClick(now + 0.08, out, 2400, 0.05, 0.5);
        break;
      case 'circuit_connect':
        this.playTone(now, out, 620 * pitch, 880 * pitch, 0.09, 'sine', 0.22);
        break;
      case 'circuit_spark':
        this.playNoiseBurst(now, out, 3400, 1.4, 0.14, 0.5);
        this.playTone(now, out, 140, 65, 0.15, 'sawtooth', 0.25);
        break;
      case 'keypad_beep':
        this.playTone(now, out, 1180 * pitch, 1180 * pitch, 0.06, 'sine', 0.22);
        break;
      case 'keypad_error':
        this.playTone(now, out, 280, 260, 0.14, 'sawtooth', 0.26);
        this.playTone(now + 0.16, out, 220, 200, 0.18, 'sawtooth', 0.26);
        break;
      case 'keypad_success':
        this.playTone(now, out, 880, 880, 0.08, 'sine', 0.24);
        this.playTone(now + 0.09, out, 1320, 1320, 0.14, 'sine', 0.26);
        break;
      case 'cctv_alert':
        this.playTone(now, out, 980, 1420, 0.14, 'square', 0.22);
        break;
      case 'bottle_break':
        this.playNoiseBurst(now, out, 4800, 0.8, 0.28, 0.72);
        this.playClick(now + 0.03, out, 3600, 0.05, 0.45);
        this.playClick(now + 0.08, out, 4900, 0.04, 0.35);
        break;
      case 'melee_swing':
        this.playNoiseBurst(now, out, 520, 1.5, 0.14, 0.36);
        break;
      case 'melee_hit':
        this.playBluntThud(now, out, 140, 0.78);
        this.playNoiseBurst(now, out, 900, 1.2, 0.09, 0.45);
        break;
      case 'parry_clang':
        this.playTone(now, out, 1780, 1220, 0.24, 'triangle', 0.38);
        this.playTone(now, out, 2640, 2100, 0.18, 'sine', 0.26);
        break;
      case 'takedown':
        this.playNoiseBurst(now, out, 420, 1.2, 0.22, 0.4);
        this.playBluntThud(now + 0.24, out, 88, 0.65);
        break;
      case 'pickup':
        this.playTone(now, out, 520, 740, 0.08, 'triangle', 0.2);
        break;
      case 'paper':
        this.playNoiseBurst(now, out, 2800, 1.0, 0.12, 0.22);
        break;
      case 'craft':
        this.playNoiseBurst(now, out, 1600, 1.4, 0.16, 0.25);
        this.playTone(now + 0.1, out, 660, 990, 0.12, 'triangle', 0.2);
        break;
      case 'bandage':
        this.playNoiseBurst(now, out, 1900, 0.9, 0.32, 0.24);
        break;
      case 'checkpoint':
        this.playTone(now, out, 440, 440, 0.14, 'sine', 0.18);
        this.playTone(now + 0.12, out, 659.25, 659.25, 0.28, 'sine', 0.22);
        break;
      case 'phone_open':
        this.playTone(now, out, 740, 1020, 0.06, 'sine', 0.16);
        break;
      case 'heartbeat':
        this.playBluntThud(now, out, 64, 0.45);
        this.playBluntThud(now + 0.16, out, 52, 0.3);
        break;
      case 'van_rumble':
        this.playTone(now, out, 48, 56, 2.2, 'sawtooth', 0.14);
        break;
      case 'spray_hiss':
        this.playNoiseBurst(now, out, 4200, 1.1, 0.42, 0.58);
        break;
      case 'extinguisher_blast':
        this.playNoiseBurst(now, out, 1850, 0.65, 0.95, 0.82);
        this.playTone(now, out, 160, 92, 0.7, 'sawtooth', 0.18);
        break;
      case 'stun_zap':
        this.playNoiseBurst(now, out, 3800, 1.6, 0.24, 0.62);
        this.playTone(now, out, 110, 88, 0.26, 'sawtooth', 0.36);
        this.playTone(now + 0.04, out, 220, 190, 0.2, 'square', 0.22);
        break;
      case 'phone_ring':
        for (let r = 0; r < 2; r++) {
          const base = now + r * 0.42;
          this.playTone(base, out, 1320, 1320, 0.14, 'triangle', 0.34);
          this.playTone(base + 0.03, out, 1680, 1680, 0.12, 'sine', 0.24);
          this.playTone(base + 0.17, out, 1320, 1320, 0.14, 'triangle', 0.32);
        }
        break;
      case 'tea_pour':
        this.playNoiseBurst(now, out, 1400, 2.2, 0.32, 0.24);
        this.playTone(now, out, 380, 520, 0.28, 'sine', 0.12);
        break;
      case 'signal_lock':
        this.playTone(now, out, 660, 660, 0.09, 'sine', 0.22);
        this.playTone(now + 0.11, out, 990, 990, 0.09, 'sine', 0.24);
        this.playTone(now + 0.22, out, 1320, 1320, 0.26, 'sine', 0.28);
        break;
      case 'blackout_boom':
        this.playBluntThud(now, out, 140, 0.95);
        this.playTone(now, out, 280, 28, 1.35, 'sawtooth', 0.36);
        this.playNoiseBurst(now + 0.05, out, 2200, 1.0, 0.45, 0.55);
        break;
      case 'wire_cut':
        this.playClick(now, out, 2900, 0.045, 0.65);
        this.playNoiseBurst(now + 0.02, out, 4200, 2.2, 0.09, 0.42);
        break;
      case 'fire_ignite':
        this.playNoiseBurst(now, out, 900, 0.7, 0.9, 0.65);
        this.playTone(now + 0.15, out, 880, 1180, 0.35, 'square', 0.22);
        this.playTone(now + 0.55, out, 880, 1180, 0.35, 'square', 0.22);
        break;
      case 'gunshot_warning':
        this.playNoiseBurst(now, out, 1400, 0.55, 0.26, 0.92);
        this.playBluntThud(now, out, 180, 0.8);
        break;
      case 'boat_engine':
        this.playTone(now, out, 62, 96, 1.6, 'sawtooth', 0.22);
        this.playNoiseBurst(now, out, 480, 1.0, 1.5, 0.25);
        break;
      default:
        this.playClick(now, out, 900, 0.03, 0.25);
    }
  }

  /** Authentic radio squelch + bandpass static + subtle encrypted cadence (avoids artificial TTS voice) */
  private playRadioSquelch(now: number, out: AudioNode): void {
    // PTT open click + static burst
    this.playTone(now, out, 1520, 1280, 0.035, 'square', 0.16);
    this.playNoiseBurst(now + 0.02, out, 2100, 2.8, 0.18, 0.26);
    // Muted radio transmission cadence pulses
    this.playNoiseBurst(now + 0.24, out, 1450, 3.6, 0.12, 0.12);
    this.playNoiseBurst(now + 0.42, out, 1680, 3.4, 0.15, 0.11);
    // PTT close roger-beep + tail squelch
    this.playTone(now + 0.62, out, 1080, 860, 0.045, 'square', 0.14);
    this.playNoiseBurst(now + 0.66, out, 2500, 2.2, 0.08, 0.22);
  }

  private playDoorCreak(now: number, out: AudioNode, f1: number, f2: number): void {
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(f1, now);
    osc.frequency.exponentialRampToValueAtTime(f2, now + 0.16);
    osc.frequency.exponentialRampToValueAtTime(f1 * 0.82, now + 0.32);

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 680;
    bp.Q.value = 6;

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.001, now);
    env.gain.linearRampToValueAtTime(0.22, now + 0.04);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.34);

    osc.connect(bp);
    bp.connect(env);
    env.connect(out);
    osc.start(now);
    osc.stop(now + 0.36);
  }

  private playClick(now: number, out: AudioNode, freq: number, dur: number, amp: number): void {
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.35, now + dur);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(amp, now);
    env.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc.connect(env);
    env.connect(out);
    osc.start(now);
    osc.stop(now + dur + 0.01);
  }

  private playBluntThud(now: number, out: AudioNode, startFreq: number, amp: number): void {
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.15);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(amp, now);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    osc.connect(env);
    env.connect(out);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  private playTone(
    now: number,
    out: AudioNode,
    f1: number,
    f2: number,
    dur: number,
    type: OscillatorType,
    amp: number,
  ): void {
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(f1, now);
    if (f1 !== f2) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f2), now + dur);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.001, now);
    env.gain.linearRampToValueAtTime(amp, now + 0.008);
    env.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc.connect(env);
    env.connect(out);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  private playNoiseBurst(
    now: number,
    out: AudioNode,
    freq: number,
    q: number,
    dur: number,
    amp: number,
  ): void {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    filter.Q.value = q;

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.001, now);
    env.gain.linearRampToValueAtTime(amp, now + 0.01);
    env.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(filter);
    filter.connect(env);
    env.connect(out);
    src.start(now, Math.random() * 0.5, dur + 0.03);
  }
}
