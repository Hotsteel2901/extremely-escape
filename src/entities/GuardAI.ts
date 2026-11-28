import * as THREE from 'three';
import { CharacterPose, NoirGuardRig } from '../assets/CharacterRig';
import { AlertLevel, eventBus } from '../core/EventBus';
import { gameState } from '../core/GameState';
import { CollisionWorld } from '../world/CollisionWorld';
import { NavGraph } from '../world/NavGraph';
import { PlayerController } from './PlayerController';

export class GuardAI {
  readonly id: string;
  readonly name: string;
  readonly rig: NoirGuardRig;
  readonly position = new THREE.Vector3();
  yaw = 0;

  state: AlertLevel = 'relaxed';
  suspicion = 0; // 0..100
  health = 100;
  knockedOut = false;
  hidden = false;

  private patrolPoints: THREE.Vector3[];
  private patrolIdx = 0;
  private waitTimer = 0;

  private path: THREE.Vector3[] = [];
  private pathIdx = 0;
  private pathTargetSnap = new THREE.Vector3(999, 999, 999);
  private repathTimer = 0;

  private investigateTarget: THREE.Vector3 | null = null;
  private investigateBreakerId: string | null = null;
  private soundLookTarget: THREE.Vector3 | null = null;
  private soundTurnTimer = 0;
  private searchTimer = 0;

  // Anti-stuck tracker
  private lastPosCheck = new THREE.Vector3();
  private stuckTimer = 0;
  private slideSign = 1;

  private attackTimer = 0;
  private attackWindup = 0;
  private staggerTimer = 0;
  private radioCooldown = 0;
  private stepAccum = 0;

  onRestoreBreaker?: (breakerId: string) => void;
  onOpenDoorNear?: (pos: THREE.Vector3) => void;

  constructor(
    id: string,
    name: string,
    patrolPoints: THREE.Vector3[],
    variant: 'patrol' | 'officer' | 'baoge' | 'boss_lei' = 'patrol',
  ) {
    this.id = id;
    this.name = name;
    this.patrolPoints = patrolPoints.map((p) => p.clone());
    this.rig = new NoirGuardRig(variant);
    if (this.patrolPoints.length > 0) {
      this.position.copy(this.patrolPoints[0]);
      this.lastPosCheck.copy(this.position);
    }
    this.rig.root.position.copy(this.position);
  }

  getEyePos(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(this.position.x, this.position.y + 1.56, this.position.z);
  }

  canBeTakenDownBy(player: PlayerController): boolean {
    if (this.knockedOut || this.state === 'lockdown') return false;
    const dist = this.position.distanceTo(player.position);
    if (dist > 1.85 || Math.abs(this.position.y - player.position.y) > 0.7) return false;
    const toPlayer = new THREE.Vector3().subVectors(player.position, this.position).setY(0).normalize();
    const guardFwd = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    return guardFwd.dot(toPlayer) < 0.25;
  }

  knockOutSilent(): void {
    this.knockedOut = true;
    this.state = 'relaxed';
    this.suspicion = 0;
    this.rig.setAlertIndicator(null);
    eventBus.emit('audio:sfx', { id: 'takedown', position: [this.position.x, this.position.y + 1, this.position.z] });
    eventBus.emit('ui:toast', { text: `已无声制服 ${this.name}（按 [F] 可拖拽藏匿避免被同伙发现）`, kind: 'success' });
  }

  stunByElectricity(duration = 5.0): void {
    if (this.knockedOut) return;
    this.staggerTimer = Math.max(this.staggerTimer, duration);
    this.attackWindup = 0;
    this.health -= 45;
    eventBus.emit('audio:sfx', { id: 'circuit_spark', position: [this.position.x, this.position.y + 1, this.position.z] });
    if (this.health <= 0) {
      this.knockedOut = true;
      this.state = 'relaxed';
      this.suspicion = 0;
      eventBus.emit('ui:toast', { text: `积水高压麻痹放倒了 ${this.name}！`, kind: 'success' });
    } else {
      eventBus.emit('ui:toast', { text: `${this.name} 遭到电击麻痹硬直！`, kind: 'success' });
    }
  }

