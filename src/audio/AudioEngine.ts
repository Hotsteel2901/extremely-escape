import * as THREE from 'three';
import { settingsStore } from '../core/Settings';
import { AdaptiveBGM } from './AdaptiveBGM';
import { FoleySynth } from './FoleySynth';
import { AlertLevel, SurfaceType } from '../core/EventBus';

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private ambienceGain: GainNode | null = null;

  private rainFilter: BiquadFilterNode | null = null;
  private rainGain: GainNode | null = null;
  private humGain: GainNode | null = null;
  private thunderTimer = 14;
  private indoors = true;
  private initialized = false;

  bgm: AdaptiveBGM | null = null;
  foley: FoleySynth | null = null;

  constructor() {
    settingsStore.subscribe(() => this.applyVolumes());
  }

  unlock(): void {
    if (!this.initialized) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      this.ctx = ctx;

      this.masterGain = ctx.createGain();
      this.bgmGain = ctx.createGain();
      this.sfxGain = ctx.createGain();
      this.ambienceGain = ctx.createGain();

      this.bgmGain.connect(this.masterGain);
      this.sfxGain.connect(this.masterGain);
      this.ambienceGain.connect(this.masterGain);
      this.masterGain.connect(ctx.destination);

      this.bgm = new AdaptiveBGM(ctx, this.bgmGain);
      this.foley = new FoleySynth(ctx, this.sfxGain);

      this.setupAmbience(ctx, this.ambienceGain);
      this.applyVolumes();
      this.initialized = true;
    }

    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  private setupAmbience(ctx: AudioContext, dest: GainNode): void {
    // Seamless 4-second filtered pink-ish rain noise buffer
    const sr = ctx.sampleRate;
    const len = sr * 4;
    const buffer = ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.045;
        b6 = white * 0.115926;
      }
    }

    const rainSrc = ctx.createBufferSource();
    rainSrc.buffer = buffer;
    rainSrc.loop = true;

    this.rainFilter = ctx.createBiquadFilter();
    this.rainFilter.type = 'lowpass';
    this.rainFilter.frequency.value = 520;
    this.rainFilter.Q.value = 0.7;

    this.rainGain = ctx.createGain();
    this.rainGain.gain.value = 0.32;

    rainSrc.connect(this.rainFilter);
    this.rainFilter.connect(this.rainGain);
    this.rainGain.connect(dest);
    rainSrc.start();

    // Subtle indoor electrical / fluorescent mains hum (50Hz + 100Hz)
    const humOsc1 = ctx.createOscillator();
    humOsc1.type = 'sine';
    humOsc1.frequency.value = 50;
    const humOsc2 = ctx.createOscillator();
    humOsc2.type = 'triangle';
    humOsc2.frequency.value = 100;

    const humFilter = ctx.createBiquadFilter();
    humFilter.type = 'bandpass';
    humFilter.frequency.value = 110;
    humFilter.Q.value = 2.0;

    this.humGain = ctx.createGain();
    this.humGain.gain.value = 0.025;

    humOsc1.connect(humFilter);
    humOsc2.connect(humFilter);
    humFilter.connect(this.humGain);
    this.humGain.connect(dest);
    humOsc1.start();
    humOsc2.start();
  }

  applyVolumes(): void {
    if (!this.ctx || !this.masterGain || !this.bgmGain || !this.sfxGain || !this.ambienceGain) return;
    const s = settingsStore.get();
    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(s.masterVolume, now, 0.05);
    this.bgmGain.gain.setTargetAtTime(s.bgmVolume, now, 0.05);
    this.sfxGain.gain.setTargetAtTime(s.sfxVolume, now, 0.05);
    this.ambienceGain.gain.setTargetAtTime(s.ambienceVolume, now, 0.05);
  }

  setIndoors(indoors: boolean): void {
    if (this.indoors === indoors || !this.ctx || !this.rainFilter || !this.rainGain || !this.humGain) return;
    this.indoors = indoors;
    const now = this.ctx.currentTime;
    // Real-time indoor acoustic occlusion for rain
    this.rainFilter.frequency.setTargetAtTime(indoors ? 520 : 5400, now, 0.35);
    this.rainGain.gain.setTargetAtTime(indoors ? 0.30 : 0.62, now, 0.35);
    this.humGain.gain.setTargetAtTime(indoors ? 0.028 : 0.004, now, 0.35);
  }

  setAlertLevel(level: AlertLevel): void {
    this.bgm?.setAlertLevel(level);
  }

  setBgmMode(mode: 'menu' | 'intro' | 'gameplay' | 'captured'): void {
    this.bgm?.setMode(mode);
  }

  setActTheme(act: number): void {
    this.bgm?.setActTheme(act);
  }

  update(dt: number, camera: THREE.Camera): void {
    if (!this.ctx || !this.initialized) return;

    // Update 3D HRTF AudioListener from camera transform
    const listener = this.ctx.listener;
    const pos = new THREE.Vector3();
    const fwd = new THREE.Vector3(0, 0, -1);
    const up = new THREE.Vector3(0, 1, 0);
    camera.getWorldPosition(pos);
    fwd.applyQuaternion(camera.quaternion).normalize();
    up.applyQuaternion(camera.quaternion).normalize();

    if (listener.positionX) {
      const t = this.ctx.currentTime;
      listener.positionX.setValueAtTime(pos.x, t);
      listener.positionY.setValueAtTime(pos.y, t);
      listener.positionZ.setValueAtTime(pos.z, t);
      listener.forwardX.setValueAtTime(fwd.x, t);
      listener.forwardY.setValueAtTime(fwd.y, t);
      listener.forwardZ.setValueAtTime(fwd.z, t);
      listener.upX.setValueAtTime(up.x, t);
      listener.upY.setValueAtTime(up.y, t);
      listener.upZ.setValueAtTime(up.z, t);
    }

    this.bgm?.update(dt);

    // Occasional distant tropical thunder rumble
    this.thunderTimer -= dt;
    if (this.thunderTimer <= 0) {
      this.thunderTimer = 18 + Math.random() * 24;
      this.foley?.playThunder(this.indoors ? 0.35 : 0.72);
    }
  }

  playFootstep(surface: SurfaceType, volume: number, position?: [number, number, number]): void {
    this.foley?.playFootstep(surface, volume, position);
  }

  playSfx(id: string, position?: [number, number, number], volume = 1, pitch = 1): void {
    this.foley?.playSfx(id, position, volume, pitch);
  }
}

export const audioEngine = new AudioEngine();
