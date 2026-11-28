import * as THREE from 'three';
import { BuiltAct3World } from '../world/BasementCanteenBuilder';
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

export class Act3Controller {
  readonly guards: GuardAI[] = [];
  readonly security = new SecuritySystem();
  private pickedUpIds = new Set<string>();
  private chenWithdrawn = false;
  private actCompletedTriggered = false;

  constructor(
    private scene: THREE.Scene,
    private world: BuiltAct3World,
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

    const mk = (id: string, name: string, route: THREE.Vector3[], variant: 'patrol' | 'officer', hp = 100) => {
      const g = new GuardAI(id, name, route, variant);
      g.health = hp;
      g.onRestoreBreaker = (bid) => {
        this.security.toggleBreaker(this.world, this.collision, bid, this.guards, this.nav, true);
      };
      g.onOpenDoorNear = openDoorNear;
      this.scene.add(g.rig.root);
      this.guards.push(g);
      return g;
    };

    mk('c_guard_canteen', '食堂巡逻·阿虎', this.world.patrolRoutes.guardCanteen, 'patrol');
    mk('c_guard_bay', '装卸保安·老三', this.world.patrolRoutes.guardLoading, 'patrol');
    mk('c_guard_b1', '黑屋看守·铁头', this.world.patrolRoutes.guardB1, 'officer', 130);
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
      return { label: '推开柜门离开更衣柜', sublabel: '确认走廊安全再离开', key: 'F', kind: 'exit_locker' };
    }
    if (gameState.draggingBodyId) {
      return { label: '放下昏迷人员', sublabel: '藏匿在暗角或杂物间内', key: 'F', kind: 'drag' };
    }