  blindBySpray(duration = 5.5, reason = '辣椒水'): void {
    if (this.knockedOut) return;
    this.staggerTimer = Math.max(this.staggerTimer, duration);
    this.attackWindup = 0;
    this.suspicion = Math.max(0, this.suspicion - 35);
    if (this.state === 'lockdown') this.state = 'searching';
    eventBus.emit('ui:toast', { text: `${this.name} 被${reason}致盲咳嗽（${duration.toFixed(1)}秒硬直）！`, kind: 'success' });
  }

  stunByTaserSilent(): void {
    if (this.knockedOut) return;
    this.knockedOut = true;
    this.state = 'relaxed';
    this.suspicion = 0;
    this.rig.setAlertIndicator(null);
    eventBus.emit('audio:sfx', { id: 'stun_zap', position: [this.position.x, this.position.y + 1.1, this.position.z] });
    eventBus.emit('ui:toast', { text: `高压电击棍瞬间无声放倒了 ${this.name}！`, kind: 'success' });
  }

  fallAsleepFromSedative(): void {
    if (this.knockedOut) return;
    this.knockedOut = true;
    this.state = 'relaxed';
    this.suspicion = 0;
    this.rig.setAlertIndicator(null);
    eventBus.emit('audio:sfx', { id: 'takedown', position: [this.position.x, this.position.y + 1.0, this.position.z], volume: 0.65 });
    eventBus.emit('ui:subtitle', {
      speaker: this.name,
      text: '嘶……今天的茶怎么这么苦……头好晕……（轰然伏案昏睡）',
      duration: 4.8,
    });
    eventBus.emit('ui:toast', { text: `${this.name} 药效发作陷入昏睡！现在可以安全搜取黄卡与 SIM/电池`, kind: 'success' });
  }

  receiveMeleeHit(damage: number, fromPos: THREE.Vector3): void {
    if (this.knockedOut) return;
    this.health -= damage;
    this.staggerTimer = 0.78;
    this.attackWindup = 0;
    this.suspicion = 100;
    this.state = 'lockdown';
    this.investigateTarget = fromPos.clone();
    this.path = [];
    this.repathTimer = 0;
    this.searchTimer = 14;
    eventBus.emit('audio:sfx', { id: 'melee_hit', position: [this.position.x, this.position.y + 1.2, this.position.z] });

    if (this.health <= 0) {
      this.knockedOut = true;
      this.state = 'relaxed';
      this.suspicion = 0;
      this.rig.setAlertIndicator(null);
      eventBus.emit('ui:toast', { text: `已击倒 ${this.name}！`, kind: 'success' });
    }
  }

