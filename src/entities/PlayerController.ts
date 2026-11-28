import * as THREE from 'three';
import { CollisionWorld } from '../world/CollisionWorld';
import { InputManager } from '../core/InputManager';
import { gameState } from '../core/GameState';
import { settingsStore } from '../core/Settings';
import { eventBus, SurfaceType } from '../core/EventBus';
import { FirstPersonViewmodel } from '../assets/CharacterRig';

export interface ThrownProjectile {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
}

export interface VisualPuff {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  startScale: number;
  endScale: number;
}

export class PlayerController {
  readonly position = new THREE.Vector3(-11.4, 3.8, -5.8);
  yaw = -Math.PI * 0.45;
  pitch = 0;

  private velY = 0;
  private grounded = true;
  private currentSurface: SurfaceType = 'tile';

  readonly radius = 0.34;
  readonly standHeight = 1.72;
  readonly crouchHeight = 1.04;
  private currentHeight = 1.72;

  private leanAmount = 0;
  private bobTimer = 0;
  private stepAccum = 0;

  // Combat & Action timers
  private attackCooldown = 0;
  private blockStartTime = -10;
  private isBlocking = false;
  private elapsedTime = 0;
  private heartbeatTimer = 0;

  // Hiding in locker
  private savedPreHidePos = new THREE.Vector3();
  private savedPreHideYaw = 0;

  readonly flashlight: THREE.SpotLight;
  readonly flashlightTarget = new THREE.Object3D();
  readonly viewmodel = new FirstPersonViewmodel();

  private projectiles: ThrownProjectile[] = [];
  private projectileGroup = new THREE.Group();
  private puffs: VisualPuff[] = [];

  onMeleeHitCheck?: (origin: THREE.Vector3, forward: THREE.Vector3, range: number, damage: number) => void;
  onTacticalAction?: (kind: 'pepper' | 'extinguisher' | 'stun', origin: THREE.Vector3, forward: THREE.Vector3) => void;

  constructor(private scene: THREE.Scene, private camera: THREE.PerspectiveCamera) {
    // Shadow Caster #2 (Strict 1-2 dynamic shadow-caster GPU budget!)
    this.flashlight = new THREE.SpotLight(0xfff1d6, 0, 22, Math.PI * 0.24, 0.48, 1.45);
    this.flashlight.castShadow = true;
    this.flashlight.shadow.mapSize.set(512, 512);
    this.flashlight.shadow.camera.near = 0.25;
    this.flashlight.shadow.camera.far = 22;
    this.flashlight.shadow.bias = -0.001;
    scene.add(this.flashlight);
    scene.add(this.flashlightTarget);
    this.flashlight.target = this.flashlightTarget;

    camera.add(this.viewmodel.root);
    scene.add(camera);
    scene.add(this.projectileGroup);
  }

  resetSpawn(pos: [number, number, number], yaw: number, pitch = 0): void {
    this.position.set(pos[0], pos[1], pos[2]);
    this.yaw = yaw;
    this.pitch = pitch;
    this.velY = 0;
    this.currentHeight = gameState.crouched ? this.crouchHeight : this.standHeight;
    this.leanAmount = 0;
    this.isBlocking = false;
    this.viewmodel.setDisguise(gameState.disguise);
    this.syncCamera(0.016, 0);
  }

  getEyePosition(out = new THREE.Vector3()): THREE.Vector3 {
    out.set(this.position.x, this.position.y + this.currentHeight - 0.14, this.position.z);
    return out;
  }

