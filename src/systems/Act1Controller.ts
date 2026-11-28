import * as THREE from 'three';
import { BuiltAct1World, InteractableDef } from '../world/BuildingBBuilder';
import { CollisionWorld } from '../world/CollisionWorld';
import { NavGraph } from '../world/NavGraph';
import { PlayerController } from '../entities/PlayerController';
import { GuardAI } from '../entities/GuardAI';
import { SecuritySystem } from '../entities/SecuritySystem';
import { ACT1_DOCUMENTS, gameState } from '../core/GameState';
import { eventBus } from '../core/EventBus';
import { CHECKPOINT_SLOT_ID, saveManager, SaveSlotData, WorldSnapshot } from '../core/SaveManager';

export interface ActivePrompt {
  label: string;
  sublabel: string;
  key: string;
  kind: 'interact' | 'takedown' | 'drag' | 'exit_locker';
  interactable?: InteractableDef;
  guard?: GuardAI;
}

export class Act1Controller {
  readonly guards: GuardAI[] = [];
  readonly security = new SecuritySystem();
  private pickedUpIds = new Set<string>();
  private eavesdropTriggered = false;
  private actCompletedTriggered = false;

  constructor(
    private scene: THREE.Scene,
    private world: BuiltAct1World,
    private collision: CollisionWorld,
    private nav: NavGraph,
    private player: PlayerController,
  ) {
    this.spawnGuards();
    this.applyDifficultyVisibility();
  }

  private spawnGuards(): void {
    const openDoorNear = (pos: THREE.Vector3) => {
      for (const door of this.world.doors.values()) {
        const horiz = Math.hypot(door.worldCenter.x - pos.x, door.worldCenter.z - pos.z);
        const vert = Math.abs(door.worldCenter.y - (pos.y + 1.1));
        if (!door.locked && !door.open && horiz < 1.85 && vert < 1.5) {
          door.open = true;
          this.collision.setColliderEnabled(door.colliderId, false);
          eventBus.emit('audio:sfx', { id: 'door_open', position: [door.worldCenter.x, door.worldCenter.y, door.worldCenter.z], volume: 0.7 });
        }
      }
    };

    const g2f = new GuardAI('guard_2f', '夜班保安·阿勇', this.world.patrolRoutes.guard2F, 'patrol');
    g2f.onRestoreBreaker = (bid) => {
      this.security.toggleBreaker(this.world, this.collision, bid, this.guards, this.nav, true);
    };
    g2f.onOpenDoorNear = openDoorNear;
    this.scene.add(g2f.rig.root);
    this.guards.push(g2f);

    const g1f = new GuardAI('guard_1f', '值班队长·老马', this.world.patrolRoutes.guard1F, 'officer');
    g1f.onRestoreBreaker = (bid) => {
      this.security.toggleBreaker(this.world, this.collision, bid, this.guards, this.nav, true);
    };
    g1f.onOpenDoorNear = openDoorNear;
    this.scene.add(g1f.rig.root);
    this.guards.push(g1f);
  }

  applyDifficultyVisibility(): void {
    const allowCp = saveManager.canUseCheckpoint(gameState.difficulty);
    for (const m of this.world.checkpointMeshes) {
      m.visible = allowCp;
    }
    for (const item of this.world.interactables) {
      if (item.kind === 'checkpoint') {
        item.enabled = allowCp;
      }
    }
  }