  /**
   * True 360° Directional Sound Localization ("听声辨位"):
   * - Accounts for floor difference & physical wall/door acoustic muffling
   * - Immediately snaps attention & turns toward sound origin
   * - Escalates smoothly from suspicious -> searching -> active sound tracking even behind walls!
   */
  hearNoise(pos: THREE.Vector3, radius: number, source: string, nav: NavGraph, collision?: CollisionWorld): void {
    if (this.knockedOut || this.staggerTimer > 0) return;

    const dy = Math.abs(this.position.y - pos.y);
    const sameFloor = dy < 2.2;
    const dist = this.position.distanceTo(pos);

    // Wall / closed-door acoustic occlusion (muffles to 68% radius, never completely deaf to sprints/glass!)
    const soundEye = new THREE.Vector3(pos.x, pos.y + 0.85, pos.z);
    const occluded = collision ? !collision.hasLineOfSight(this.getEyePos(), soundEye) : false;
    const wallFactor = occluded ? 0.68 : 1.0;
    const floorFactor = sameFloor ? 1.0 : 0.45;
    const effRadius = radius * gameState.profile.hearingMultiplier * floorFactor * wallFactor;

    if (dist > effRadius) return;

    const intensity = Math.max(0, 1 - dist / Math.max(0.1, effRadius));
    const isHighPriority = source === 'decoy' || source === 'intercom' || source === 'combat';
    const isVeryClose = dist < 4.5 && sameFloor;

    // Immediately orient head & body toward the sound source!
    this.waitTimer = 0;
    const fwd = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const toSound = new THREE.Vector3(pos.x - this.position.x, 0, pos.z - this.position.z);
    const toSoundLen = toSound.length();
    const facingSound = toSoundLen > 0.05 ? fwd.dot(toSound.multiplyScalar(1 / toSoundLen)) : 1;

    this.soundLookTarget = pos.clone();
    // Only trigger a brief snap-turn beat when newly alerted or surprised from behind/side (never stutter mid-chase!)
    if (this.state === 'relaxed' || (this.state !== 'lockdown' && facingSound < 0.35 && this.soundTurnTimer <= 0)) {
      this.soundTurnTimer = 0.22;
    }

    if (this.state === 'lockdown') {
      // During active lockdown: if LOS was lost (suspicion < 96), sound updates pursuit target immediately!
      if (this.suspicion < 96) {
        this.investigateTarget = pos.clone();
        if (this.repathTimer <= 0 || pos.distanceTo(this.pathTargetSnap) > 1.4) {
          this.setPathTo(pos, nav, collision);
        }
      }
      this.searchTimer = Math.max(this.searchTimer, 11.0);
      return;
    }

    this.investigateTarget = pos.clone();
    if (this.path.length === 0 || this.repathTimer <= 0 || pos.distanceTo(this.pathTargetSnap) > 1.35) {
      this.setPathTo(pos, nav, collision);
    }

    if (isHighPriority || isVeryClose || intensity > 0.48 || this.state === 'searching') {
      const prevState = this.state;
      this.state = 'searching';
      this.suspicion = Math.max(this.suspicion, isVeryClose ? 78 : 66);
      this.searchTimer = source === 'intercom' ? 12.0 : 11.0;

      if (prevState !== 'searching') {
        const line =
          source === 'intercom'
            ? '谁打的内线电话？吵死了，我去接一下。'
            : source === 'decoy'
              ? '什么东西碎了？！过去搜！'
              : source === 'door'
                ? '那边门响了！有人溜出来了！'
                : isVeryClose
                  ? '背后有脚步声！谁在那儿？！'
                  : '听见脚步声了，立刻过去排查！';
        this.emitRadio(line, isVeryClose || source === 'combat');
      }
    } else {
      // Moderate / distant sound: turn toward it, become suspicious, and walk over to check!
      const prevState = this.state;
      this.state = 'suspicious';
      this.suspicion = Math.min(92, Math.max(this.suspicion + 26 * intensity + 14, 38));
      this.searchTimer = 9.0;
      if (prevState === 'relaxed') {
        this.emitRadio(source === 'door' ? '刚才是门响吗？过去瞅一眼。' : '好像有动静……我过去看看。');
      } else if (this.suspicion >= 68) {
        this.state = 'searching';
      }
    }
  }

  alertToBreaker(breakerId: string, pos: THREE.Vector3, nav: NavGraph, collision?: CollisionWorld): void {
    if (this.knockedOut) return;
    if (Math.abs(this.position.y - pos.y) > 2.4) return;
    this.waitTimer = 0;
    this.investigateBreakerId = breakerId;
    this.investigateTarget = pos.clone();
    this.soundLookTarget = pos.clone();
    this.soundTurnTimer = 1.4;
    this.setPathTo(pos, nav, collision);
    this.searchTimer = 14;
    if (this.state === 'relaxed') {
      this.state = 'suspicious';
      this.suspicion = Math.max(this.suspicion, 38);
    }
    this.emitRadio(`${this.position.y > 2 ? '二楼' : '一楼'}走廊灯跳闸了，我去配电箱推上。`);
  }

