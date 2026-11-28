import * as THREE from 'three';
import { BuiltAct2World } from '../world/BuildingABuilder';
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

export class Act2Controller {
  readonly guards: GuardAI[] = [];
  readonly security = new SecuritySystem();
  private baoGe!: GuardAI;
  private pickedUpIds = new Set<string>();
  private baoGeDrinkTimer = 0;
  private suQingWithdrawn = false;
  private actCompletedTriggered = false;

  constructor(
    private scene: THREE.Scene,
    private world: BuiltAct2World,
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

    const mk = (id: string, name: string, route: THREE.Vector3[], variant: 'patrol' | 'officer' | 'baoge') => {
      const g = new GuardAI(id, name, route, variant);
      g.onRestoreBreaker = (bid) => {
        this.security.toggleBreaker(this.world, this.collision, bid, this.guards, this.nav, true);
      };
      g.onOpenDoorNear = openDoorNear;
      this.scene.add(g.rig.root);
      this.guards.push(g);
      return g;
    };

    mk('a_guard_1f', 'A栋大厅保安·阿龙', this.world.patrolRoutes.guard1F, 'patrol');
    mk('a_guard_2f', '猫池巡逻·强子', this.world.patrolRoutes.guard2F, 'patrol');
    mk('a_guard_3f', '3F内保·阿斌', this.world.patrolRoutes.guard3F, 'officer');
    this.baoGe = mk('a_baoge', '业务三组组长·豹哥', this.world.patrolRoutes.baoGe, 'baoge');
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
      return { label: '推开柜门离开更衣柜', sublabel: '确认安全再离开', key: 'F', kind: 'exit_locker' };
    }
    if (gameState.draggingBodyId) {
      return { label: '放下昏迷人员', sublabel: '藏匿在暗角或杂物间内', key: 'F', kind: 'drag' };
    }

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
          sublabel: '防止其他巡逻人员发现异常',
          key: 'F',
          kind: 'drag',
          guard: g,
        };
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
    let label = best.title;
    let sublabel = best.hint;

    if (best.kind === 'door' && best.targetId) {
      const door = this.world.doors.get(best.targetId);
      if (door) {
        label = door.locked ? `${door.title}（已锁定）` : door.open ? `关闭 ${door.title}` : `打开 ${door.title}`;
      }
    } else if (best.kind === 'breaker' && best.targetId) {
      const brk = this.world.breakers.get(best.targetId);
      if (brk) label = brk.powered ? `拉断 ${brk.label}` : `合上 ${brk.label}`;
    } else if (best.kind === 'tea_cup') {
      sublabel = gameState.hasItem('sedative')
        ? '倒入【强效安眠滴剂】放倒豹哥'
        : '豹哥的浓茶杯（需先去 2F 茶水间拿安眠滴剂）';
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
      if (prompt.guard.id === 'a_baoge') gameState.flags.baoGeNeutralized = true;
      return;
    }
    if (prompt.kind === 'drag') {
      if (gameState.draggingBodyId) {
        const dragged = this.guards.find((g) => g.id === gameState.draggingBodyId);
        if (dragged) dragged.hidden = true;
        gameState.draggingBodyId = null;
      } else if (prompt.guard) {
        gameState.draggingBodyId = prompt.guard.id;
        eventBus.emit('ui:toast', { text: '正在拖拽昏迷人员（再次按 [F] 放下）', kind: 'info' });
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
      case 'door':
        this.handleDoor(item.targetId!);
        break;
      case 'act2_exit':
        this.handleAct2Exit();
        break;
      case 'breaker':
        this.security.toggleBreaker(this.world, this.collision, item.targetId!, this.guards, this.nav, false);
        break;
      case 'cctv_junction':
        eventBus.emit('minigame:open', {
          kind: 'circuit',
          targetId: 'cctv_a',
          title: 'A栋三层监控弱电总盒 · 环路劫持',
          onSuccess: () => this.security.hijackAllBuildingBCameras(this.world, 15),
        });
        break;
      case 'water_trap':
        this.security.triggerWaterTrap(this.world, this.guards);
        item.enabled = false;
        break;
      case 'intercom':
        this.triggerIntercomLure(item);
        break;
      case 'npc':
        if (item.targetId === 'suqing') this.openSuQingDialogue(item);
        break;
      case 'tea_cup':
        this.handleTeaSpike(item);
        break;
      case 'signal_terminal':
        this.handleSignalTerminal();
        break;
      case 'locker':
        if (item.hidePos && item.exitPos) {
          gameState.hidingSpotId = item.id;
          this.player.enterLocker(item.hidePos, item.exitPos, item.hideYaw ?? 0);
        }
        break;
      case 'checkpoint':
        this.triggerCheckpoint(item.targetId ?? 'A栋隐蔽记事本');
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

    if (id === 'yellow_card') {
      gameState.flags.hasYellowCard = true;
      gameState.rebuildObjectives();
      eventBus.emit('ui:toast', { text: '已夺取【组长级门禁黄卡】！现可刷开 3F B-03 弱电信号井！', kind: 'success' });
    } else if (id === 'sim_battery') {
      gameState.flags.hasSimBattery = true;
      gameState.rebuildObjectives();
      if (gameState.canAssembleRescuePhone()) {
        gameState.assembleRescuePhone();
      } else {
        eventBus.emit('ui:toast', { text: '已取得锂电池与境外漫游 SIM 卡！去找 3F 苏晴拿旧手机主板', kind: 'success' });
      }
    } else if (id === 'chili_powder' || id === 'spray_bottle') {
      if (gameState.canCraftPepperSpray()) {
        eventBus.emit('ui:toast', { text: '材料齐备！按 [B] 打开背包即可合成【自制辣椒水喷雾 ×3】', kind: 'success' });
      } else {
        eventBus.emit('ui:toast', { text: `已拾取：${item.title}`, kind: 'success' });
      }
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

  private handleDoor(doorId: string): void {
    const door = this.world.doors.get(doorId);
    if (!door) return;
    if (door.locked) {
      if (door.lockMethod === 'yellow_card') {
        if (gameState.hasItem('yellow_card')) {
          door.locked = false;
          door.setLedColor(0x35ff7a);
          this.toggleDoor(door);
          eventBus.emit('audio:sfx', { id: 'keypad_success', position: [door.worldCenter.x, door.worldCenter.y, door.worldCenter.z] });
          eventBus.emit('ui:toast', { text: `已刷组长黄卡开启 ${door.title}`, kind: 'success' });
          return;
        }
        eventBus.emit('audio:sfx', { id: 'door_locked' });
        eventBus.emit('ui:toast', { text: '需要【组长级门禁黄卡】（在 3F 豹哥办公室桌上）', kind: 'warn' });
        return;
      }
      if (door.lockMethod === 'lockpick') {
        eventBus.emit('minigame:open', {
          kind: 'lockpick',
          targetId: door.id,
          title: `机械撬锁 · ${door.title}`,
          onSuccess: () => {
            door.locked = false;
            this.toggleDoor(door);
          },
        });
        return;
      }
    }
    this.toggleDoor(door);
  }

  private toggleDoor(door: NonNullable<ReturnType<BuiltAct2World['doors']['get']>>): void {
    door.open = !door.open;
    this.collision.setColliderEnabled(door.colliderId, !door.open);
    eventBus.emit('audio:sfx', { id: door.open ? 'door_open' : 'door_close', position: [door.worldCenter.x, door.worldCenter.y, door.worldCenter.z] });
    eventBus.emit('world:noise', { position: [door.worldCenter.x, door.worldCenter.y - 0.8, door.worldCenter.z], radius: 8.5, source: 'door' });
  }

  private triggerIntercomLure(item: InteractableDef): void {
    const ringPos = item.ringTargetPos ?? item.position;
    eventBus.emit('audio:sfx', { id: 'circuit_connect', pitch: 1.1 });
    eventBus.emit('audio:sfx', { id: 'phone_ring', position: [ringPos.x, ringPos.y, ringPos.z], volume: 0.95 });
    eventBus.emit('world:noise', { position: [ringPos.x, ringPos.y, ringPos.z], radius: 17.0, source: 'intercom' });
    eventBus.emit('ui:toast', { text: '弱电短接成功！远端内线电话大响，已将附近安保调离岗位！', kind: 'success' });
  }

  private openSuQingDialogue(item: InteractableDef): void {
    gameState.flags.metSuQing = true;
    const giveBoard = () => {
      if (!gameState.flags.hasPhoneBoard) {
        gameState.addItem('phone_board', 1);
        gameState.flags.hasPhoneBoard = true;
        if (gameState.canAssembleRescuePhone()) gameState.assembleRescuePhone();
        gameState.rebuildObjectives();
      }
    };

    eventBus.emit('dialogue:open', {
      speaker: '苏晴',
      role: 'A栋 3F 被迫翻译 · 受害者',
      text: '嘘——小声点！你是 B栋 204 那个修电路的林彻吧？我听见外面乱了……我这里一直藏着之前一个逃跑失败的兄弟留下的旧款双卡手机主板。豹哥刚把我写进明早五点的转卖名单……你要是真能逃出去，能、能带我一起走吗？',
      choices: [
        {
          id: 'ally_suqing',
          label: '「算你一个！先躲进 3F 废弃杂物暗格，断电后我们在界河老渡口汇合。」',
          sublabel: '约定营救苏晴（分段汇合制，不拖累潜行 + 获得园区财务楼与陈明情报）',
          tone: 'ally',
          onSelect: () => {
            giveBoard();
            gameState.flags.helpedSuQing = true;
            gameState.addDocument('doc_suqing_intel');
            gameState.addPhoneMessage('苏晴（安全屋暗记）', '22:48', '我已躲进 3F 通风杂物暗格，不会乱跑暴露你。情报已交给你，等全园断电后界河渡口见！');
            this.withdrawSuQingSafely(item);
            eventBus.emit('ui:toast', { text: '获得【旧双卡手机主板】与【苏晴的园区绝密情报】！苏晴已安全撤入暗格', kind: 'success' });
          },
        },
        {
          id: 'solo_suqing',
          label: '「主板给我。外面到处是电棍和武装皮卡，多带一个人谁都跑不掉。」',
          sublabel: '独自行动（仅拿取主板，将直接影响最终结局走向）',
          tone: 'cautious',
          onSelect: () => {
            giveBoard();
            gameState.flags.helpedSuQing = false;
            this.withdrawSuQingSafely(item);
            eventBus.emit('ui:toast', { text: '已取得【旧双卡手机主板】。苏晴沉默地退回阴影角落…', kind: 'warn' });
          },
        },
      ],
    });
  }

  /** Staged Rendezvous Companion Safety Rule: Su Qing retreats safely off-path so she NEVER ruins stealth! */
  private withdrawSuQingSafely(item: InteractableDef): void {
    this.suQingWithdrawn = true;
    item.enabled = false;
    this.world.suQingNpc.root.visible = false;
    this.pickedUpIds.add(item.id);
  }

  private handleTeaSpike(item: InteractableDef): void {
    if (!gameState.hasItem('sedative')) {
      eventBus.emit('ui:toast', { text: '没有安眠药剂——先去 2F 西南角茶水间寻找【强效安眠滴剂】！', kind: 'warn' });
      return;
    }
    gameState.consumeItem('sedative', 1);
    gameState.flags.baoGeSpiked = true;
    item.enabled = false;
    this.pickedUpIds.add(item.id);
    this.baoGeDrinkTimer = 1.0;
    eventBus.emit('audio:sfx', { id: 'tea_pour' });
    eventBus.emit('ui:toast', { text: '已悄悄把安眠滴剂倒入豹哥茶杯！退到暗处或更衣柜等他回来喝茶…', kind: 'success' });
  }

  private handleSignalTerminal(): void {
    if (gameState.flags.signalSent) {
      eventBus.emit('ui:toast', { text: '加密求救坐标已发出！快从 3F 东南侧后勤货梯门撤往地下室营救陈明！', kind: 'info' });
      return;
    }
    if (gameState.canAssembleRescuePhone()) {
      gameState.assembleRescuePhone();
    }
    if (!gameState.hasItem('rescue_phone') && !gameState.flags.assembledRescuePhone) {
      eventBus.emit('ui:toast', {
        text: '缺少可用求救手机！需集齐【苏晴的旧机主板】+【豹哥处的电池与境外SIM卡】',
        kind: 'warn',
      });
      return;
    }

    eventBus.emit('minigame:open', {
      kind: 'signal_bridge',
      targetId: 'b03_signal',
      title: 'B-03 备用光猫 · 跨境基站锁频发信',
      onSuccess: () => this.onSignalSuccess(),
    });
  }

  private onSignalSuccess(): void {
    gameState.flags.signalSent = true;
    gameState.signalBars = 4;
    gameState.clockLabel = '23:55';
    gameState.rebuildObjectives();

    // Unlock 3F Freight Shaft Exit automatically!
    const exitDoor = this.world.doors.get('door_a_freight_exit');
    if (exitDoor) {
      exitDoor.locked = false;
      exitDoor.setLedColor(0x35ff7a);
    }

    eventBus.emit('audio:sfx', { id: 'signal_lock' });
    gameState.addPhoneMessage(
      '边境反诈联勤 · 老周（加密回复）',
      '23:56',
      '【坐标已核实！】金隅园区坐标已锁定。今夜 03:30 界河东侧废弃排污渡口是唯一冲锋舟接应窗口！务必带出犯罪账本与幸存者，切勿硬闯大门！',
    );
    eventBus.emit('ui:toast', {
      text: '✔ 精准坐标已送达边境接应点！收到回复：03:30 界河老渡口撤离！',
      kind: 'success',
    });

    // Dramatic twist: B-03 RF uplink spike triggers compound alert!
    setTimeout(() => {
      eventBus.emit('audio:sfx', { id: 'radio_squelch', volume: 0.9 });
      eventBus.emit('ui:radio', {
        channel: 'CH-1 园区总控（高危）',
        speaker: '雷队长',
        text: 'A栋三楼 B-03 弱电井检测到境外信号发射！三楼立刻封锁排查！把负一楼那个姓陈的给我看紧！',
        duration: 6.5,
        urgent: true,
      });
    }, 1100);

    if (saveManager.canUseCheckpoint(gameState.difficulty)) {
      this.triggerCheckpoint('已发出求救坐标 · B-03信号井');
    }
  }

  private handleAct2Exit(): void {
    if (!gameState.flags.signalSent) {
      eventBus.emit('audio:sfx', { id: 'door_locked' });
      eventBus.emit('ui:toast', { text: '还没向外部发出求救坐标！先进入 3F B-03 弱电信号井发信。', kind: 'warn' });
      return;
    }
    if (this.actCompletedTriggered) return;
    this.actCompletedTriggered = true;
    gameState.flags.act2Completed = true;
    gameState.clockLabel = '00:00';
    gameState.rebuildObjectives();
    eventBus.emit('act:completed', { act: 2 });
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
      act: 2,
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
    gameState.act = 2;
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
    gameState.rebuildObjectives();

    this.player.resetSpawn(data.player.position, data.player.yaw, data.player.pitch);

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

    this.pickedUpIds = new Set(data.world.pickedUpIds);
    for (const it of this.world.interactables) {
      if (this.pickedUpIds.has(it.id)) {
        it.enabled = false;
        if (it.mesh) it.mesh.visible = false;
      }
    }
    if (gameState.flags.metSuQing) {
      this.world.suQingNpc.root.visible = false;
      this.suQingWithdrawn = true;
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
      g.rig.root.rotation.y = g.yaw;
    }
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
      if (to.length() <= range && forward.dot(to.normalize()) > 0.65) {
        g.receiveMeleeHit(damage, this.player.position);
        if (g.id === 'a_baoge' && g.knockedOut) gameState.flags.baoGeNeutralized = true;
        eventBus.emit('world:noise', { position: [g.position.x, g.position.y, g.position.z], radius: 10.5, source: 'combat' });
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
            g.stunByTaserSilent();
            if (g.id === 'a_baoge') gameState.flags.baoGeNeutralized = true;
          }
          return;
        }
      }
      eventBus.emit('audio:sfx', { id: 'stun_zap', volume: 0.45 });
      eventBus.emit('ui:toast', { text: '电击棍未触及目标（未消耗电量）', kind: 'info' });
      return;
    }

    const range = kind === 'pepper' ? 4.6 : 4.2;
    const dur = kind === 'pepper' ? 5.5 : 4.0;
    const reason = kind === 'pepper' ? '辣椒水喷雾' : '干粉浓烟';
    for (const g of this.guards) {
      if (g.knockedOut) continue;
      const center = g.position.clone().add(new THREE.Vector3(0, 1.25, 0));
      const to = center.sub(origin);
      if (to.length() <= range && forward.dot(to.normalize()) > 0.55) {
        g.blindBySpray(dur, reason);
      }
    }
  }

  update(dt: number, elapsedTime: number): void {
    for (const d of this.world.doors.values()) d.update(dt);
    for (const fl of this.world.lights.values()) fl.update(elapsedTime);
    if (!this.suQingWithdrawn) {
      this.world.suQingNpc.update(dt, this.player.position);
    }

    // Rain particle drop
    const rainAttr = this.world.rainPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < rainAttr.count; i++) {
      let y = rainAttr.getY(i) - 17.5 * dt;
      if (y < 0) y = 17.5;
      rainAttr.setY(i, y);
    }
    rainAttr.needsUpdate = true;

    // Live Cellular Signal Strength inside 3F B-03 Weak-Current Signal Well!
    const sigDist = this.player.position.distanceTo(this.world.signalZoneCenter);
    if (gameState.flags.signalSent) {
      gameState.signalBars = 4;
    } else if (sigDist < 4.5 && this.player.position.y > 7.0) {
      gameState.signalBars = 3;
    } else if (sigDist < 8.5 && this.player.position.y > 7.0) {
      gameState.signalBars = 1;
    } else {
      gameState.signalBars = 0;
    }

    // Spiked Tea Trigger: once Bao Ge pauses near his executive desk after cup is spiked, he drinks and passes out!
    if (gameState.flags.baoGeSpiked && !this.baoGe.knockedOut && this.baoGe.state !== 'lockdown') {
      if (this.baoGe.position.distanceTo(this.world.baoGeDeskPos) < 2.2) {
        this.baoGeDrinkTimer += dt;
        if (this.baoGeDrinkTimer >= 3.2) {
          this.baoGe.fallAsleepFromSedative();
          gameState.flags.baoGeNeutralized = true;
        }
      }
    }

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