  findBestPrompt(): ActivePrompt | null {
    // 1. If hiding in locker, only prompt is exit locker
    if (gameState.hiding) {
      return { label: '推开柜门离开更衣柜', sublabel: '确认走廊安全再离开', key: 'F', kind: 'exit_locker' };
    }

    // 2. If dragging an unconscious guard, prompt to drop body
    if (gameState.draggingBodyId) {
      return { label: '放下昏迷安保', sublabel: '藏匿在阴影或杂物间内', key: 'F', kind: 'drag' };
    }

    // 3. Silent behind-the-back takedown or drag unconscious guard
    for (const g of this.guards) {
      if (g.canBeTakenDownBy(this.player)) {
        return {
          label: `无声勒晕 ${g.name}`,
          sublabel: '从背后迅速制服，避免拉响警报',
          key: 'F',
          kind: 'takedown',
          guard: g,
        };
      }
      if (g.knockedOut && this.player.position.distanceTo(g.position) < 2.0) {
        return {
          label: `拖拽隐藏 ${g.name}`,
          sublabel: '防止其他巡逻保安发现异常',
          key: 'F',
          kind: 'drag',
          guard: g,
        };
      }
    }

    // 4. Context world interactables by crosshair alignment + distance
    const eye = this.player.getEyePosition();
    const fwd = this.player.getForward();
    let best: InteractableDef | null = null;
    let bestScore = Infinity;

    for (const item of this.world.interactables) {
      if (!item.enabled) continue;
      const to = new THREE.Vector3().subVectors(item.position, eye);
      const dist = to.length();
      if (dist > item.radius) continue;
      const dot = fwd.dot(to.clone().multiplyScalar(1 / Math.max(0.001, dist)));
      if (dot < 0.62) continue;
      const score = dist * (1.6 - dot);
      if (score < bestScore) {
        bestScore = score;
        best = item;
      }
    }

    if (!best) return null;

    let label = best.title;
    let sublabel = best.hint;
    if (best.kind === 'door' && best.targetId) {
      const door = this.world.doors.get(best.targetId);
      if (door) {
        label = door.locked ? `${door.title}（已上锁）` : door.open ? `关闭 ${door.title}` : `打开 ${door.title}`;
      }
    } else if (best.kind === 'breaker' && best.targetId) {
      const brk = this.world.breakers.get(best.targetId);
      if (brk) {
        label = brk.powered ? `拉断 ${brk.label}` : `合上 ${brk.label}`;
      }
    }

    return { label, sublabel, key: 'F', kind: 'interact', interactable: best };
  }

  executePrompt(prompt: ActivePrompt): void {
    if (prompt.kind === 'exit_locker') {
      this.player.exitLocker();
      return;
    }

    if (prompt.kind === 'takedown' && prompt.guard) {
      prompt.guard.knockOutSilent();
      return;
    }

    if (prompt.kind === 'drag') {
      if (gameState.draggingBodyId) {
        const dragged = this.guards.find((g) => g.id === gameState.draggingBodyId);
        if (dragged) {
          const room = this.collision.findRoomAt(dragged.position);
          if (room && room.id !== 'corr2f' && room.id !== 'corr1f') {
            dragged.hidden = true;
            eventBus.emit('ui:toast', { text: '已将昏迷保安藏入暗室，不易被巡逻发现', kind: 'success' });
          }
        }
        gameState.draggingBodyId = null;
      } else if (prompt.guard) {
        gameState.draggingBodyId = prompt.guard.id;
        eventBus.emit('ui:toast', { text: '正在拖拽昏迷安保（再次按 [F] 放下）', kind: 'info' });
      }
      return;
    }

    const item = prompt.interactable;
    if (!item) return;

    switch (item.kind) {
      case 'pickup':
        this.handlePickup(item);
        break;
      case 'document':
        this.handleDocument(item);
        break;
      case 'uniform':
        this.handleUniform(item);
        break;
      case 'vent':
        this.handleVent(item);
        break;
      case 'door':
        this.handleDoor(item.targetId!);
        break;
      case 'exit_gate':
        this.handleExitGate(item.targetId!);
        break;
      case 'breaker':
        this.security.toggleBreaker(this.world, this.collision, item.targetId!, this.guards, this.nav, false);
        break;
      case 'cctv_junction':
        eventBus.emit('minigame:open', {
          kind: 'circuit',
          targetId: 'cctv_bldg_b',
          title: 'B栋弱电监控箱 · 信号循环短接',
          meta: { mode: 'cctv' },
          onSuccess: () => {
            this.security.hijackAllBuildingBCameras(this.world, 15);
          },
        });
        break;
      case 'water_trap':
        this.security.triggerWaterTrap(this.world, this.guards);
        item.enabled = false;
        break;
      case 'locker':
        if (item.hidePos && item.exitPos) {
          gameState.hidingSpotId = item.id;
          this.player.enterLocker(item.hidePos, item.exitPos, item.hideYaw ?? 0);
        }
        break;
      case 'checkpoint':
        this.triggerCheckpoint(item.targetId ?? '安全暗格');
        break;
    }
  }