  alertByCamera(pos: THREE.Vector3, nav: NavGraph, collision?: CollisionWorld): void {
    if (this.knockedOut) return;
    if (Math.abs(this.position.y - pos.y) > 2.5) return;
    this.waitTimer = 0;
    this.investigateTarget = pos.clone();
    this.setPathTo(pos, nav, collision);
    this.state = 'searching';
    this.suspicion = Math.max(this.suspicion, 82);
    this.searchTimer = 15;
    this.emitRadio('监控报警！走廊有黑影活动，立刻包抄排查！', true);
  }

  alertByRadioTeammate(playerPos: THREE.Vector3, nav: NavGraph, collision?: CollisionWorld): void {
    if (this.knockedOut || this.state === 'lockdown') return;
    if (Math.abs(this.position.y - playerPos.y) > 2.5) return;
    if (this.position.distanceTo(playerPos) > 18) return;
    this.waitTimer = 0;
    this.state = 'searching';
    this.suspicion = Math.max(this.suspicion, 78);
    this.investigateTarget = playerPos.clone();
    this.setPathTo(playerPos, nav, collision);
    this.searchTimer = 13;
  }

  private setPathTo(target: THREE.Vector3, nav: NavGraph, collision?: CollisionWorld): void {
    this.path = nav.findPath(this.position, target, collision);
    this.pathIdx = 0;
    this.pathTargetSnap.copy(target);
    this.repathTimer = 0.55;
  }

  private emitRadio(text: string, urgent = false): void {
    if (this.radioCooldown > 0 && !urgent) return;
    this.radioCooldown = urgent ? 3.5 : 8.5;
    eventBus.emit('audio:sfx', {
      id: 'radio_squelch',
      position: [this.position.x, this.position.y + 1.4, this.position.z],
      volume: 0.72,
    });
    eventBus.emit('ui:radio', {
      channel: 'CH-2 安保内频',
      speaker: this.name,
      text,
      duration: 4.2,
      urgent,
    });
  }

