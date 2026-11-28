import * as THREE from 'three';
import { BuiltAct5World } from '../world/PerimeterRiverBuilder';
import { InteractableDef } from '../world/WorldTypes';
import { CollisionWorld } from '../world/CollisionWorld';
import { NavGraph } from '../world/NavGraph';
import { PlayerController } from '../entities/PlayerController';
import { GuardAI } from '../entities/GuardAI';
import { SecuritySystem } from '../entities/SecuritySystem';
import { gameState } from '../core/GameState';
import { eventBus } from '../core/EventBus';
import { CHECKPOINT_SLOT_ID, saveManager, SaveSlotData, WorldSnapshot } from '../core/SaveManager';
import { ActivePrompt } from './Act1Controller';

export class Act5Controller {
  readonly guards: GuardAI[] = [];
  readonly security = new SecuritySystem();
  private pickedUpIds = new Set<string>();
  private pickupShotCooldown = 0;
  private lightningTimer = 5.5;
  private lightningFlash = 0;
  private endingTriggered = false;

  constructor(
    private scene: THREE.Scene,
    private world: BuiltAct5World,
    private collision: CollisionWorld,
    private nav: NavGraph,
    private player: PlayerController,
  ) {
    this.spawnGuards();
    this.syncAllyPresence();
    this.applyDifficultyVisibility();
  }

  private spawnGuards(): void {
    const mk = (id: string, name: string, route: THREE.Vector3[], variant: 'patrol' | 'officer') => {
      const g = new GuardAI(id, name, route, variant);
      this.scene.add(g.rig.root);
      this.guards.push(g);
      return g;
    };
    mk('e_guard_w', '高墙武装哨·西', this.world.patrolRoutes.guardWest, 'officer');
    mk('e_guard_e', '高墙武装哨·东', this.world.patrolRoutes.guardEast, 'officer');
    mk('e_guard_j', '河岸巡逻兵', this.world.patrolRoutes.guardJungle, 'officer');
  }

  private syncAllyPresence(): void {
    if (this.world.chenMingNpc) this.world.chenMingNpc.root.visible = gameState.flags.rescuedChenMing;
    if (this.world.suQingNpc) this.world.suQingNpc.root.visible = gameState.flags.helpedSuQing;
  }

  applyDifficultyVisibility(): void {
    const allowCp = saveManager.canUseCheckpoint(gameState.difficulty);
    for (const m of this.world.checkpointMeshes) m.visible = allowCp;
    for (const it of this.world.interactables) {
      if (it.kind === 'checkpoint') it.enabled = allowCp;
    }
  }