  private handlePickup(item: InteractableDef): void {
    const itemId = item.targetId!;
    gameState.addItem(itemId, 1);
    item.enabled = false;
    if (item.mesh) item.mesh.visible = false;
    this.pickedUpIds.add(item.id);
    eventBus.emit('audio:sfx', { id: 'pickup' });

    if (itemId === 'wire_pick') {
      gameState.flags.foundMapAndPick = true;
      gameState.rebuildAct1Objectives();
      eventBus.emit('ui:toast', { text: '已取得：自制铁丝撬锁针 & B栋手绘平面图（按 [Tab] 打开旧手机查看）', kind: 'success' });
    } else if (itemId === 'flashlight') {
      gameState.flags.hasFlashlight = true;
      gameState.rebuildAct1Objectives();
      eventBus.emit('ui:toast', { text: '已取得：物业强光手电（按 [T] 开关照明）', kind: 'success' });
    } else if (itemId === 'wrench') {
      gameState.flags.hasWrench = true;
      eventBus.emit('ui:toast', { text: '已取得：活动扳手（公开手持会暴露伪装，按 [H] 可随时空手收起！）', kind: 'warn' });
    } else {
      eventBus.emit('ui:toast', { text: `已拾取：${item.title}`, kind: 'success' });
    }
  }

  private handleDocument(item: InteractableDef): void {
    const docId = item.targetId!;
    const doc = ACT1_DOCUMENTS[docId];
    if (!doc) return;
    gameState.addDocument(docId);
    eventBus.emit('audio:sfx', { id: 'paper' });
    eventBus.emit('minigame:open', {
      kind: 'document',
      targetId: docId,
      title: doc.title,
      meta: { doc },
    });
  }

  private handleUniform(item: InteractableDef): void {
    gameState.disguise = 'worker';
    gameState.flags.hasUniform = true;
    gameState.rebuildAct1Objectives();
    item.enabled = false;
    this.pickedUpIds.add(item.id);
    eventBus.emit('audio:sfx', { id: 'craft' });
    eventBus.emit('ui:toast', {
      text: '已换上物业维修工服！保持空手[H]且不流血，可在中远距离降低保安怀疑',
      kind: 'success',
    });
    eventBus.emit('ui:subtitle', {
      speaker: '林彻',
      text: '这套蓝工服能糊弄普通夜班保安……但手里绝不能明晃晃提着扳手。',
      tone: 'thought',
      duration: 4.5,
    });
  }

  private handleVent(item: InteractableDef): void {
    if (!gameState.hasItem('wire_pick') && !gameState.hasItem('wrench')) {
      eventBus.emit('audio:sfx', { id: 'door_locked' });
      eventBus.emit('ui:toast', { text: '需要铁丝针或工具撬开松动的格栅螺丝（检查林彻的床沿）', kind: 'warn' });
      return;
    }
    item.enabled = false;
    if (item.mesh) item.mesh.visible = false;
    this.collision.setColliderEnabled(item.targetId!, false);
    this.pickedUpIds.add(item.id);
    eventBus.emit('audio:sfx', { id: 'lockpick_unlock' });
    eventBus.emit('ui:toast', { text: '通风检修格栅已卸下！按 [C] 蹲下即可钻入隔壁储藏间', kind: 'success' });
  }

