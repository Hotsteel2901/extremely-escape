import * as THREE from 'three';
import { BuiltAct4World } from '../world/AdminPowerBuilder';
import { InteractableDef } from '../world/WorldTypes';
import { CollisionWorld } from '../world/CollisionWorld';
import { NavGraph } from '../world/NavGraph';
import { PlayerController } from '../entities/PlayerController';
import { GuardAI } from '../entities/GuardAI';
import { SecuritySystem } from '../entities/SecuritySystem';
import { ACT1_DOCUMENTS, gameState } from '../core/GameState';
import { eventBus } from '../core/EventBus';
import { CHECKPOINT_SLOT_ID, saveManager, SaveSlotData, WorldSnapshot } from '../core/SaveManager';
import { ActivePrompt } from './Act1Controller';

export class Act4Controller {
  readonly guards: GuardAI[] = [];
  readonly security = new SecuritySystem();
  private bossLei!: GuardAI;
  private pickedUpIds = new Set<string>();
  private trippedSwitches = new Set<string>();
  private lightningTimer = 6.5;
  private lightningFlash = 0;
  private actCompletedTriggered = false;

  constructor(
    private scene: THREE.Scene,
    private world: BuiltAct4World,
    private collision: CollisionWorld,
    private nav: NavGraph,
    private player: PlayerController,
  ) {
    this.spawnGuards();
    this.applyDifficultyVisibility();
  }

  private spawnGuards(): void {
    const mk = (id: string, name: string, route: THREE.Vector3[], variant: 'patrol' | 'officer' | 'boss_lei', hp = 100) => {
      const g = new GuardAI(id, name, route, variant);
      g.health = hp;
      this.scene.add(g.rig.root);
      this.guards.push(g);
      return g;
    };

    mk('d_guard_2f', '行政楼内保·阿凯', this.world.patrolRoutes.guardAdmin2F, 'officer', 110);
    mk('d_guard_yard', '中庭巡逻·大壮', this.world.patrolRoutes.guardYard, 'patrol', 100);
    this.bossLei = mk('d_boss_lei', '安保头目 · 雷队长', this.world.patrolRoutes.bossLei, 'boss_lei', 220);
  }

  applyDifficultyVisibility(): void {
    const allowCp = saveManager.canUseCheckpoint(gameState.difficulty);
    for (const m of this.world.checkpointMeshes) m.visible = allowCp;
    for (const it of this.world.interactables) {
      if (it.kind === 'checkpoint') it.enabled = allowCp;
    }
  }

  findBestPrompt(): ActivePrompt | null {
    if (gameState.hiding) {
      return { label: '推开柜门离开控制柜', sublabel: '确认雷队长已离开', key: 'F', kind: 'exit_locker' };
    }
    if (gameState.draggingBodyId) {
      return { label: '放下昏迷人员', sublabel: '藏匿暗处', key: 'F', kind: 'drag' };
    }

    for (const g of this.guards) {
      if (g.canBeTakenDownBy(this.player)) {
        if (g.id === 'd_boss_lei') {
          return {
            label: `背后重创突袭 ${g.name}`,
            sublabel: '对雷队长造成 110 点重创与长硬直（无法一击秒杀）',
            key: 'F',
            kind: 'takedown',
            guard: g,
          };
        }
        return { label: `无声勒晕 ${g.name}`, sublabel: '从背后迅速制服', key: 'F', kind: 'takedown', guard: g };
      }
      if (g.knockedOut && this.player.position.distanceTo(g.position) < 2.0) {
        return { label: `拖拽隐藏 ${g.name}`, sublabel: '隐蔽踪迹', key: 'F', kind: 'drag', guard: g };
      }
    }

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
      if (dot < 0.6) continue;
      const score = dist * (1.6 - dot);
      if (score < bestScore) {
        bestScore = score;
        best = item;
      }
    }