  update(
    dt: number,
    player: PlayerController,
    collision: CollisionWorld,
    nav: NavGraph,
    otherGuards: GuardAI[],
  ): void {
    this.radioCooldown = Math.max(0, this.radioCooldown - dt);
    this.repathTimer = Math.max(0, this.repathTimer - dt);

    if (this.knockedOut) {
      if (gameState.draggingBodyId === this.id) {
        const behind = player.position.clone().addScaledVector(player.getForward().setY(0).normalize(), -0.88);
        this.position.lerp(behind, Math.min(1, dt * 8));
        this.position.y = player.position.y;
      }
      this.rig.root.position.copy(this.position);
      this.rig.root.rotation.y = this.yaw;
      this.rig.update(dt, 'knocked_out', 0);
      return;
    }

    if (this.staggerTimer > 0) {
      this.staggerTimer -= dt;
      this.rig.root.position.copy(this.position);
      this.rig.root.rotation.y = this.yaw;
      this.rig.update(dt, 'stagger', 0);
      return;
    }

    // 1. Discover unconscious teammate
    for (const mate of otherGuards) {
      if (mate.id === this.id || !mate.knockedOut || mate.hidden) continue;
      const d = this.position.distanceTo(mate.position);
      if (d < 8.5 && Math.abs(this.position.y - mate.position.y) < 1.2) {
        if (collision.hasLineOfSight(this.getEyePos(), mate.position.clone().add(new THREE.Vector3(0, 0.4, 0)))) {
          if (this.state !== 'lockdown') {
            this.state = 'searching';
            this.suspicion = Math.max(this.suspicion, 82);
            this.investigateTarget = mate.position.clone();
            this.setPathTo(mate.position, nav, collision);
            this.searchTimer = 14;
            mate.hidden = true;
            this.emitRadio(`糟了！${mate.name}被人放倒在走廊！全楼戒备！`, true);
          }
        }
      }
    }

    // 2. Vision sensing against player
    const seesPlayer = this.evaluateVision(dt, player, collision, nav);

    // 3. State machine transitions
    let pose: CharacterPose = 'idle';
    let moveSpeed = 0;

    if (seesPlayer && this.suspicion >= 96) {
      if (this.state !== 'lockdown') {
        this.state = 'lockdown';
        const blown = gameState.disguiseBlownReason;
        this.emitRadio(
          blown ? `站住！这小子穿着工服还${blown}，抓活的！` : '抓到人了！就在我面前，别让他跑了！',
          true,
        );
        // Alert nearby same-floor teammates via radio to flank!
        for (const mate of otherGuards) {
          if (mate.id !== this.id) mate.alertByRadioTeammate(player.position, nav, collision);
        }
      }
      this.investigateTarget = player.position.clone();
      this.searchTimer = 12;
      this.soundLookTarget = null;
    } else if (!seesPlayer) {
      const decay = this.state === 'lockdown' ? 6.0 : 10.0;
      this.suspicion = Math.max(0, this.suspicion - decay * dt);
      if (this.state === 'lockdown' && this.searchTimer <= 0) {
        this.state = 'searching';
        this.searchTimer = 10;
        this.emitRadio('人跑丢了，搜查更衣柜和房间！');
      } else if ((this.state === 'searching' || this.state === 'suspicious') && this.searchTimer <= 0 && this.suspicion < 20) {
        this.state = 'relaxed';
        this.investigateTarget = null;
        this.investigateBreakerId = null;
        this.path = [];
      }
    }

    // 4. Locomotion & Combat Execution
    if (this.state === 'lockdown') {
      this.rig.setAlertIndicator(0xff2e2e);
      const dist = this.position.distanceTo(player.position);
      const sameFloor = Math.abs(this.position.y - player.position.y) < 1.15;
      this.searchTimer = Math.max(0, this.searchTimer - dt);

      if (seesPlayer && dist < 1.9 && sameFloor && !gameState.hiding) {
        // Close-quarters telegraphed baton strike (Right-Click Parry window!)
        this.facePoint(player.position, dt * 12);
        pose = 'attack';
        this.attackTimer -= dt;
        if (this.attackWindup > 0) {
          this.attackWindup -= dt;
          if (this.attackWindup <= 0) {
            this.resolveBatonStrike(player);
          }
        } else if (this.attackTimer <= 0) {
          this.attackWindup = 0.36;
          this.attackTimer = 1.2;
          eventBus.emit('audio:sfx', { id: 'melee_swing', position: [this.position.x, this.position.y + 1.3, this.position.z], pitch: 0.85 });
        }
      } else if (seesPlayer && sameFloor && !gameState.hiding && nav.hasClearWalkLine(this.position, player.position, collision)) {
        // DIRECT UNHINDERED PURSUIT: run straight at the player — zero A* backtracking or spinning!
        this.onOpenDoorNear?.(this.position);
        moveSpeed = this.moveToward(player.position, dt, 4.25, collision);
        pose = 'run';
        this.path = []; // Clear stale path so when LOS breaks we compute a fresh one immediately
      } else {
        // Player broke LOS, stepped behind furniture, or changed floor: follow backtrack-pruned A* path!
        const target = this.investigateTarget ?? player.position;
        if (
          this.path.length === 0 ||
          this.pathIdx >= this.path.length ||
          (this.repathTimer <= 0 && target.distanceTo(this.pathTargetSnap) > 1.4)
        ) {
          this.setPathTo(target, nav, collision);
        }
        this.onOpenDoorNear?.(this.position);
        moveSpeed = this.followPath(dt, 4.1, collision, nav, target);
        pose = moveSpeed > 0.2 ? 'run' : 'search';
      }
    } else if (this.state === 'suspicious' || this.state === 'searching') {
      this.rig.setAlertIndicator(this.state === 'searching' ? 0xff8c24 : 0xffd23f);
      this.searchTimer = Math.max(0, this.searchTimer - dt);

      if (this.soundTurnTimer > 0 && this.soundLookTarget) {
        // Brief crisp snap-turn toward exact sound origin ("听声辨位") before stepping out
        this.soundTurnTimer -= dt;
        this.facePoint(this.soundLookTarget, dt * 16);
        pose = 'search';
      } else if (this.investigateTarget) {
        const dist = this.position.distanceTo(this.investigateTarget);
        if (dist > 1.15) {
          if (
            this.path.length === 0 ||
            this.pathIdx >= this.path.length ||
            (this.repathTimer <= 0 && this.investigateTarget.distanceTo(this.pathTargetSnap) > 1.5)
          ) {
            this.setPathTo(this.investigateTarget, nav, collision);
          }
          this.onOpenDoorNear?.(this.position);
          const chaseSpd = this.state === 'searching' ? 3.05 : 2.15;
          moveSpeed = this.followPath(dt, chaseSpd, collision, nav, this.investigateTarget);
          pose = moveSpeed > 0.2 ? 'walk' : 'search';
        } else {
          // Arrived at sound / sighting origin!
          pose = 'search';
          if (this.soundLookTarget) {
            this.facePoint(this.soundLookTarget, dt * 6);
            this.soundLookTarget = null;
          }
          if (this.investigateBreakerId) {
            this.onRestoreBreaker?.(this.investigateBreakerId);
            this.investigateBreakerId = null;
            this.emitRadio('配电空开推上了，暂时没异常。');
            this.searchTimer = 2.0;
          }
        }
      } else {
        pose = 'search';
      }
    } else {
      // Relaxed patrol loop (uses NavGraph to cleanly exit rooms back onto patrol route!)
      this.rig.setAlertIndicator(null);
      if (this.waitTimer > 0) {
        this.waitTimer -= dt;
        pose = 'idle';
      } else if (this.patrolPoints.length > 0) {
        const wp = this.patrolPoints[this.patrolIdx];
        const dist = Math.hypot(wp.x - this.position.x, wp.z - this.position.z);
        if (dist < 0.7 && Math.abs(wp.y - this.position.y) < 1.0) {
          this.patrolIdx = (this.patrolIdx + 1) % this.patrolPoints.length;
          this.waitTimer = 1.8 + Math.random() * 1.6;
          this.path = [];
        } else {
          this.onOpenDoorNear?.(this.position);
          if (nav.hasClearWalkLine(this.position, wp, collision)) {
            moveSpeed = this.moveToward(wp, dt, 1.65, collision);
            this.path = [];
          } else {
            if (this.path.length === 0 || this.pathIdx >= this.path.length) {
              this.setPathTo(wp, nav, collision);
            }
            moveSpeed = this.followPath(dt, 1.65, collision, nav, wp);
          }
          pose = 'walk';
        }
      }
    }

    // 5. Anti-Stuck Guard Recovery: if guard intends to move but didn't displace, flip wall-slide & repath!
    if (moveSpeed > 0.5) {
      this.stuckTimer += dt;
      if (this.stuckTimer >= 0.45) {
        const moved = Math.hypot(this.position.x - this.lastPosCheck.x, this.position.z - this.lastPosCheck.z);
        this.lastPosCheck.copy(this.position);
        this.stuckTimer = 0;
        if (moved < 0.16) {
          this.slideSign *= -1;
          if (this.investigateTarget) {
            this.setPathTo(this.investigateTarget, nav, collision);
          }
        }
      }
    } else {
      this.stuckTimer = 0;
      this.lastPosCheck.copy(this.position);
    }

    // 6. Positional guard footsteps
    if (moveSpeed > 0.2) {
      this.stepAccum += moveSpeed * dt;
      const stepStride = pose === 'run' ? 1.45 : 1.25;
      if (this.stepAccum >= stepStride) {
        this.stepAccum = 0;
        eventBus.emit('audio:footstep', {
          surface: 'tile',
          volume: pose === 'run' ? 0.85 : 0.45,
          position: [this.position.x, this.position.y, this.position.z],
        });
      }
    }

    this.rig.root.position.copy(this.position);
    this.rig.root.rotation.y = this.yaw;
    this.rig.update(dt, pose, moveSpeed);
  }