  private handleDoor(doorId: string): void {
    const door = this.world.doors.get(doorId);
    if (!door) return;

    if (door.locked) {
      if (door.lockMethod === 'key_laundry') {
        if (gameState.hasItem('laundry_key')) {
          this.unlockDoor(door);
          eventBus.emit('ui:toast', { text: '已使用 2F 储藏间备用铜钥匙打开洗衣房铁门', kind: 'success' });
          return;
        }
        if (gameState.hasItem('wire_pick')) {
          this.openLockpickForDoor(door);
          return;
        }
        eventBus.emit('audio:sfx', { id: 'door_locked' });
        eventBus.emit('ui:toast', { text: '铁门已锁（可在 2F 储藏间找到铜钥匙，或用铁丝撬锁）', kind: 'warn' });
        return;
      }

      if (door.lockMethod === 'lockpick') {
        if (!gameState.hasItem('wire_pick')) {
          eventBus.emit('audio:sfx', { id: 'door_locked' });
          eventBus.emit('ui:toast', { text: '门被从外反锁了！先在床沿取回自制铁丝撬锁针', kind: 'warn' });
          return;
        }
        this.openLockpickForDoor(door);
        return;
      }
    }

    this.toggleDoorOpen(door);
  }

  private openLockpickForDoor(door: ReturnType<BuiltAct1World['doors']['get']> & object): void {
    eventBus.emit('minigame:open', {
      kind: 'lockpick',
      targetId: door.id,
      title: `机械撬锁 · ${door.title}`,
      onSuccess: () => {
        this.unlockDoor(door);
        this.toggleDoorOpen(door);
      },
    });
  }

  private handleExitGate(doorId: string): void {
    const door = this.world.doors.get(doorId);
    if (!door) return;
    if (!door.locked) {
      this.toggleDoorOpen(door);
      return;
    }

    // Allows BOTH Keypad Code (7419 from 1F Duty Log) AND Direct Weak-Current Wire-Bridge Bypass!
    eventBus.emit('minigame:open', {
      kind: 'keypad',
      targetId: door.id,
      title: 'B栋中庭门禁终端（密码 / 弱电短接）',
      meta: { code: '7419', allowCircuitBypass: true },
      onSuccess: () => {
        this.unlockDoor(door);
        this.toggleDoorOpen(door);
        eventBus.emit('ui:toast', { text: '中庭门禁已解除！踏出铁门冲向雨夜 A 栋！', kind: 'success' });
      },
    });
  }

  private unlockDoor(door: NonNullable<ReturnType<BuiltAct1World['doors']['get']>>): void {
    door.locked = false;
    door.setLedColor(0x35ff7a);
    eventBus.emit('audio:sfx', { id: 'lockpick_unlock', position: [door.worldCenter.x, door.worldCenter.y, door.worldCenter.z] });
    eventBus.emit('world:door-changed', { id: door.id, open: door.open, locked: false });
  }

  private toggleDoorOpen(door: NonNullable<ReturnType<BuiltAct1World['doors']['get']>>): void {
    door.open = !door.open;
    this.collision.setColliderEnabled(door.colliderId, !door.open);
    eventBus.emit('audio:sfx', {
      id: door.open ? 'door_open' : 'door_close',
      position: [door.worldCenter.x, door.worldCenter.y, door.worldCenter.z],
    });
    eventBus.emit('world:noise', {
      position: [door.worldCenter.x, door.worldCenter.y - 0.8, door.worldCenter.z],
      radius: 8.5,
      source: 'door',
    });
    eventBus.emit('world:door-changed', { id: door.id, open: door.open, locked: door.locked });
  }

  triggerCheckpoint(label: string): boolean {
    if (!saveManager.canUseCheckpoint(gameState.difficulty)) {
      eventBus.emit('ui:toast', { text: '「极境 · 硬核铁人」模式已禁用所有存档点！', kind: 'danger' });
      return false;
    }
    const snap = this.captureSaveSnapshot(CHECKPOINT_SLOT_ID, 'checkpoint', label);
    const res = saveManager.save(CHECKPOINT_SLOT_ID, snap);
    if (res.ok) {
      gameState.lastCheckpointLabel = label;
      eventBus.emit('audio:sfx', { id: 'checkpoint' });
      eventBus.emit('player:checkpoint', { id: CHECKPOINT_SLOT_ID, label });
      eventBus.emit('ui:toast', { text: `已在存档点记录进度：${label}`, kind: 'success' });
      return true;
    }
    return false;
  }

