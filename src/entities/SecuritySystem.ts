import * as THREE from 'three';
import { SharedBuiltWorld } from '../world/WorldTypes';
import { CollisionWorld } from '../world/CollisionWorld';
import { PlayerController } from './PlayerController';
import { GuardAI } from './GuardAI';
import { gameState } from '../core/GameState';
import { eventBus } from '../core/EventBus';
import { NavGraph } from '../world/NavGraph';

/**
 * SecuritySystem manages:
 * 1. Articulated CCTV camera pan-tilt sweeping, player detection, and 15-sec weak-current hijack freeze.
 * 2. Throttled 256×144 @ 6 FPS RenderTarget feed for the handheld Old Phone CCTV monitor!
 * 3. Electrical breaker toggles & water-puddle electric trap.
 */
export class SecuritySystem {
  readonly cctvWidth = 256;
  readonly cctvHeight = 144;
  private renderTarget: THREE.WebGLRenderTarget;
  private pixelBuffer: Uint8Array;
  private feedTimer = 0;
  private activeCamIndex = 0;
  private camDetectAccum = new Map<string, number>();

  constructor() {
    this.renderTarget = new THREE.WebGLRenderTarget(this.cctvWidth, this.cctvHeight, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      format: THREE.RGBAFormat,
    });
    this.pixelBuffer = new Uint8Array(this.cctvWidth * this.cctvHeight * 4);
  }

  cyclePhoneCamera(total = 2): void {
    this.activeCamIndex = (this.activeCamIndex + 1) % Math.max(1, total);
  }

  getActiveCameraIndex(): number {
    return this.activeCamIndex;
  }

  hijackAllBuildingBCameras(world: SharedBuiltWorld, duration = 15): void {
    for (const cam of world.cameras) {
      cam.hijackTimer = duration;
      gameState.hijackedCameras.add(cam.id);
    }
    if (world.act === 4) {
      gameState.flags.cameraHijackedAct4 = true;
    } else if (world.act === 3) {
      gameState.flags.cameraHijackedAct3 = true;
    } else if (world.act === 2) {
      gameState.flags.cameraHijackedAct2 = true;
    } else {
      gameState.flags.cameraHijacked = true;
    }
    gameState.rebuildObjectives();
    eventBus.emit('world:camera-hijacked', { id: `act${world.act}_cams`, duration });
    eventBus.emit('ui:toast', {
      text: `弱电劫持成功！本栋监控画面已循环冻结 ${duration} 秒，按 [Tab] 可在旧手机查看实时监控分屏`,
      kind: 'success',
    });
  }

  toggleBreaker(world: SharedBuiltWorld, collision: CollisionWorld, breakerId: string, guards: GuardAI[], nav: NavGraph, byGuard = false): void {
    const brk = world.breakers.get(breakerId);
    if (!brk) return;
    const nextPower = !brk.powered;
    brk.setPowered(nextPower);

    for (const lightId of brk.zoneLightIds) {
      const fl = world.lights.get(lightId);
      fl?.setPowered(nextPower);
      for (const sl of collision.stealthLights) {
        if (sl.id === lightId) sl.enabled = nextPower;
      }
    }

    eventBus.emit('audio:sfx', {
      id: 'breaker_trip',
      position: [brk.worldPos.x, brk.worldPos.y, brk.worldPos.z],
      volume: 0.9,
    });
    eventBus.emit('world:breaker', { id: breakerId, powered: nextPower });

    if (!nextPower && !byGuard) {
      gameState.flags.breakerTrippedOnce = true;
      eventBus.emit('ui:toast', { text: `已拉断「${brk.label}」，黑暗掩护生效并吸引保安排查！`, kind: 'info' });
      // Nearest guard on same floor comes to inspect and restore power!
      let nearest: GuardAI | null = null;
      let minD = Infinity;
      for (const g of guards) {
        if (g.knockedOut || Math.abs(g.position.y - brk.worldPos.y) > 2.4) continue;
        const d = g.position.distanceTo(brk.worldPos);
        if (d < minD) {
          minD = d;
          nearest = g;
        }
      }
      nearest?.alertToBreaker(breakerId, brk.worldPos, nav, collision);
    }
  }

  triggerWaterTrap(world: SharedBuiltWorld, guards: GuardAI[]): void {
    const trap = world.waterTrap;
    if (!trap.armed) {
      eventBus.emit('ui:toast', { text: '该处裸露线头已烧毁，无法再次通电', kind: 'warn' });
      return;
    }
    trap.armed = false;
    trap.activeTimer = 2.6;
    eventBus.emit('audio:sfx', {
      id: 'circuit_spark',
      position: [trap.puddleCenter.x, 0.3, trap.puddleCenter.z],
      volume: 1.0,
    });
    eventBus.emit('ui:toast', { text: '积水通电激活！高压电弧覆盖走廊水洼！', kind: 'info' });

    for (const g of guards) {
      if (g.knockedOut) continue;
      if (Math.abs(g.position.y - trap.puddleCenter.y) < 1.0 && g.position.distanceTo(trap.puddleCenter) <= trap.puddleRadius + 0.65) {
        g.stunByElectricity(5.5);
      }
    }
  }

  update(
    dt: number,
    world: SharedBuiltWorld,
    player: PlayerController,
    guards: GuardAI[],
    collision: CollisionWorld,
    nav: NavGraph,
  ): void {
    // 1. Update CCTV Cameras
    for (const cam of world.cameras) {
      cam.coneMat.uniforms.uTime.value += dt;

      if (cam.hijackTimer > 0) {
        cam.hijackTimer = Math.max(0, cam.hijackTimer - dt);
        cam.ledMat.color.setHex(0x38d9ff);
        cam.ledMat.emissive.setHex(0x38d9ff);
        cam.coneMat.uniforms.uColor.value.setHex(0x38d9ff);
        cam.coneMat.uniforms.uOpacity.value = 0.08;
        continue;
      }

      // Sweep pan-tilt head
      cam.phase += dt * cam.sweepSpeed;
      cam.head.rotation.y = cam.baseYaw + Math.sin(cam.phase) * cam.sweepAmp;
      cam.head.rotation.x = cam.pitchDown;

      // Detection test against player
      let detected = false;
      if (!gameState.hiding) {
        const camPos = new THREE.Vector3();
        cam.head.getWorldPosition(camPos);
        const camFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(cam.head.getWorldQuaternion(new THREE.Quaternion())).normalize();
        const target = player.getEyePosition();
        const toPlayer = new THREE.Vector3().subVectors(target, camPos);
        const dist = toPlayer.length();

        if (dist < 8.8 && camFwd.dot(toPlayer.clone().normalize()) > 0.72) {
          if (collision.hasLineOfSight(camPos, target)) {
            const disguiseEff = gameState.getDisguiseEffectiveness();
            // Worker uniform drastically slows CCTV flag unless holding contraband or standing right under bright light
            const gain = (1 - disguiseEff * 0.72) * (0.5 + gameState.lightExposure) * 75 * gameState.profile.visionMultiplier;
            const prev = this.camDetectAccum.get(cam.id) ?? 0;
            const next = Math.min(100, prev + gain * dt);
            this.camDetectAccum.set(cam.id, next);
            detected = next > 25;

            if (next >= 100) {
              this.camDetectAccum.set(cam.id, 30);
              eventBus.emit('audio:sfx', { id: 'cctv_alert', position: [camPos.x, camPos.y, camPos.z] });
              for (const g of guards) {
                g.alertByCamera(player.position, nav, collision);
              }
            }
          }
        }
      }

      if (!detected) {
        const prev = this.camDetectAccum.get(cam.id) ?? 0;
        this.camDetectAccum.set(cam.id, Math.max(0, prev - 35 * dt));
      }

      const accum = this.camDetectAccum.get(cam.id) ?? 0;
      const color = accum > 55 ? 0xff2b2b : accum > 20 ? 0xffa824 : 0x2cff7a;
      cam.ledMat.color.setHex(color);
      cam.ledMat.emissive.setHex(color);
      cam.coneMat.uniforms.uColor.value.setHex(accum > 20 ? 0xff3b30 : 0xff7052);
      cam.coneMat.uniforms.uOpacity.value = accum > 20 ? 0.22 : 0.11;
    }

    // 2. Update 1F Water Puddle Electric Trap
    const trap = world.waterTrap;
    if (trap.activeTimer > 0) {
      trap.activeTimer = Math.max(0, trap.activeTimer - dt);
      trap.sparkLight.intensity = 3.5 + Math.random() * 5.0;
      trap.puddleMat.emissive.setHex(0x40c8ff);
      trap.puddleMat.emissiveIntensity = 0.6 + Math.random() * 0.9;

      for (const g of guards) {
        if (!g.knockedOut && Math.abs(g.position.y - trap.puddleCenter.y) < 1.0 && g.position.distanceTo(trap.puddleCenter) <= trap.puddleRadius) {
          g.stunByElectricity(4.5);
        }
      }
      if (trap.activeTimer === 0) {
        trap.sparkLight.intensity = 0;
        trap.puddleMat.emissive.setHex(0x000000);
        trap.puddleMat.emissiveIntensity = 0;
      }
    }
  }

  /**
   * Renders live CCTV feed onto the Phone monitor canvas at strict 256×144 @ 6 FPS budget
   * with authentic green-monochrome CRT scanlines, grain, and camera telemetry!
   */
  renderPhoneFeed(
    dt: number,
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    world: SharedBuiltWorld,
    canvas: HTMLCanvasElement,
    playerViewmodel: THREE.Object3D,
  ): void {
    this.feedTimer += dt;
    if (this.feedTimer < 1 / 6) return; // Strict 6 FPS throttle!
    this.feedTimer = 0;

    const cam = world.cameras[this.activeCamIndex % world.cameras.length];
    if (!cam) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Hide player first-person arms during CCTV render
    const prevVis = playerViewmodel.visible;
    playerViewmodel.visible = false;

    const prevTarget = renderer.getRenderTarget();
    renderer.setRenderTarget(this.renderTarget);
    renderer.render(scene, cam.lensCam);
    renderer.readRenderTargetPixels(this.renderTarget, 0, 0, this.cctvWidth, this.cctvHeight, this.pixelBuffer);
    renderer.setRenderTarget(prevTarget);
    playerViewmodel.visible = prevVis;

    const imgData = ctx.createImageData(this.cctvWidth, this.cctvHeight);
    const dst = imgData.data;
    const src = this.pixelBuffer;

    // Flip Y from WebGL bottom-up pixels + apply cheap CCTV monochrome-green & CRT scanlines
    for (let y = 0; y < this.cctvHeight; y++) {
      const srcY = this.cctvHeight - 1 - y;
      const scanline = y % 2 === 0 ? 1.0 : 0.78;
      for (let x = 0; x < this.cctvWidth; x++) {
        const si = (srcY * this.cctvWidth + x) * 4;
        const di = (y * this.cctvWidth + x) * 4;
        const lum = (src[si] * 0.299 + src[si + 1] * 0.587 + src[si + 2] * 0.114) * scanline;
        const grain = (Math.random() - 0.5) * 18;
        const g = Math.max(0, Math.min(255, lum * 1.15 + 14 + grain));
        dst[di] = g * 0.52;
        dst[di + 1] = g;
        dst[di + 2] = g * 0.62;
        dst[di + 3] = 255;
      }
    }
    ctx.putImageData(imgData, 0, 0);

    // CCTV HUD overlay
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(0, 0, this.cctvWidth, 18);
    ctx.fillStyle = cam.hijackTimer > 0 ? '#5be8ff' : '#7cff9b';
    ctx.font = 'bold 10px monospace';
    ctx.fillText(`${cam.label}`, 6, 12);
    const status = cam.hijackTimer > 0 ? `LOOP ${cam.hijackTimer.toFixed(0)}s` : 'LIVE 6FPS';
    ctx.fillText(status, this.cctvWidth - 62, 12);
  }
}