  getForward(out = new THREE.Vector3()): THREE.Vector3 {
    out.set(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch));
    return out.normalize();
  }

  isPerfectParryWindow(): boolean {
    return this.isBlocking && this.elapsedTime - this.blockStartTime <= 0.34;
  }

  isGuarding(): boolean {
    return this.isBlocking;
  }

  enterLocker(hidePos: THREE.Vector3, exitPos: THREE.Vector3, hideYaw: number): void {
    this.savedPreHidePos.copy(exitPos);
    this.savedPreHideYaw = this.yaw;
    this.position.copy(hidePos);
    this.yaw = hideYaw;
    this.pitch = 0;
    gameState.hiding = true;
    gameState.flashlightOn = false;
    gameState.crouched = false;
    eventBus.emit('audio:sfx', { id: 'door_close', volume: 0.7 });
  }

  exitLocker(): void {
    if (!gameState.hiding) return;
    this.position.copy(this.savedPreHidePos);
    this.yaw = this.savedPreHideYaw;
    gameState.hiding = false;
    gameState.hidingSpotId = null;
    eventBus.emit('audio:sfx', { id: 'door_open', volume: 0.65 });
  }

  toggleFlashlight(): void {
    if (!gameState.hasItem('flashlight')) {
      eventBus.emit('ui:toast', { text: '你还没有手电筒（去 1F 洗衣房寻找）', kind: 'warn' });
      return;
    }
    if (gameState.hiding) return;
    gameState.flashlightOn = !gameState.flashlightOn;
    eventBus.emit('audio:sfx', { id: 'flashlight' });
  }

  toggleCrouch(collision: CollisionWorld): void {
    if (gameState.hiding) return;
    if (gameState.crouched) {
      if (collision.canStandUp(this.position, this.radius, this.standHeight)) {
        gameState.crouched = false;
      } else {
        eventBus.emit('ui:toast', { text: '头顶空间狭小，无法站起', kind: 'info' });
      }
    } else {
      gameState.crouched = true;
    }
  }

  useBandage(): void {
    if (!gameState.hasItem('bandage')) {
      eventBus.emit('ui:toast', { text: '背包中没有止血绷带（可在背包 B 合成）', kind: 'warn' });
      return;
    }
    if (!gameState.bleeding && gameState.health >= gameState.maxHealth) {
      eventBus.emit('ui:toast', { text: '当前无外伤，无需包扎', kind: 'info' });
      return;
    }
    gameState.consumeItem('bandage', 1);
    gameState.bleeding = false;
    gameState.health = Math.min(gameState.maxHealth, gameState.health + 48);
    eventBus.emit('audio:sfx', { id: 'bandage' });
    eventBus.emit('ui:toast', { text: '已完成止血包扎（恢复 48 生命值）', kind: 'success' });
  }

  update(dt: number, input: InputManager, collision: CollisionWorld): void {
    this.elapsedTime += dt;
    this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    const settings = settingsStore.get();

    // Sync FOV from accessibility settings
    if (Math.abs(this.camera.fov - settings.fov) > 0.1) {
      this.camera.fov = settings.fov;
      this.camera.updateProjectionMatrix();
    }

    // Update quality shadow setting on flashlight
    const allowFlashShadow = settings.quality !== 'low';
    if (this.flashlight.castShadow !== allowFlashShadow) {
      this.flashlight.castShadow = allowFlashShadow;
    }

    // Bleeding & low-HP heartbeat
    if (gameState.bleeding) {
      gameState.bleedTimer += dt;
      if (gameState.bleedTimer >= 1.5) {
        gameState.bleedTimer = 0;
        gameState.health = Math.max(0, gameState.health - 2.4 * gameState.profile.damageMultiplier);
        if (gameState.health <= 0) {
          eventBus.emit('player:captured', {
            reason: '失血过多昏迷倒地',
            causeHint: '流血状态会持续失血并暴露伪装，请及时按 [R] 使用消毒绷带或按 [B] 合成绷带。',
          });
        }
      }
    }
    if (gameState.health < 35 || gameState.stamina < 18) {
      this.heartbeatTimer -= dt;
      if (this.heartbeatTimer <= 0) {
        this.heartbeatTimer = gameState.health < 25 ? 0.62 : 0.9;
        eventBus.emit('audio:sfx', { id: 'heartbeat', volume: 0.48 });
      }
    }

    // Mouse look
    const { dx, dy } = input.consumeMouseDelta();
    const sens = 0.0021 * settings.mouseSensitivity;
    this.yaw -= dx * sens;
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy * sens, -Math.PI * 0.46, Math.PI * 0.46);

    // Wheel switches quick slots (including slot -1 empty hands)
    const wheel = input.consumeWheel();
    if (wheel !== 0 && !gameState.hiding) {
      let next = gameState.holstered ? -1 : gameState.equippedSlot;
      for (let tries = 0; tries < 6; tries++) {
        next = ((next + (wheel > 0 ? 1 : -1) + 1 + 6) % 6) - 1;
        if (next === -1 || gameState.quickSlots[next] !== null) break;
      }
      if (next === -1) {
        gameState.holstered = true;
        gameState.equippedSlot = -1;
      } else {
        gameState.holstered = false;
        gameState.equippedSlot = next;
      }
    }

    // Update thrown projectiles even while hiding
    this.updateProjectiles(dt, collision);

    // Locker hiding camera limits
    if (gameState.hiding) {
      gameState.noiseLevel = THREE.MathUtils.lerp(gameState.noiseLevel, 0, dt * 6);
      gameState.lightExposure = 0.04;
      this.leanAmount = 0;
      this.syncCamera(dt, 0);
      this.viewmodel.update(dt, {
        equippedId: null,
        holstered: true,
        flashlightOn: false,
        hasFlashlight: false,
        moveSpeed: 0,
        blocking: false,
        headbobScale: 0,
      });
      return;
    }

    // Hold Ctrl also crouches
    const holdCrouch = input.isDown('ControlLeft') || input.isDown('ControlRight');
    const wantCrouch = gameState.crouched || holdCrouch;
    const targetH = wantCrouch ? this.crouchHeight : this.standHeight;
    if (targetH > this.currentHeight && !collision.canStandUp(this.position, this.radius, this.standHeight)) {
      gameState.crouched = true;
    } else {
      this.currentHeight = THREE.MathUtils.lerp(this.currentHeight, targetH, Math.min(1, dt * 12));
    }

    // Q / E Lean peek (only when moving slowly or standing)
    const targetLean = (input.isDown('KeyE') ? 1 : 0) - (input.isDown('KeyQ') ? 1 : 0);
    this.leanAmount = THREE.MathUtils.lerp(this.leanAmount, targetLean * 0.42, Math.min(1, dt * 11));

    // Movement vector
    const fwdInput = (input.isDown('KeyW') ? 1 : 0) - (input.isDown('KeyS') ? 1 : 0);
    const sideInput = (input.isDown('KeyD') ? 1 : 0) - (input.isDown('KeyA') ? 1 : 0);

    const isMoving = fwdInput !== 0 || sideInput !== 0;
    const wantsSprint = input.isDown('ShiftLeft') && !wantCrouch && !gameState.draggingBodyId && fwdInput > 0 && gameState.stamina > 6;

    let speed = 3.25;
    if (gameState.draggingBodyId) speed = 1.65;
    else if (wantCrouch) speed = 1.85;
    else if (wantsSprint) speed = 5.35;

    if (gameState.health < 35) speed *= 0.85;

    // Stamina drain & regen
    if (wantsSprint && isMoving) {
      gameState.stamina = Math.max(0, gameState.stamina - 22 * dt);
    } else {
      const regen = (isMoving ? 10 : 18) * gameState.profile.staminaRegenMultiplier;
      gameState.stamina = Math.min(gameState.maxStamina, gameState.stamina + regen * dt);
    }

    let horizontalSpeed = 0;
    if (isMoving) {
      const len = Math.hypot(fwdInput, sideInput);
      const nf = fwdInput / len;
      const ns = sideInput / len;

      const sinY = Math.sin(this.yaw);
      const cosY = Math.cos(this.yaw);
      const moveX = (-sinY * nf + cosY * ns) * speed * dt;
      const moveZ = (-cosY * nf - sinY * ns) * speed * dt;

      this.position.x += moveX;
      this.position.z += moveZ;
      horizontalSpeed = speed;
    }

    // Jump (only when standing & grounded & not dragging)
    if (input.wasPressed('Space') && this.grounded && !wantCrouch && !gameState.draggingBodyId && gameState.stamina > 12) {
      this.velY = 4.6;
      this.grounded = false;
      gameState.stamina -= 10;
    }

    // Gravity + Capsule collision resolution + Landing noise detection!
    const wasGrounded = this.grounded;
    const preLandVelY = this.velY;
    this.velY -= 15.5 * dt;
    const res = collision.resolveCapsule(this.position, this.radius, this.currentHeight, this.velY, dt);
    this.grounded = res.grounded;
    this.velY = res.newVelY;
    this.currentSurface = res.surface;

    if (!wasGrounded && this.grounded && preLandVelY < -2.6) {
      eventBus.emit('audio:footstep', { surface: this.currentSurface, volume: 0.95 });
      eventBus.emit('world:noise', {
        position: [this.position.x, this.position.y, this.position.z],
        radius: gameState.isIndoors ? 11.5 : 8.0,
        source: 'player',
      });
    }

    // Room zone & indoors detection
    const room = collision.findRoomAt(this.position);
    if (room) {
      gameState.currentRoom = room.name;
      gameState.currentFloor = room.floor;
      gameState.isIndoors = room.indoors;
      gameState.exploredRooms.add(room.id);
      if (room.surface === 'water') this.currentSurface = 'water';
    }

    // Footstep sound & acoustic propagation (realistic sound localization!)
    let targetNoise = 0.04;
    if (isMoving && this.grounded) {
      const surfaceMult =
        this.currentSurface === 'water'
          ? 1.35
          : this.currentSurface === 'metal'
            ? 1.3
            : this.currentSurface === 'tile'
              ? 1.05
              : 0.95;
      const strideLen = wantsSprint ? 1.45 : wantCrouch ? 1.05 : 1.25;
      this.stepAccum += horizontalSpeed * dt;
      if (this.stepAccum >= strideLen) {
        this.stepAccum = 0;
        const vol = (wantsSprint ? 0.98 : wantCrouch ? 0.2 : 0.62) * surfaceMult;
        eventBus.emit('audio:footstep', { surface: this.currentSurface, volume: Math.min(1, vol) });
        // Acoustic radius emitted to AI (rain outdoors dampens hearing; crouching on dry floors is silent!)
        const rainMask = gameState.isIndoors ? 1.0 : 0.68;
        const baseRadius = wantsSprint
          ? 16.5
          : wantCrouch
            ? this.currentSurface === 'water' || this.currentSurface === 'metal'
              ? 3.2
              : 0
            : 9.5;
        const radius = baseRadius * surfaceMult * rainMask;
        if (radius > 0.5) {
          eventBus.emit('world:noise', {
            position: [this.position.x, this.position.y, this.position.z],
            radius,
            source: 'player',
          });
        }
      }
      targetNoise = wantsSprint ? 0.95 : wantCrouch ? 0.14 : 0.52;
    }
    gameState.noiseLevel = THREE.MathUtils.lerp(gameState.noiseLevel, targetNoise, Math.min(1, dt * 7));

    // Light exposure sampling
    gameState.lightExposure = collision.sampleLightExposure(this.position, gameState.flashlightOn);
    gameState.getDisguiseEffectiveness();

    // Right-click Block / Parry
    const equipped = gameState.getEquippedItem();
    const canBlock = !gameState.holstered && equipped?.id === 'wrench' && gameState.stamina > 8;
    const rightDown = input.isMouseDown(2) && canBlock;
    if (rightDown && !this.isBlocking) {
      this.blockStartTime = this.elapsedTime;
    }
    this.isBlocking = rightDown;

    // Left-click primary item action (throw bottle / swing wrench / pepper spray / extinguisher / stun baton / bandage)
    if (input.wasMousePressed(0) && !gameState.holstered && equipped) {
      if (equipped.id === 'glass_bottle') {
        this.throwBottle();
      } else if (equipped.id === 'bandage') {
        this.useBandage();
      } else if (equipped.id === 'wrench' && this.attackCooldown <= 0 && gameState.stamina >= 16) {
        this.performWrenchSwing();
      } else if (equipped.id === 'pepper_spray' && this.attackCooldown <= 0) {
        this.usePepperSpray();
      } else if (equipped.id === 'fire_extinguisher' && this.attackCooldown <= 0) {
        this.useFireExtinguisher(collision);
      } else if (equipped.id === 'stun_baton' && this.attackCooldown <= 0) {
        this.useStunBaton();
      }
    }

    // Update camera, flashlight & first-person arms
    this.syncCamera(dt, isMoving && this.grounded ? horizontalSpeed : 0);
    const headbobScale = settings.headbob === 'off' ? 0 : settings.headbob === 'mild' ? 0.55 : 1.0;
    this.viewmodel.setDisguise(gameState.disguise);
    this.viewmodel.update(dt, {
      equippedId: equipped?.id ?? null,
      holstered: gameState.holstered,
      flashlightOn: gameState.flashlightOn,
      hasFlashlight: gameState.hasItem('flashlight'),
      moveSpeed: isMoving && this.grounded ? horizontalSpeed : 0,
      blocking: this.isBlocking,
      headbobScale,
    });
  }

  private performWrenchSwing(): void {
    this.attackCooldown = 0.62;
    gameState.stamina = Math.max(0, gameState.stamina - 18);
    this.viewmodel.triggerSwing();
    eventBus.emit('audio:sfx', { id: 'melee_swing' });

    const origin = this.getEyePosition();
    const fwd = this.getForward();
    this.onMeleeHitCheck?.(origin, fwd, 2.15, 36);
  }

  private usePepperSpray(): void {
    if (!gameState.consumeItem('pepper_spray', 1)) return;
    this.attackCooldown = 0.7;
    this.viewmodel.triggerSwing();
    eventBus.emit('audio:sfx', { id: 'spray_hiss' });
    const origin = this.getEyePosition();
    const fwd = this.getForward();
    for (let i = 0; i < 6; i++) {
      this.spawnPuff(
        origin.clone().addScaledVector(fwd, 0.5 + i * 0.25),
        fwd.clone().multiplyScalar(4.2).add(new THREE.Vector3((Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.8)),
        0xe87a30,
        0.55,
        0.15,
        0.85,
        1.1,
      );
    }
    this.onTacticalAction?.('pepper', origin, fwd);
  }

  private useFireExtinguisher(collision: CollisionWorld): void {
    if (!gameState.consumeItem('fire_extinguisher', 1)) return;
    this.attackCooldown = 1.05;
    this.viewmodel.triggerSwing();
    eventBus.emit('audio:sfx', { id: 'extinguisher_blast' });
    const origin = this.getEyePosition();
    const fwd = this.getForward();
    const cloudCenter = origin.clone().addScaledVector(fwd, 2.4);
    cloudCenter.y = Math.max(this.position.y + 0.9, cloudCenter.y);

    // Physical AI & CCTV line-of-sight blocker for 9 seconds!
    collision.addSmokeCloud(cloudCenter, 2.9, 9.0);
    for (let i = 0; i < 14; i++) {
      this.spawnPuff(
        cloudCenter.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2.1, (Math.random() - 0.5) * 1.1, (Math.random() - 0.5) * 2.1)),
        new THREE.Vector3((Math.random() - 0.5) * 0.28, 0.08 + Math.random() * 0.14, (Math.random() - 0.5) * 0.28),
        0xe6eef2,
        0.58,
        0.75,
        2.1,
        9.0,
      );
    }
    eventBus.emit('world:noise', { position: [cloudCenter.x, cloudCenter.y, cloudCenter.z], radius: 9.5, source: 'combat' });
    eventBus.emit('ui:toast', { text: '干粉浓烟已展开！9 秒内阻断安保与监控视线', kind: 'success' });
    this.onTacticalAction?.('extinguisher', origin, fwd);
  }

  private useStunBaton(): void {
    this.attackCooldown = 0.65;
    this.viewmodel.triggerSwing();
    const origin = this.getEyePosition();
    const fwd = this.getForward();
    this.spawnPuff(origin.clone().addScaledVector(fwd, 0.9), new THREE.Vector3(0, 0, 0), 0x45e8ff, 0.85, 0.18, 0.45, 0.22);
    this.onTacticalAction?.('stun', origin, fwd);
  }

  private spawnPuff(
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    color: number,
    opacity: number,
    startScale: number,
    endScale: number,
    maxAge: number,
  ): void {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
    const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 1), mat);
    mesh.position.copy(pos);
    mesh.scale.setScalar(startScale);
    this.projectileGroup.add(mesh);
    this.puffs.push({ mesh, vel, age: 0, maxAge, startScale, endScale });
  }

  private throwBottle(): void {
    if (!gameState.consumeItem('glass_bottle', 1)) return;
    this.viewmodel.triggerSwing();
    eventBus.emit('audio:sfx', { id: 'melee_swing', pitch: 1.25 });

    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.035, 0.038, 0.2, 8),
      new THREE.MeshStandardMaterial({ color: 0x62aa78, roughness: 0.2, transparent: true, opacity: 0.8 }),
    );
    const start = this.getEyePosition().addScaledVector(this.getForward(), 0.55);
    const vel = this.getForward().multiplyScalar(11.5);
    vel.y += 2.6;
    mesh.position.copy(start);
    this.projectileGroup.add(mesh);
    this.projectiles.push({ mesh, pos: start, vel, life: 4 });
  }

  private updateProjectiles(dt: number, collision: CollisionWorld): void {
    collision.updateSmokeClouds(dt);

    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const pf = this.puffs[i];
      pf.age += dt;
      if (pf.age >= pf.maxAge) {
        this.projectileGroup.remove(pf.mesh);
        (pf.mesh.material as THREE.Material).dispose();
        this.puffs.splice(i, 1);
        continue;
      }
      const t = pf.age / pf.maxAge;
      pf.mesh.position.addScaledVector(pf.vel, dt);
      pf.vel.multiplyScalar(Math.max(0, 1 - dt * 1.4));
      pf.mesh.scale.setScalar(THREE.MathUtils.lerp(pf.startScale, pf.endScale, Math.min(1, t * 1.6)));
      (pf.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.58;
    }

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      p.vel.y -= 14.5 * dt;
      const next = p.pos.clone().addScaledVector(p.vel, dt);

      const hitWall = !collision.hasLineOfSight(p.pos, next);
      const hitFloor =
        next.y <= collision.minFloorY + 0.1 ||
        (p.pos.y > 0.05 && next.y <= 0.08 && p.pos.x < 11.5) ||
        (p.pos.y > 3.82 && next.y <= 3.85 && p.pos.x < 11.5) ||
        (p.pos.y > 7.62 && next.y <= 7.65 && p.pos.x < 11.5);
      if (hitWall || hitFloor || p.life <= 0) {
        // Glass shatter + loud decoy lure!
        eventBus.emit('audio:sfx', { id: 'bottle_break', position: [p.pos.x, p.pos.y, p.pos.z], volume: 0.95 });
        eventBus.emit('world:noise', {
          position: [p.pos.x, p.pos.y, p.pos.z],
          radius: 15.0,
          source: 'decoy',
        });
        this.projectileGroup.remove(p.mesh);
        this.projectiles.splice(i, 1);
      } else {
        p.pos.copy(next);
        p.mesh.position.copy(next);
        p.mesh.rotation.x += dt * 11;
        p.mesh.rotation.z += dt * 7;
      }
    }
  }

  private syncCamera(dt: number, moveSpeed: number): void {
    const settings = settingsStore.get();
    const bobScale = settings.headbob === 'off' ? 0 : settings.headbob === 'mild' ? 0.5 : 1.0;

    if (moveSpeed > 0.2) {
      this.bobTimer += dt * (4.6 + moveSpeed * 1.4);
    }
    const bobY = moveSpeed > 0.2 ? Math.sin(this.bobTimer * 2) * 0.032 * bobScale : 0;
    const bobX = moveSpeed > 0.2 ? Math.cos(this.bobTimer) * 0.018 * bobScale : 0;

    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);

    const eyeY = this.position.y + this.currentHeight - 0.14 + bobY;
    this.camera.position.set(
      this.position.x + rightX * (this.leanAmount + bobX),
      eyeY,
      this.position.z + rightZ * (this.leanAmount + bobX),
    );

    const euler = new THREE.Euler(this.pitch, this.yaw, -this.leanAmount * 0.26, 'YXZ');
    this.camera.quaternion.setFromEuler(euler);

    // Update flashlight beam position & direction
    if (gameState.flashlightOn && gameState.hasItem('flashlight')) {
      this.flashlight.intensity = 6.2;
      const fwd = this.getForward();
      this.flashlight.position.copy(this.camera.position).addScaledVector(fwd, 0.15);
      this.flashlightTarget.position.copy(this.camera.position).addScaledVector(fwd, 8.0);
    } else {
      this.flashlight.intensity = 0;
    }
  }
}