  captureSaveSnapshot(slotId: string, kind: 'checkpoint' | 'manual', label: string): SaveSlotData {
    const worldSnap: WorldSnapshot = {
      doors: Array.from(this.world.doors.values()).map((d) => ({ id: d.id, open: d.open, locked: d.locked })),
      breakers: Object.fromEntries(Array.from(this.world.breakers.values()).map((b) => [b.id, b.powered])),
      camerasHijacked: Array.from(gameState.hijackedCameras),
      pickedUpIds: Array.from(this.pickedUpIds),
      guards: this.guards.map((g) => ({
        id: g.id,
        position: [g.position.x, g.position.y, g.position.z],
        yaw: g.yaw,
        knockedOut: g.knockedOut,
        hidden: g.hidden,
      })),
    };

    return {
      slotId,
      kind,
      savedAt: Date.now(),
      difficulty: gameState.difficulty,
      act: gameState.act,
      actTitle: gameState.actTitle,
      clockLabel: gameState.clockLabel,
      roomLabel: gameState.currentRoom,
      checkpointLabel: label,
      playTimeSeconds: gameState.playTimeSeconds,
      player: {
        position: [this.player.position.x, this.player.position.y, this.player.position.z],
        yaw: this.player.yaw,
        pitch: this.player.pitch,
        health: gameState.health,
        stamina: gameState.stamina,
        bleeding: gameState.bleeding,
        disguise: gameState.disguise,
        holstered: gameState.holstered,
        equippedSlot: gameState.equippedSlot,
        flashlightOn: gameState.flashlightOn,
        crouched: gameState.crouched,
      },
      inventory: gameState.inventory.map((i) => ({ ...i })),
      quickSlots: [...gameState.quickSlots],
      documents: Array.from(gameState.documents),
      exploredRooms: Array.from(gameState.exploredRooms),
      phoneMessages: gameState.phoneMessages.map((m) => ({ ...m })),
      flags: { ...gameState.flags },
      world: worldSnap,
    };
  }

  restoreFromSnapshot(data: SaveSlotData): void {
    gameState.difficulty = data.difficulty;
    gameState.act = data.act;
    gameState.actTitle = data.actTitle;
    gameState.clockLabel = data.clockLabel;
    gameState.playTimeSeconds = data.playTimeSeconds;
    gameState.health = data.player.health;
    gameState.stamina = data.player.stamina;
    gameState.bleeding = data.player.bleeding;
    gameState.disguise = data.player.disguise;
    gameState.holstered = data.player.holstered;
    gameState.equippedSlot = data.player.equippedSlot;
    gameState.flashlightOn = data.player.flashlightOn;
    gameState.crouched = data.player.crouched;
    gameState.hiding = false;
    gameState.draggingBodyId = null;
    gameState.inventory = data.inventory.map((i) => ({ ...i }));
    gameState.quickSlots = [...data.quickSlots];
    gameState.documents = new Set(data.documents);
    gameState.exploredRooms = new Set(data.exploredRooms);
    gameState.phoneMessages = data.phoneMessages.map((m) => ({ ...m }));
    gameState.hijackedCameras = new Set(data.world.camerasHijacked);
    gameState.flags = { ...data.flags };
    gameState.lastCheckpointLabel = data.checkpointLabel;
    gameState.rebuildAct1Objectives();

    this.player.resetSpawn(data.player.position, data.player.yaw, data.player.pitch);

    // Restore doors
    for (const ds of data.world.doors) {
      const door = this.world.doors.get(ds.id);
      if (!door) continue;
      door.locked = ds.locked;
      door.open = ds.open;
      door.currentAngle = ds.open ? door.openAngle : 0;
      door.pivot.rotation.y = door.currentAngle;
      door.setLedColor(ds.locked ? 0xff3b30 : 0x35ff7a);
      this.collision.setColliderEnabled(door.colliderId, !ds.open);
    }

    // Restore breakers
    for (const [bid, powered] of Object.entries(data.world.breakers)) {
      const brk = this.world.breakers.get(bid);
      if (!brk) continue;
      brk.setPowered(powered);
      for (const lid of brk.zoneLightIds) {
        this.world.lights.get(lid)?.setPowered(powered);
        for (const sl of this.collision.stealthLights) {
          if (sl.id === lid) sl.enabled = powered;
        }
      }
    }

    // Restore picked up / removed meshes
    this.pickedUpIds = new Set(data.world.pickedUpIds);
    for (const it of this.world.interactables) {
      if (this.pickedUpIds.has(it.id)) {
        it.enabled = false;
        if (it.mesh) it.mesh.visible = false;
        if (it.kind === 'vent' && it.targetId) {
          this.collision.setColliderEnabled(it.targetId, false);
        }
      }
    }

    // Restore guards
    for (const gs of data.world.guards) {
      const g = this.guards.find((x) => x.id === gs.id);
      if (!g) continue;
      g.position.set(gs.position[0], gs.position[1], gs.position[2]);
      g.yaw = gs.yaw;
      g.knockedOut = gs.knockedOut;
      g.hidden = gs.hidden;
      g.state = 'relaxed';
      g.suspicion = 0;
      g.rig.root.position.copy(g.position);
      g.rig.root.rotation.y = g.yaw;
    }

    this.eavesdropTriggered = gameState.flags.eavesdropHeard;
    this.actCompletedTriggered = gameState.flags.act1Completed;
    this.applyDifficultyVisibility();
  }

