import * as THREE from 'three';
import { eventBus } from '../core/EventBus';

interface IntroShot {
  start: number;
  end: number;
  fromPos: THREE.Vector3;
  toPos: THREE.Vector3;
  fromLook: THREE.Vector3;
  toLook: THREE.Vector3;
  title: string;
  caption: string;
  radioOnEnter?: { channel: string; speaker: string; text: string };
}

/**
 * Cinematic New-Game Opening Intro Animation:
 * Sweeps across the rainy compound razor-wire wall, watchtower searchlight,
 * glowing "金隅国际科技园" neon tower, then glides into dark Building B Room 204
 * right as Lin Che wakes up at 21:30 lights-out. Hold Space to skip!
 */
export class IntroSequence {
  private active = false;
  private elapsed = 0;
  private skipHold = 0;
  private lastShotIdx = -1;
  private readonly totalDuration = 16.5;

  private readonly shots: IntroShot[] = [
    {
      start: 0,
      end: 5.5,
      fromPos: new THREE.Vector3(-16.2, 6.4, 11.2),
      toPos: new THREE.Vector3(-19.2, 6.2, -3.5),
      fromLook: new THREE.Vector3(-29.5, 10.2, -2.0),
      toLook: new THREE.Vector3(-24.0, 10.5, -19.5),
      title: '入园第 21 天 · 金隅国际科技园',
      caption: '一纸“海外高薪自动化运维”合同，换来的是被没收的护照、焊死的铁窗与武装岗楼。',
    },
    {
      start: 5.5,
      end: 11.2,
      fromPos: new THREE.Vector3(-18.6, 6.2, -13.2),
      toPos: new THREE.Vector3(-11.4, 5.8, -10.8),
      fromLook: new THREE.Vector3(-10.4, 5.4, -8.0),
      toLook: new THREE.Vector3(-10.4, 5.4, -7.2),
      title: '21:30 · 热带雷暴将临',
      caption: '前弱电工程师林彻暗中忍耐二十一天，绘出园区弱电与安防脉络。今夜，是转卖进深山前的最后逃生窗口。',
      radioOnEnter: {
        channel: 'CH-1 安保内频',
        speaker: '值班队长',
        text: 'B栋全部落锁！明早五点转卖车队准时进园，204室和懂技术的全给我盯死！',
      },
    },
    {
      start: 11.2,
      end: 16.5,
      fromPos: new THREE.Vector3(-12.4, 4.75, -6.1),
      toPos: new THREE.Vector3(-11.4, 5.38, -5.8),
      fromLook: new THREE.Vector3(-10.4, 5.4, -8.0),
      toLook: new THREE.Vector3(-12.7, 4.4, -3.7),
      title: '第一幕 · 铁窗之下',
      caption: '走廊脚步刚刚远去，同屋难友陈明的床铺一片凌乱……先取回床沿藏匿的自制铁丝针与手绘图！',
    },
  ];

  private overlayEl: HTMLDivElement | null = null;
  private titleEl: HTMLDivElement | null = null;
  private captionEl: HTMLDivElement | null = null;
  private skipFillEl: HTMLDivElement | null = null;
  private onComplete?: () => void;

  start(uiRoot: HTMLElement, onComplete: () => void): void {
    this.stop();
    this.active = true;
    this.elapsed = 0;
    this.skipHold = 0;
    this.lastShotIdx = -1;
    this.onComplete = onComplete;

    eventBus.emit('audio:sfx', { id: 'van_rumble', volume: 0.55 });

    const el = document.createElement('div');
    el.className = 'intro-overlay';
    el.innerHTML = `
      <div class="letterbox">
        <div class="intro-meta">EXTREMELY ESCAPE // PROLOGUE</div>
        <div class="intro-meta">21:30 · SE BORDER COMPOUND</div>
      </div>
      <div class="intro-caption-wrap">
        <div class="intro-caption-title" id="intro-title"></div>
        <div class="intro-caption-text" id="intro-caption"></div>
      </div>
      <div class="letterbox">
        <div class="intro-meta">ACT I · 铁窗之下</div>
        <div class="skip-bar-box">
          <span>长按 [SPACE] 跳过片头</span>
          <div class="skip-track"><div class="skip-fill" id="intro-skip-fill"></div></div>
        </div>
      </div>
    `;
    uiRoot.appendChild(el);
    this.overlayEl = el;
    this.titleEl = el.querySelector('#intro-title');
    this.captionEl = el.querySelector('#intro-caption');
    this.skipFillEl = el.querySelector('#intro-skip-fill');
  }

  isActive(): boolean {
    return this.active;
  }

  stop(): void {
    this.active = false;
    this.overlayEl?.remove();
    this.overlayEl = null;
  }

  update(dt: number, camera: THREE.PerspectiveCamera, spaceHeld: boolean): void {
    if (!this.active) return;

    this.elapsed += dt;

    if (spaceHeld) {
      this.skipHold += dt;
      if (this.skipFillEl) {
        this.skipFillEl.style.width = `${Math.min(100, (this.skipHold / 0.85) * 100)}%`;
      }
      if (this.skipHold >= 0.85) {
        this.finish();
        return;
      }
    } else {
      this.skipHold = Math.max(0, this.skipHold - dt * 2.2);
      if (this.skipFillEl) {
        this.skipFillEl.style.width = `${Math.min(100, (this.skipHold / 0.85) * 100)}%`;
      }
    }

    if (this.elapsed >= this.totalDuration) {
      this.finish();
      return;
    }

    const idx = this.shots.findIndex((s) => this.elapsed >= s.start && this.elapsed < s.end);
    if (idx === -1) return;
    const shot = this.shots[idx];

    if (idx !== this.lastShotIdx) {
      this.lastShotIdx = idx;
      if (this.titleEl) this.titleEl.textContent = shot.title;
      if (this.captionEl) this.captionEl.textContent = shot.caption;
      if (shot.radioOnEnter) {
        eventBus.emit('audio:sfx', { id: 'radio_squelch', volume: 0.78 });
        eventBus.emit('ui:radio', { ...shot.radioOnEnter, duration: 5.2 });
      }
    }

    const rawT = (this.elapsed - shot.start) / (shot.end - shot.start);
    const t = rawT * rawT * (3 - 2 * rawT); // smoothstep easing

    camera.position.lerpVectors(shot.fromPos, shot.toPos, t);
    const look = new THREE.Vector3().lerpVectors(shot.fromLook, shot.toLook, t);
    camera.lookAt(look);
  }

  private finish(): void {
    const cb = this.onComplete;
    this.stop();
    cb?.();
  }
}