  private evaluateVision(dt: number, player: PlayerController, collision: CollisionWorld, nav: NavGraph): boolean {
    if (gameState.hiding) return false;
    const eye = this.getEyePos();
    const target = player.getEyePosition();
    const toPlayer = new THREE.Vector3().subVectors(target, eye);
    const dist = toPlayer.length();
    const maxRange = 15.0 * gameState.profile.visionMultiplier;
    if (dist > maxRange || Math.abs(this.position.y - player.position.y) > 2.4) return false;

    const dir = toPlayer.clone().multiplyScalar(1 / Math.max(0.001, dist));
    const fwd = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const dot = fwd.dot(new THREE.Vector3(dir.x, 0, dir.z).normalize());
    // Wider peripheral awareness when already alerted or very close (<2.2m)!
    const fovCos = dist < 2.1 ? -0.1 : this.state === 'lockdown' ? 0.05 : this.state === 'searching' ? 0.25 : 0.42;
    if (dot < fovCos) return false;

    if (!collision.hasLineOfSight(eye, target)) return false;

    const distFactor = Math.pow(1 - dist / maxRange, 0.82);
    const lightFactor = 0.4 + gameState.lightExposure * 1.25;
    const crouchFactor = gameState.crouched ? 0.68 : 1.0;
    const disguiseEff = gameState.getDisguiseEffectiveness();

    let disguiseMult = 1.0;
    if (disguiseEff > 0) {
      disguiseMult = dist < 3.0 ? 0.65 : 1 - disguiseEff;
    } else if (gameState.disguise !== 'none' && gameState.disguiseBlownReason) {
      disguiseMult = 1.5;
    }

    const rate = 88 * distFactor * lightFactor * crouchFactor * disguiseMult * gameState.profile.visionMultiplier;
    this.suspicion = Math.min(100, this.suspicion + rate * dt);

    if (this.suspicion >= 30 && this.state === 'relaxed') {
      this.state = 'suspicious';
      this.waitTimer = 0;
      this.soundTurnTimer = 0;
      this.investigateTarget = player.position.clone();
      this.setPathTo(player.position, nav, collision);
      this.searchTimer = 8;
    } else if (this.suspicion >= 65 && this.state === 'suspicious') {
      this.state = 'searching';
      this.waitTimer = 0;
      this.soundTurnTimer = 0;
      this.investigateTarget = player.position.clone();
      this.setPathTo(player.position, nav, collision);
      this.searchTimer = 11;
    } else if (this.state === 'suspicious' || this.state === 'searching') {
      this.soundTurnTimer = 0;
      this.investigateTarget = player.position.clone();
      this.searchTimer = Math.max(this.searchTimer, 8);
    }

    return true;
  }