  onNoiseEmitted(pos: [number, number, number], radius: number, source: string): void {
    const v = new THREE.Vector3(pos[0], pos[1], pos[2]);
    for (const g of this.guards) {
      g.hearNoise(v, radius, source, this.nav, this.collision);
    }
  }

  onPlayerMeleeCheck(origin: THREE.Vector3, forward: THREE.Vector3, range: number, damage: number): void {
    for (const g of this.guards) {
      if (g.knockedOut) continue;
      const center = g.position.clone().add(new THREE.Vector3(0, 1.25, 0));
      const to = center.sub(origin);
      const dist = to.length();
      if (dist <= range && forward.dot(to.normalize()) > 0.65) {
        g.receiveMeleeHit(damage, this.player.position);
        eventBus.emit('world:noise', {
          position: [g.position.x, g.position.y, g.position.z],
          radius: 10.5,
          source: 'combat',
        });
        return;
      }
    }
  }

  onTacticalAction(kind: 'pepper' | 'extinguisher' | 'stun', origin: THREE.Vector3, forward: THREE.Vector3): void {
    if (kind === 'stun') {
      for (const g of this.guards) {
        if (g.knockedOut) continue;
        const center = g.position.clone().add(new THREE.Vector3(0, 1.2, 0));
        const to = center.sub(origin);
        if (to.length() <= 2.35 && forward.dot(to.normalize()) > 0.62) {
          if (gameState.consumeItem('stun_baton', 1)) g.stunByTaserSilent();
          return;
        }
      }
      return;
    }
    const range = kind === 'pepper' ? 4.6 : 4.2;
    for (const g of this.guards) {
      if (g.knockedOut) continue;
      const center = g.position.clone().add(new THREE.Vector3(0, 1.25, 0));
      const to = center.sub(origin);
      if (to.length() <= range && forward.dot(to.normalize()) > 0.55) {
        g.blindBySpray(kind === 'pepper' ? 5.5 : 4.0, kind === 'pepper' ? '辣椒水喷雾' : '干粉浓烟');
      }
    }
  }

  update(dt: number, elapsedTime: number): void {
    // 1. Update doors & ceiling lights flicker
    for (const d of this.world.doors.values()) d.update(dt);
    for (const fl of this.world.lights.values()) fl.update(elapsedTime);

    // 2. Update exterior watchtower searchlight, rain particles & swaying palms
    this.world.watchtower.searchlightHead.rotation.y = Math.sin(elapsedTime * 0.34) * 0.78 + 0.35;
    this.world.watchtower.searchlightHead.rotation.x = 0.24;
    this.world.watchtower.beamMat.uniforms.uTime.value = elapsedTime;

    const rainAttr = this.world.rainPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < rainAttr.count; i++) {
      let y = rainAttr.getY(i) - 16.5 * dt;
      if (y < 0) y = 17.5;
      rainAttr.setY(i, y);
    }
    rainAttr.needsUpdate = true;