    for (const g of this.guards) {
      if (g.canBeTakenDownBy(this.player)) {
        return { label: `无声勒晕 ${g.name}`, sublabel: '从背后迅速制服，避免拉响警报', key: 'F', kind: 'takedown', guard: g };
      }
      if (g.knockedOut && this.player.position.distanceTo(g.position) < 2.0) {
        return { label: `拖拽隐藏 ${g.name}`, sublabel: '防止巡逻发现', key: 'F', kind: 'drag', guard: g };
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
      if (door) label = door.locked ? `${door.title}（已上锁）` : door.open ? `关闭 ${door.title}` : `打开 ${door.title}`;
    } else if (best.kind === 'breaker' && best.targetId) {
      const brk = this.world.breakers.get(best.targetId);
      if (brk) label = brk.powered ? `拉断 ${brk.label}` : `合上 ${brk.label}`;
    } else if (best.kind === 'npc' && best.targetId === 'ahkun') {
      sublabel = gameState.flags.tradedWithAhKun
        ? '阿坤：快去 B1 救陈明，凌晨三点冷链货车见！'
        : gameState.hasItem('ahkun_meds')
          ? '归还降压药盒与债条 → 换取保安蓝制服 + 地牢钥匙 + 货车路线！'
          : '低声打听 B1 禁闭室与出园货车路线';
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
      case 'act3_exit':
        this.handleAct3Exit();
        break;
      case 'breaker':
        this.security.toggleBreaker(this.world, this.collision, item.targetId!, this.guards, this.nav, false);
        break;
      case 'cctv_junction':
        eventBus.emit('minigame:open', {
          kind: 'circuit',
          targetId: 'cctv_c',
          title: '食堂与 B1 地下监控弱电盒 · 环路劫持',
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
        if (item.targetId === 'ahkun') this.openAhKunDialogue();
        else if (item.targetId === 'chenming') this.openChenMingDialogue(item);
        break;
      case 'locker':
        if (item.hidePos && item.exitPos) {
          gameState.hidingSpotId = item.id;
          this.player.enterLocker(item.hidePos, item.exitPos, item.hideYaw ?? 0);
        }
        break;
      case 'checkpoint':
        this.triggerCheckpoint(item.targetId ?? '后勤/地下暗格');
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

    if (id === 'blue_card') {
      gameState.flags.hasBlueCard = true;
      gameState.rebuildObjectives();
      const exitDoor = this.world.doors.get('door_c_exit');
      exitDoor?.setLedColor(0x35ff7a);
      eventBus.emit('ui:toast', { text: '已夺取【物业安保门禁蓝卡】！可刷开 1F 装卸区重门前往第四幕！', kind: 'success' });
    } else if (id === 'ahkun_meds') {
      eventBus.emit('ui:toast', { text: '已找到阿坤的降压药与债条！快回 1F 后厨交给他完成交易！', kind: 'success' });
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
      if (door.lockMethod === 'key_cell') {
        if (gameState.hasItem('cell_key')) {
          door.locked = false;
          this.toggleDoor(door);
          eventBus.emit('audio:sfx', { id: 'lockpick_unlock', position: [door.worldCenter.x, door.worldCenter.y, door.worldCenter.z] });
          eventBus.emit('ui:toast', { text: '已使用阿坤偷配的铜钥匙无声打开 03 号禁闭铁门！', kind: 'success' });
          return;
        }
        eventBus.emit('minigame:open', {
          kind: 'lockpick',
          targetId: door.id,
          title: '机械撬锁 · 03号地下禁闭铁门',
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

  private toggleDoor(door: NonNullable<ReturnType<BuiltAct3World['doors']['get']>>): void {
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
    eventBus.emit('ui:toast', { text: '内线短接响铃成功！1F 装卸保安正前往排查！', kind: 'success' });
  }

  private openAhKunDialogue(): void {
    gameState.flags.metAhKun = true;
    if (gameState.flags.tradedWithAhKun) {
      eventBus.emit('dialogue:open', {
        speaker: '阿坤',
        role: '1F 食堂帮工 · 秘密交易人',
        text: '兄弟，保安蓝制服穿好了手千万别露家伙！凌晨三点冷链货车走东侧装卸口，你要是真拉黑了全园配电房，我替你掀开篷布留条缝！',
        choices: [{ id: 'ok', label: '「多谢坤哥，保重。」', onSelect: () => {} }],
      });
      return;
    }

    if (gameState.hasItem('ahkun_meds')) {
      eventBus.emit('dialogue:open', {
        speaker: '阿坤',
        role: '1F 食堂帮工 · 秘密交易人',
        text: '你、你真的把我的降压药和赌债借条从值班室偷回来了？！太谢谢你了……按说好的，这三样东西全归你：一套备用【物业安保深蓝制服】、我送饭偷配的【B1黑屋铜钥匙】，还有凌晨 03:00 冷链垃圾车出园的暗门时刻表！',
        choices: [
          {
            id: 'complete_trade',
            label: '「成交。帮我保密，如果今晚全园断电，替我们留条出路。」',
            sublabel: '升级伪装为【安保蓝制服】+ 获得【黑屋钥匙】+ 解锁第五幕【冷链货车线】',
            tone: 'ally',
            onSelect: () => {
              gameState.consumeItem('ahkun_meds', 1);
              gameState.disguise = 'guard';
              gameState.addItem('cell_key', 1);
              gameState.addDocument('doc_truck_route');
              gameState.flags.tradedWithAhKun = true;
              gameState.flags.unlockedTruckRoute = true;
              gameState.rebuildObjectives();
              eventBus.emit('audio:sfx', { id: 'keypad_success' });
              eventBus.emit('ui:toast', {
                text: '交易达成！伪装升级为【安保深蓝制服】+ 获得黑屋钥匙 + 解锁第五幕货车路线！',
                kind: 'success',
              });
            },
          },
        ],
      });
      return;
    }

    eventBus.emit('dialogue:open', {
      speaker: '阿坤',
      role: '1F 食堂帮工',
      text: '嘘……别出声！我看见你是从楼上摸下来的。你想下 B1 救那个姓陈的会计？下面黑屋看守“铁头”手里有电棍，而且 03 号铁门上了重锁。西南角【1F 装卸值班室】扣了我的降压药和借条——你帮我偷回来，我给你物业保安蓝制服、黑屋铜钥匙，再告诉你凌晨出园冷链车的路线！',
      choices: [
        {
          id: 'accept_ahkun',
          label: '「一言为定，我去西南角装卸值班室把你的药和债条拿回来。」',
          sublabel: '接取阿坤交易支线（高回报：高级安保伪装 + 免撬锁钥匙 + 终章货车线）',
          tone: 'ally',
          onSelect: () => {
            eventBus.emit('ui:toast', { text: '前往 1F 西南角【装卸值班室】替阿坤取回降压药与债条', kind: 'info' });
          },
        },
        {
          id: 'later_ahkun',
          label: '「我先看看情况。」',
          onSelect: () => {},
        },
      ],
    });
  }

  private openChenMingDialogue(item: InteractableDef): void {
    gameState.flags.metChenMing = true;
    eventBus.emit('dialogue:open', {
      speaker: '陈明',
      role: 'B栋 204 同屋会计 · 被囚于 B1 03号黑屋',
      text: '林彻？！你真的冲进黑屋来了……雷队长刚才把我腿打伤了，但我死死咬住没说出账本 U 盘藏在哪儿！这是我拼出的半片【洗钱流水加密 U 盘】，另外行政楼总监保险柜密码是【3806】。我腿不利索，肯定拖累你冲配电房……',
      choices: [
        {
          id: 'rescue_chen',
          label: '「废话少说！我先给你简单固定，你从排水泵房干检修道爬去安全暗格，断电后界河渡口汇合！」',
          sublabel: '营救陈明（分段汇合制：绝不乱跑添堵 + 获得加密 U 盘 + 真结局必备条件）',
          tone: 'ally',
          onSelect: () => {
            gameState.flags.rescuedChenMing = true;
            gameState.flags.hasLedgerUsbPart = true;
            gameState.addItem('ledger_usb_part', 1);
            gameState.addDocument('doc_launder_ledger_clue');
            gameState.addPhoneMessage('陈明（已潜入泵房安全暗格）', '00:42', '我已顺利钻进检修暗格藏好，绝不连累你！别忘了行政楼总监室保险柜密码【3806】，断电风暴响起后我们界河渡口见！');
            this.withdrawChenSafely(item);
            gameState.rebuildObjectives();
            eventBus.emit('audio:sfx', { id: 'checkpoint' });
            eventBus.emit('ui:toast', { text: '成功营救陈明！他已安全潜入检修暗格，你获得【洗钱账本加密 U 盘】！', kind: 'success' });
          },
        },
        {
          id: 'leave_chen',
          label: '「你的伤根本撑不过雷暴夜。把 U 盘给我，只要我活着出去，一定会带警方来端了这里。」',
          sublabel: '仅带走证据 U 盘，放弃立即营救陈明（将直接影响最终结局走向）',
          tone: 'cautious',
          onSelect: () => {
            gameState.flags.rescuedChenMing = false;
            gameState.flags.hasLedgerUsbPart = true;
            gameState.addItem('ledger_usb_part', 1);
            gameState.addDocument('doc_launder_ledger_clue');
            item.enabled = false;
            this.pickedUpIds.add(item.id);
            gameState.rebuildObjectives();
            eventBus.emit('ui:toast', { text: '已带走【洗钱账本加密 U 盘】。陈明沉默着靠回潮湿墙角…', kind: 'warn' });
          },
        },
      ],
    });
  }

  /** Staged Rendezvous Safety Rule: Chen Ming retreats into dry pump duct — never blocks player or triggers alerts! */
  private withdrawChenSafely(item: InteractableDef): void {
    this.chenWithdrawn = true;
    item.enabled = false;
    this.world.chenMingNpc.root.visible = false;
    this.pickedUpIds.add(item.id);
  }

  private handleAct3Exit(): void {
    if (!gameState.flags.hasBlueCard) {
      eventBus.emit('audio:sfx', { id: 'door_locked' });
      eventBus.emit('ui:toast', { text: '重门需要【物业安保门禁蓝卡】！先下 B1 地下禁闭室审讯值班台夺取蓝卡。', kind: 'warn' });
      return;
    }
    if (this.actCompletedTriggered) return;
    this.actCompletedTriggered = true;
    gameState.flags.act3Completed = true;
    gameState.clockLabel = '01:30';
    gameState.rebuildObjectives();
    eventBus.emit('audio:sfx', { id: 'keypad_success' });
    eventBus.emit('act:completed', { act: 3 });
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
      act: 3,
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
    gameState.act = 3;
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
    if (gameState.flags.rescuedChenMing) {
      this.world.chenMingNpc.root.visible = false;
      this.chenWithdrawn = true;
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
    for (const g of this.guards) g.hearNoise(v, radius, source, this.nav, this.collision);
  }

  onPlayerMeleeCheck(origin: THREE.Vector3, forward: THREE.Vector3, range: number, damage: number): void {
    for (const g of this.guards) {
      if (g.knockedOut) continue;
      const center = g.position.clone().add(new THREE.Vector3(0, 1.25, 0));
      const to = center.sub(origin);
      if (to.length() <= range && forward.dot(to.normalize()) > 0.65) {
        g.receiveMeleeHit(damage, this.player.position);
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
          if (gameState.consumeItem('stun_baton', 1)) g.stunByTaserSilent();
          return;
        }
      }
      eventBus.emit('audio:sfx', { id: 'stun_zap', volume: 0.45 });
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
    for (const d of this.world.doors.values()) d.update(dt);
    for (const fl of this.world.lights.values()) fl.update(elapsedTime);
    this.world.ahKunNpc.update(dt, this.player.position);
    if (!this.chenWithdrawn) this.world.chenMingNpc.update(dt, this.player.position);

    const rainAttr = this.world.rainPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < rainAttr.count; i++) {
      let y = rainAttr.getY(i) - 18.0 * dt;
      if (y < 0) y = 13.5;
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