  private resolveBatonStrike(player: PlayerController): void {
    const dist = this.position.distanceTo(player.position);
    if (dist > 2.3) return;

    if (player.isPerfectParryWindow()) {
      this.staggerTimer = 1.65;
      eventBus.emit('audio:sfx', { id: 'parry_clang', position: [this.position.x, this.position.y + 1.3, this.position.z] });
      eventBus.emit('ui:toast', { text: '精准招架！安保陷入硬直，立刻反击或脱身！', kind: 'success' });
      return;
    }

    const blocked = player.isGuarding();
    const rawDmg = (blocked ? 9 : 26) * gameState.profile.damageMultiplier;
    gameState.health = Math.max(0, gameState.health - rawDmg);
    if (blocked) {
      gameState.stamina = Math.max(0, gameState.stamina - 18);
      eventBus.emit('audio:sfx', { id: 'parry_clang', volume: 0.6, pitch: 0.75 });
    } else {
      eventBus.emit('audio:sfx', { id: 'melee_hit' });
      if (Math.random() < 0.42) gameState.bleeding = true;
    }

    eventBus.emit('player:damaged', { amount: rawDmg, bleed: gameState.bleeding, source: this.name });

    if (gameState.health <= 0) {
      eventBus.emit('player:captured', {
        reason: `被 ${this.name} 制服按倒`,
        causeHint: gameState.disguiseBlownReason
          ? `伪装因「${gameState.disguiseBlownReason}」败露，按 [H] 可一键空手收起违禁工具。`
          : '奔跑和走路声会被保安听声辨位！潜行请按 [C] 蹲伏静步，或用空开/玻璃瓶/内线电话调虎离山。',
      });
    }
  }