    this.world.palmTrees.forEach((palm, i) => {
      palm.rotation.z = Math.sin(elapsedTime * 1.4 + i * 1.1) * 0.045;
      palm.rotation.x = Math.cos(elapsedTime * 1.1 + i * 0.7) * 0.03;
    });

    // 3. Update Security System (Cameras + Water Trap)
    this.security.update(dt, this.world, this.player, this.guards, this.collision, this.nav);

    // 4. Update Guards & aggregate global Alert Level
    let worstLevel: 'relaxed' | 'suspicious' | 'searching' | 'lockdown' = 'relaxed';
    let maxSusp = 0;
    const rank = { relaxed: 0, suspicious: 1, searching: 2, lockdown: 3 };

    for (const g of this.guards) {
      g.update(dt, this.player, this.collision, this.nav, this.guards);
      if (!g.knockedOut) {
        if (rank[g.state] > rank[worstLevel]) worstLevel = g.state;
        if (g.suspicion > maxSusp) maxSusp = g.suspicion;
      }
    }

    if (worstLevel !== gameState.alertLevel) {
      gameState.alertLevel = worstLevel;
      eventBus.emit('audio:alert', { level: worstLevel });
    }
    gameState.maxSuspicion = maxSusp;

    // 5. Plot progression milestones (Plot-Driven Clock — never punishing exploration in Act 1!)
    if (!gameState.flags.escapedRoom204 && this.player.position.x > -6.3) {
      gameState.flags.escapedRoom204 = true;
      gameState.clockLabel = '21:42';
      gameState.rebuildAct1Objectives();
      eventBus.emit('ui:subtitle', {
        speaker: '林彻',
        text: '已经离开 204 宿舍……先避开二楼巡逻保安和楼梯口监控，想办法下到一楼洗衣房。',
        tone: 'thought',
        duration: 5.0,
      });
      // Auto-checkpoint when escaping Room 204 (unless Extreme Hardcore!)
      if (saveManager.canUseCheckpoint(gameState.difficulty)) {
        this.triggerCheckpoint('已逃离 204 宿舍');
      }
    }

    // Scripted 1F Radio Eavesdrop when descending stairwell to 1F!
    if (!this.eavesdropTriggered && this.player.position.y < 1.3 && this.player.position.x < 11.5) {
      this.eavesdropTriggered = true;
      gameState.flags.eavesdropHeard = true;
      gameState.clockLabel = '21:55';
      eventBus.emit('audio:sfx', { id: 'radio_squelch', volume: 0.85 });
      eventBus.emit('ui:radio', {
        channel: 'CH-1 园区总控（截获）',
        speaker: '雷队长',
        text: '204室那个姓陈的会计已拖进负一楼水房。明早 05:00 转卖车队准时进园，B栋门禁今夜只进不出！',
        duration: 6.5,
        urgent: true,
      });
      gameState.addPhoneMessage(
        '截获无线电备忘',
        '21:55',
        '陈明被关押在负一楼禁闭室！明晨 05:00 转卖车队进园。必须先突破 B 栋中庭铁门前往 A 栋三楼弱电井发出求救坐标！',
      );
    }

    // Act 1 Vertical Slice Completion Trigger: stepping out through B-Building West Exit Gate into rainy courtyard!
    if (!this.actCompletedTriggered && this.player.position.x < this.world.courtyardTriggerX) {
      this.actCompletedTriggered = true;
      gameState.flags.act1Completed = true;
      gameState.clockLabel = '22:30';
      gameState.rebuildAct1Objectives();
      eventBus.emit('act:completed', { act: 1 });
    }
  }
}