    if (!best) return null;
    return { label: best.title, sublabel: best.hint, key: 'F', kind: 'interact', interactable: best };
  }

  executePrompt(prompt: ActivePrompt): void {
    if (prompt.kind === 'exit_locker') {
      this.player.exitLocker();
      return;
    }
    if (prompt.kind === 'takedown' && prompt.guard) {
      if (prompt.guard.id === 'd_boss_lei') {
        prompt.guard.receiveMeleeHit(115, this.player.position);
        this.checkBossDefeated();
      } else {
        prompt.guard.knockOutSilent();
      }
      return;
    }
    if (prompt.kind === 'drag') {
      if (gameState.draggingBodyId) {
        gameState.draggingBodyId = null;
      } else if (prompt.guard) {
        gameState.draggingBodyId = prompt.guard.id;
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
      case 'alarm_delay':
        eventBus.emit('minigame:open', {
          kind: 'circuit',
          targetId: 'alarm_delay_d',
          title: '总监控台 · 报警延迟与三路监控劫持',
          onSuccess: () => {
            gameState.flags.alarmDelayed = true;
            this.security.hijackAllBuildingBCameras(this.world, 20);
            item.enabled = false;
            this.pickedUpIds.add(item.id);
          },
        });
        break;
      case 'director_safe':
        eventBus.emit('minigame:open', {
          kind: 'keypad',
          targetId: 'director_safe',
          title: '行政楼 2F 总监室保险柜（密码 3806 / 弱电破锁）',
          meta: { code: '3806', allowCircuitBypass: true },
          onSuccess: () => {
            gameState.addItem('master_evidence', 1);
            gameState.addDocument('doc_master_dossier');
            gameState.flags.hasMasterEvidence = true;
            gameState.rebuildObjectives();
            item.enabled = false;
            this.pickedUpIds.add(item.id);
            eventBus.emit('ui:toast', {
              text: '✔ 已夺回【全员扣押护照与完整洗钱总账本】！真结局铁证到手！',
              kind: 'success',
            });
          },
        });
        break;
      case 'power_switch':
        this.handlePowerSwitch(item);
        break;
      case 'water_trap':
        this.triggerBossWaterTrap(item);
        break;
      case 'act4_exit':
        this.handleAct4Exit();
        break;
      case 'locker':
        if (item.hidePos && item.exitPos) {
          gameState.hidingSpotId = item.id;
          this.player.enterLocker(item.hidePos, item.exitPos, item.hideYaw ?? 0);
        }
        break;
      case 'checkpoint':
        this.triggerCheckpoint(item.targetId ?? '第四幕存档点');
        break;
    }
  }

  private handlePickup(item: InteractableDef): void {
    const id = item.targetId!;
    const qty = id === 'stun_baton' ? 3 : id === 'fire_extinguisher' ? 2 : 1;
    gameState.addItem(id, qty);
    item.enabled = false;
    if (item.mesh) item.mesh.visible = false;
    this.pickedUpIds.add(item.id);
    eventBus.emit('audio:sfx', { id: 'pickup' });

    if (id === 'red_card') {
      gameState.flags.hasRedCard = true;
      gameState.rebuildObjectives();
      eventBus.emit('ui:toast', { text: '已取得【园区高管红卡】！完成全园停电即可冲出外围防暴门！', kind: 'success' });
    } else if (id === 'bolt_cutter') {
      gameState.flags.hasBoltCutter = true;
      eventBus.emit('ui:toast', { text: '已取得【重型绝缘断线钳】！（公开手持会破伪装，按 [H] 收起）', kind: 'warn' });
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
    eventBus.emit('minigame:open', { kind: 'document', targetId: docId, title: doc.title, meta: { doc } });
  }

  private handlePowerSwitch(item: InteractableDef): void {
    const swId = item.targetId!;
    if (this.trippedSwitches.has(swId)) return;
    this.trippedSwitches.add(swId);
    item.enabled = false;
    this.pickedUpIds.add(item.id);

    const sw = this.world.powerSwitches.find((s) => s.id === swId);
    sw?.setPowered(false);
    eventBus.emit('audio:sfx', { id: 'breaker_trip', volume: 1.0 });

    const remaining = 3 - this.trippedSwitches.size;
    if (remaining > 0) {
      eventBus.emit('ui:toast', {
        text: `已拉断「${item.title}」！还剩 ${remaining} 组高压总闸即可引发全园大停电！`,
        kind: 'info',
      });
      // Captain Lei rushes aggressively to investigate tripped main switchgear!
      if (!this.bossLei.knockedOut) {
        this.bossLei.alertToBreaker(swId, item.position, this.nav, this.collision);
      }
    } else {
      this.triggerFullCompoundBlackout();
    }
  }

  private triggerFullCompoundBlackout(): void {
    gameState.flags.powerBlackout = true;
    gameState.clockLabel = '02:35';
    gameState.rebuildObjectives();

    // Kill all normal overhead lights & activate pulsing Crimson Emergency Lights!
    for (const fl of this.world.lights.values()) fl.setPowered(false);
    for (const sl of this.collision.stealthLights) sl.enabled = false;
    for (const pt of this.world.emergencyLights) pt.intensity = 3.2;
    for (const em of this.world.emergencyGlowMats) em.emissiveIntensity = 3.2;

    const exitDoor = this.world.doors.get('door_d_perimeter');
    exitDoor?.setLedColor(0x35ff7a);

    eventBus.emit('audio:sfx', { id: 'blackout_boom', volume: 1.0 });
    eventBus.emit('audio:sfx', { id: 'radio_squelch', volume: 0.9 });
    eventBus.emit('ui:radio', {
      channel: '全园紧急广播',
      speaker: '物业总控',
      text: '主变电站级联过载跳闸！全园断电！外围脉冲电子围栏已失压！所有武装班组立刻封锁高墙和界河渡口！',
      duration: 7.0,
      urgent: true,
    });
    eventBus.emit('ui:toast', {
      text: '⚡ 全园大停电完成！刷【高管红卡】冲出西侧外围防暴门，迎接终章界河突围！',
      kind: 'success',
    });

    if (saveManager.canUseCheckpoint(gameState.difficulty)) {
      this.triggerCheckpoint('全园大停电完成');
    }
  }

  private triggerBossWaterTrap(item: InteractableDef): void {
    const trap = this.world.waterTrap;
    if (!trap.armed) return;
    trap.armed = false;
    trap.activeTimer = 3.2;
    item.enabled = false;
    this.pickedUpIds.add(item.id);
    eventBus.emit('audio:sfx', { id: 'circuit_spark', position: [trap.puddleCenter.x, 0.3, trap.puddleCenter.z], volume: 1.0 });

    for (const g of this.guards) {
      if (g.knockedOut) continue;
      if (g.position.distanceTo(trap.puddleCenter) <= trap.puddleRadius + 0.8) {
        g.stunByElectricity(6.0);
        if (g.id === 'd_boss_lei') {
          g.health -= 65; // Huge tactical bonus damage vs Boss Lei!
          eventBus.emit('ui:toast', { text: '高压积水电击重创雷队长！趁他麻痹 6 秒快补刀或抢走红卡！', kind: 'success' });
          this.checkBossDefeated();
        }
      }
    }
  }

  private checkBossDefeated(): void {
    if (this.bossLei.health <= 0 && !gameState.flags.bossLeiDefeated) {
      this.bossLei.knockedOut = true;
      this.bossLei.state = 'relaxed';
      gameState.flags.bossLeiDefeated = true;
      if (!gameState.flags.hasRedCard) {
        gameState.addItem('red_card', 1);
        gameState.flags.hasRedCard = true;
      }
      gameState.rebuildObjectives();
      eventBus.emit('ui:toast', {
        text: '✔ 已制伏安保头目雷队长！从他腰间夺取【园区高管红卡】！',
        kind: 'success',
      });
    }
  }

  private handleAct4Exit(): void {
    if (!gameState.flags.powerBlackout) {
      eventBus.emit('audio:sfx', { id: 'door_locked' });
      eventBus.emit('ui:toast', { text: '外围电子围栏仍带高压电！必须先在南侧主配电房拉断全部 3 组高压总闸！', kind: 'warn' });
      return;
    }
    if (!gameState.flags.hasRedCard) {
      eventBus.emit('audio:sfx', { id: 'door_locked' });
      eventBus.emit('ui:toast', { text: '防暴重门需要【高管红卡】（击败雷队长或在配电房东角控制柜潜取）！', kind: 'warn' });
      return;
    }
    if (this.actCompletedTriggered) return;
    this.actCompletedTriggered = true;
    gameState.flags.act4Completed = true;
    gameState.clockLabel = '02:45';
    gameState.rebuildObjectives();
    eventBus.emit('audio:sfx', { id: 'keypad_success' });
    eventBus.emit('act:completed', { act: 4 });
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
      eventBus.emit('ui:toast', { text: `已在存档点记录进度：${label}`, kind: 'success' });
      return true;
    }
    return false;
  }

  captureSaveSnapshot(slotId: string, kind: 'checkpoint' | 'manual', label: string): SaveSlotData {
    const worldSnap: WorldSnapshot = {
      doors: Array.from(this.world.doors.values()).map((d) => ({ id: d.id, open: d.open, locked: d.locked })),
      breakers: Object.fromEntries(this.world.powerSwitches.map((b) => [b.id, b.powered])),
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
      act: 4,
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
    gameState.act = 4;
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
    gameState.inventory = data.inventory.map((i) => ({ ...i }));
    gameState.quickSlots = [...data.quickSlots];
    gameState.documents = new Set(data.documents);
    gameState.exploredRooms = new Set(data.exploredRooms);
    gameState.phoneMessages = data.phoneMessages.map((m) => ({ ...m }));
    gameState.hijackedCameras = new Set(data.world.camerasHijacked);
    gameState.flags = { ...data.flags };
    gameState.rebuildObjectives();
    this.player.resetSpawn(data.player.position, data.player.yaw, data.player.pitch);

    this.pickedUpIds = new Set(data.world.pickedUpIds);
    for (const it of this.world.interactables) {
      if (this.pickedUpIds.has(it.id)) {
        it.enabled = false;
        if (it.mesh) it.mesh.visible = false;
      }
    }
    this.trippedSwitches.clear();
    for (const sw of this.world.powerSwitches) {
      const pwr = data.world.breakers[sw.id] ?? true;
      sw.setPowered(pwr);
      if (!pwr) this.trippedSwitches.add(sw.id);
    }
    if (gameState.flags.powerBlackout) {
      for (const fl of this.world.lights.values()) fl.setPowered(false);
      for (const sl of this.collision.stealthLights) sl.enabled = false;
      for (const pt of this.world.emergencyLights) pt.intensity = 3.2;
      for (const em of this.world.emergencyGlowMats) em.emissiveIntensity = 3.2;
    }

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
    }
    this.applyDifficultyVisibility();
  }

  onNoiseEmitted(pos: [number, number, number], radius: number, source: string): void {
    const v = new THREE.Vector3(pos[0], pos[1], pos[2]);
    for (const g of this.guards) g.hearNoise(v, radius, source, this.nav, this.collision);
  }

  onPlayerMeleeCheck(origin: THREE.Vector3, forward: THREE.Vector3, range: number, damage: number): void {
    for (const g of this.guards) {
      if (g.knockedOut) continue;
      const center = g.position.clone().add(new THREE.Vector3(0, 1.25, 0));
      const to = center.sub(origin);
      if (to.length() <= range && forward.dot(to.normalize()) > 0.65) {
        g.receiveMeleeHit(damage, this.player.position);
        this.checkBossDefeated();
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
          if (gameState.consumeItem('stun_baton', 1)) {
            if (g.id === 'd_boss_lei') {
              g.stunByElectricity(4.5);
              g.health -= 55;
              this.checkBossDefeated();
            } else {
              g.stunByTaserSilent();
            }
          }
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
        g.blindBySpray(kind === 'pepper' ? 5.2 : 4.0, kind === 'pepper' ? '辣椒水喷雾' : '干粉浓烟');
      }
    }
  }

  update(dt: number, elapsedTime: number): void {
    for (const d of this.world.doors.values()) d.update(dt);
    for (const fl of this.world.lights.values()) fl.update(elapsedTime);

    // Dynamic tropical lightning flash!
    this.lightningTimer -= dt;
    if (this.lightningTimer <= 0) {
      this.lightningTimer = 9 + Math.random() * 14;
      this.lightningFlash = 1.0;
    }
    if (this.lightningFlash > 0) {
      this.lightningFlash = Math.max(0, this.lightningFlash - dt * 3.8);
      this.world.moonLight.intensity = 0.9 + this.lightningFlash * 4.2;
    }

    // Pulsing crimson emergency lights after blackout
    if (gameState.flags.powerBlackout) {
      const pulse = 0.65 + Math.sin(elapsedTime * 4.5) * 0.35;
      for (const pt of this.world.emergencyLights) pt.intensity = 3.4 * pulse;
    }

    const rainAttr = this.world.rainPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < rainAttr.count; i++) {
      let y = rainAttr.getY(i) - 21.0 * dt;
      if (y < 0) y = 17.5;
      rainAttr.setY(i, y);
    }
    rainAttr.needsUpdate = true;

    this.security.update(dt, this.world, this.player, this.guards, this.collision, this.nav);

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
  }
}