  private followPath(
    dt: number,
    speed: number,
    collision: CollisionWorld,
    nav: NavGraph,
    finalTarget: THREE.Vector3,
  ): number {
    // Advance past any waypoints already reached
    while (this.pathIdx < this.path.length) {
      const wp = this.path[this.pathIdx];
      const distXZ = Math.hypot(wp.x - this.position.x, wp.z - this.position.z);
      if (distXZ < 0.62 && Math.abs(wp.y - this.position.y) < 1.25) {
        this.pathIdx++;
      } else {
        break;
      }
    }

    if (this.pathIdx >= this.path.length) {
      // Final stretch straight to target if still slightly away
      if (Math.hypot(finalTarget.x - this.position.x, finalTarget.z - this.position.z) > 0.75) {
        return this.moveToward(finalTarget, dt, speed, collision);
      }
      return 0;
    }

    const moved = this.moveToward(this.path[this.pathIdx], dt, speed, collision);
    void nav;
    return moved;
  }

  /** Smooth movement with automatic obstacle wall-sliding so guards never snag on corners or doorframes */
  private moveToward(target: THREE.Vector3, dt: number, speed: number, collision: CollisionWorld): number {
    const dx = target.x - this.position.x;
    const dz = target.z - this.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.08) return 0;

    const dirX = dx / dist;
    const dirZ = dz / dist;
    const step = Math.min(dist, speed * dt);

    const prevX = this.position.x;
    const prevZ = this.position.z;

    this.position.x += dirX * step;
    this.position.z += dirZ * step;
    collision.resolveCapsule(this.position, 0.31, 1.72, -3.5, dt);

    // Check if movement was significantly blocked by a wall/furniture edge -> apply smooth tangential slide!
    const actualMove = Math.hypot(this.position.x - prevX, this.position.z - prevZ);
    if (actualMove < step * 0.35 && step > 0.005) {
      const perpX = -dirZ * this.slideSign;
      const perpZ = dirX * this.slideSign;
      this.position.x = prevX + (dirX * 0.4 + perpX * 0.9) * step;
      this.position.z = prevZ + (dirZ * 0.4 + perpZ * 0.9) * step;
      collision.resolveCapsule(this.position, 0.31, 1.72, -3.5, dt);
    }

    // Face actual heading smoothly (always face target when direct, avoids dizzy spin)
    this.facePoint(target, dt * 10);
    return speed;
  }

  private facePoint(pt: THREE.Vector3, lerpFactor: number): void {
    const desired = Math.atan2(pt.x - this.position.x, pt.z - this.position.z);
    let diff = desired - this.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.yaw += diff * Math.min(1, lerpFactor);
  }
}