  findBestPrompt(): ActivePrompt | null {
    for (const g of this.guards) {
      if (g.canBeTakenDownBy(this.player)) {
        return { label: `无声制服 ${g.name}`, sublabel: '背后放倒迅速突围', key: 'F', kind: 'takedown', guard: g };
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
      if (dot < 0.55) continue;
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
    if (prompt.kind === 'takedown' && prompt.guard) {
      prompt.guard.knockOutSilent();
      return;
    }
    const item = prompt.interactable;
    if (!item) return;

    switch (item.kind) {
      case 'route_culvert':
        this.executeRouteCulvert(item);
        break;
      case 'route_truck':
        this.executeRouteTruck(item);
        break;
      case 'route_fire':
        this.executeRouteFire(item);
        break;
      case 'pier_beacon':
        this.triggerPierFinalDecision();
        break;
      case 'checkpoint':
        this.triggerCheckpoint(item.targetId ?? '外围起跑点');
        break;
    }
  }

  private executeRouteCulvert(item: InteractableDef): void {
    if (!gameState.hasItem('bolt_cutter') && !gameState.hasItem('wire_pick')) {
      eventBus.emit('ui:toast', { text: '缺少绝缘断线钳！可改走东侧【路线C：仓库火警】或【路线B：冷链货车】！', kind: 'warn' });
      return;
    }
    item.enabled = false;
    this.world.culvertGateMesh.visible = false;
    this.collision.setColliderEnabled('col_route_culvert', false);
    this.pickedUpIds.add(item.id);
    gameState.flags.perimeterBreached = true;
    gameState.flags.escapeRouteUsed = 'culvert';
    gameState.rebuildObjectives();
    eventBus.emit('audio:sfx', { id: 'wire_cut', volume: 1.0 });
    eventBus.emit('ui:toast', { text: '✔【路线A：排污暗渠线】失压电子围栏已剪开！快钻出高墙冲向香蕉林界河渡口！', kind: 'success' });
  }

  private executeRouteTruck(item: InteractableDef): void {
    if (!gameState.flags.unlockedTruckRoute) {
      eventBus.emit('ui:toast', {
        text: '未在第三幕与阿坤完成交易，冷链车司机拒绝放行！请改走【路线A：西侧暗渠】或【路线C：仓库火警】',
        kind: 'warn',
      });
      return;
    }
    if (gameState.disguiseBlownReason) {
      eventBus.emit('ui:toast', {
        text: `外观破绽（${gameState.disguiseBlownReason}）无法混上货车！请先按 [H] 收起违禁物并止血！`,
        kind: 'warn',
      });
      return;
    }
    item.enabled = false;
    this.pickedUpIds.add(item.id);
    gameState.flags.perimeterBreached = true;
    gameState.flags.escapeRouteUsed = 'truck';
    gameState.rebuildObjectives();

    // Teleport cleanly past the perimeter checkpoint into the East Banana Plantation clearing!
    this.player.resetSpawn([11.5, 0.0, -12.5], 0, 0);
    eventBus.emit('audio:sfx', { id: 'van_rumble', volume: 0.9 });
    eventBus.emit('ui:toast', {
      text: '✔【路线B：冷链货车伪装线】阿坤帮你拉上篷布冲过高墙哨卡！已跳车切入香蕉林，小心前方武装皮卡车灯！',
      kind: 'success',
    });
  }

  private executeRouteFire(item: InteractableDef): void {
    item.enabled = false;
    this.pickedUpIds.add(item.id);
    this.world.fireGroup.visible = true;
    this.world.fireLight.intensity = 8.5;
    this.world.sideGateMesh.visible = false;
    this.collision.setColliderEnabled('col_route_sidegate', false);
    gameState.flags.perimeterBreached = true;
    gameState.flags.escapeRouteUsed = 'fire';
    gameState.rebuildObjectives();

    eventBus.emit('audio:sfx', { id: 'fire_ignite', volume: 1.0 });
    eventBus.emit('audio:sfx', { id: 'radio_squelch', volume: 0.9 });
    eventBus.emit('ui:radio', {
      channel: '全园火警频道',
      speaker: '外围哨兵',
      text: '东侧装卸仓库着大火了！高墙巡逻全部过去灭火，别让火烧到油库！',
      duration: 5.5,
      urgent: true,
    });

    // Pull BOTH perimeter guards right to the burning warehouse!
    const firePos = new THREE.Vector3(6.5, 0, 2.5);
    for (const g of this.guards) {
      if (g.id !== 'e_guard_j') g.hearNoise(firePos, 35, 'decoy', this.nav, this.collision);
    }
    eventBus.emit('ui:toast', { text: '✔【路线C：火警混乱线】仓库大火已引走高墙守卫，中门已开！直冲香蕉林！', kind: 'success' });
  }

  private triggerPierFinalDecision(): void {
    if (this.endingTriggered) return;
    eventBus.emit('audio:sfx', { id: 'boat_engine', volume: 0.9 });
    eventBus.emit('audio:sfx', { id: 'signal_lock', volume: 0.85 });

    const allies: string[] = [];
    if (gameState.flags.rescuedChenMing) allies.push('陈明');
    if (gameState.flags.helpedSuQing) allies.push('苏晴');
    const allyNote =
      allies.length === 2
        ? '芦苇丛里，陈明与苏晴按约定冲上木栈道与你汇合！'
        : allies.length === 1
          ? `芦苇丛里，${allies[0]}按约定跑上栈道与你汇合！`
          : '只有你孤身一人站在风雨飘摇的木栈道尽头。';

    const hasEvidence = gameState.flags.hasMasterEvidence;
    const isTrueEndingReady = gameState.flags.rescuedChenMing && gameState.flags.helpedSuQing && hasEvidence;

    eventBus.emit('dialogue:open', {
      speaker: '老周（边境接应冲锋舟）',
      role: '界河废弃木栈渡口 · 最终撤离抉择',
      text: `三短三长摩斯灯光已确认！冲锋舟全速靠岸！${allyNote} 远处橡胶林里武装皮卡的红蓝顶灯正疯狂逼近——快做决定！`,
      choices: [
        {
          id: 'board_boat',
          label: isTrueEndingReady
            ? '「全员登艇！陈明、苏晴先上，总账本和护照都在我怀里——全速离开金隅！」'
            : '「立刻登艇撤离！趁武装皮卡还没包抄过来，驶离这片地狱！」',
          sublabel: isTrueEndingReady
            ? '触发真结局【破晓雷霆】（全员生还 + 完整总账铁证捣毁金隅园区）'
            : '触发幸存结局【孤身渡河】（生还脱险，但因未齐救同伴或证据不全留有遗憾）',
          tone: 'ally',
          onSelect: () => {
            this.completeFinale(isTrueEndingReady ? 'true' : 'survivor');
          },
        },
        {
          id: 'sacrifice_rearguard',
          label: '「把手机和所有账本铁证先扔上接应艇！我去东侧点燃强光信号引开武装皮卡，替大家殿后！」',
          sublabel: '触发悲壮结局【火种未灭】（以自身殿后换取罪证与同伴 100% 安全送出）',
          tone: 'cautious',
          onSelect: () => {
            this.completeFinale('sacrifice');
          },
        },
      ],
    });
  }

  private completeFinale(ending: 'true' | 'survivor' | 'sacrifice'): void {
    this.endingTriggered = true;
    gameState.liveCountdownActive = false;
    gameState.flags.endingAchieved = ending;
    gameState.clockLabel = '03:28';
    gameState.rebuildObjectives();
    const route = gameState.flags.escapeRouteUsed === 'none' ? 'culvert' : gameState.flags.escapeRouteUsed;
    eventBus.emit('act:completed', { act: 5, ending, route });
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
      doors: [],
      breakers: {},
      camerasHijacked: [],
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
      act: 5,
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
    gameState.act = 5;
    gameState.actTitle = data.actTitle;
    gameState.clockLabel = data.clockLabel;
    gameState.liveCountdownActive = true;
    gameState.liveCountdownSeconds = 300;
    gameState.health = data.player.health;
    gameState.stamina = data.player.stamina;
    gameState.bleeding = data.player.bleeding;
    gameState.disguise = data.player.disguise;
    gameState.inventory = data.inventory.map((i) => ({ ...i }));
    gameState.quickSlots = [...data.quickSlots];
    gameState.documents = new Set(data.documents);
    gameState.flags = { ...data.flags };
    gameState.rebuildObjectives();
    this.player.resetSpawn(data.player.position, data.player.yaw, data.player.pitch);
    this.syncAllyPresence();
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
        if (to.length() <= 2.35 && forward.dot(to.normalize()) > 0.62 && gameState.consumeItem('stun_baton', 1)) {
          g.stunByTaserSilent();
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
    if (this.endingTriggered) return;

    // STRICT v2.0 LIVE COUNTDOWN (ONLY IN ACT 5!)
    if (gameState.liveCountdownActive) {
      gameState.liveCountdownSeconds = Math.max(0, gameState.liveCountdownSeconds - dt);
      const mins = Math.floor(gameState.liveCountdownSeconds / 60);
      const secs = Math.floor(gameState.liveCountdownSeconds % 60);
      gameState.clockLabel = `倒计时 ${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

      if (gameState.liveCountdownSeconds <= 0) {
        eventBus.emit('player:captured', {
          reason: '超过 03:30 接应窗口，冲锋舟被迫撤离、武装车队合围河岸',
          causeHint: '可优先利用西侧断线钳排污暗渠或东侧阿坤冷链货车快速突破高墙，冲向北侧界河木栈道！',
        });
        return;
      }
    }

    // Sweeping Dual Watchtower Volumetric Searchlights
    if (this.world.watchtower) {
      this.world.watchtower.searchlightHead.rotation.y = Math.sin(elapsedTime * 0.45) * 0.72 + 0.3;
      this.world.watchtower.searchlightHead.rotation.x = 0.32;
      this.world.watchtower.beamMat.uniforms.uTime.value = elapsedTime;
    }
    this.world.watchtowerRight.searchlightHead.rotation.y = -Math.sin(elapsedTime * 0.39 + 1.2) * 0.72 - 0.3;
    this.world.watchtowerRight.searchlightHead.rotation.x = 0.32;
    this.world.watchtowerRight.beamMat.uniforms.uTime.value = elapsedTime;

    // Moving Armed Patrol Pickup Truck in Banana Plantation (Z = -24.5)
    const pk = this.world.armedPickup;
    pk.x += pk.dir * 6.8 * dt;
    if (pk.x > 19) {
      pk.x = 19;
      pk.dir = -1;
    } else if (pk.x < -19) {
      pk.x = -19;
      pk.dir = 1;
    }
    pk.group.position.x = pk.x;
    pk.group.rotation.y = pk.dir === 1 ? 0 : Math.PI;
    pk.strobeMat.emissiveIntensity = Math.sin(elapsedTime * 16) > 0 ? 4.0 : 0.4;
    pk.beamMat.uniforms.uTime.value = elapsedTime;

    // Pickup Headlight Beam Threat Check (Duck behind mud berms or stay outside Z ∈ [-27.5..-21.5]!)
    this.pickupShotCooldown = Math.max(0, this.pickupShotCooldown - dt);
    const inFrontOfTruck = pk.dir === 1 ? this.player.position.x > pk.x && this.player.position.x < pk.x + 15.5 : this.player.position.x < pk.x && this.player.position.x > pk.x - 15.5;
    if (inFrontOfTruck && Math.abs(this.player.position.z - pk.z) < 2.8) {
      const truckEye = new THREE.Vector3(pk.x, 1.35, pk.z);
      if (this.collision.hasLineOfSight(truckEye, this.player.getEyePosition()) && this.pickupShotCooldown <= 0) {
        this.pickupShotCooldown = 1.4;
        const dmg = 28 * gameState.profile.damageMultiplier;
        gameState.health = Math.max(0, gameState.health - dmg);
        gameState.bleeding = true;
        eventBus.emit('audio:sfx', { id: 'gunshot_warning', position: [pk.x, 1.5, pk.z], volume: 1.0 });
        eventBus.emit('player:damaged', { amount: dmg, bleed: true, source: '武装巡逻皮卡' });
        eventBus.emit('ui:toast', { text: '⚠ 暴露在武装皮卡车灯下遭鸣枪扫射！快蹲下躲到土坡后！', kind: 'danger' });
        if (gameState.health <= 0) {
          eventBus.emit('player:captured', {
            reason: '在香蕉林泥路暴露于武装皮卡车灯下中弹倒地',
            causeHint: '武装皮卡沿 Z=-24 泥路往返巡逻，等车灯光锥扫过去或蹲在土坡后方再快速横穿！',
          });
          return;
        }
      }
    }

    // Lightning, swaying palms, boat bobbing & storm rain
    this.lightningTimer -= dt;
    if (this.lightningTimer <= 0) {
      this.lightningTimer = 8 + Math.random() * 12;
      this.lightningFlash = 1.0;
    }
    if (this.lightningFlash > 0) {
      this.lightningFlash = Math.max(0, this.lightningFlash - dt * 3.8);
      this.world.moonLight.intensity = 0.95 + this.lightningFlash * 4.5;
    }

    this.world.rescueBoat.position.y = -0.05 + Math.sin(elapsedTime * 2.5) * 0.1;
    this.world.palmTrees.forEach((palm, i) => {
      palm.rotation.z = Math.sin(elapsedTime * 1.9 + i * 0.9) * 0.065;
    });
    if (this.world.fireGroup.visible) {
      this.world.fireLight.intensity = 7.5 + Math.sin(elapsedTime * 14) * 2.0;
    }
    if (this.world.chenMingNpc?.root.visible) this.world.chenMingNpc.update(dt, this.player.position);
    if (this.world.suQingNpc?.root.visible) this.world.suQingNpc.update(dt, this.player.position);

    const rainAttr = this.world.rainPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < rainAttr.count; i++) {
      let y = rainAttr.getY(i) - 22.5 * dt;
      if (y < 0) y = 19.5;
      rainAttr.setY(i, y);
    }
    rainAttr.needsUpdate = true;

    let worstLevel: 'relaxed' | 'suspicious' | 'searching' | 'lockdown' = 'searching';
    let maxSusp = 40;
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
