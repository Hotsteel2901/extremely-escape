import * as THREE from 'three';
import { textureForge } from './assets/TextureForge';
import { audioEngine } from './audio/AudioEngine';
import { Difficulty, eventBus } from './core/EventBus';
import { gameState } from './core/GameState';
import { InputManager } from './core/InputManager';
import { CHECKPOINT_SLOT_ID, saveManager, SaveSlotData } from './core/SaveManager';
import { settingsStore } from './core/Settings';
import { PlayerController } from './entities/PlayerController';
import { Act1Controller } from './systems/Act1Controller';
import { Act2Controller } from './systems/Act2Controller';
import { Act3Controller } from './systems/Act3Controller';
import { Act4Controller } from './systems/Act4Controller';
import { Act5Controller } from './systems/Act5Controller';
import { IntroSequence } from './systems/IntroSequence';
import { UIManager } from './ui/UIManager';
import { buildAct1World } from './world/BuildingBBuilder';
import { buildAct2World } from './world/BuildingABuilder';
import { buildAct3World } from './world/BasementCanteenBuilder';
import { buildAct4World } from './world/AdminPowerBuilder';
import { buildAct5World } from './world/PerimeterRiverBuilder';
import { SharedBuiltWorld } from './world/WorldTypes';
import { CollisionWorld } from './world/CollisionWorld';
import { NavGraph } from './world/NavGraph';

type ActNumber = 1 | 2 | 3 | 4 | 5;
type ActiveController = Act1Controller | Act2Controller | Act3Controller | Act4Controller | Act5Controller;

class ExtremelyEscapeApp {
  private canvas: HTMLCanvasElement;
  private uiRoot: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;

  private input = new InputManager();
  private collision = new CollisionWorld();
  private nav = new NavGraph();
  private intro = new IntroSequence();
  private ui: UIManager;

  private currentAct: ActNumber = 1;
  private world: SharedBuiltWorld | null = null;
  private player: PlayerController | null = null;
  private controller: ActiveController | null = null;

  private lastFrameTime = performance.now();
  private elapsedTime = 0;
  private fpsSmoothed = 60;
  private menuOrbitAngle = 0;

  constructor() {
    this.canvas = document.getElementById('webgl-canvas') as HTMLCanvasElement;
    this.uiRoot = document.getElementById('ui-root') as HTMLElement;

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x070d14);
    this.scene.fog = new THREE.FogExp2(0x0a131d, 0.032);

    this.camera = new THREE.PerspectiveCamera(
      settingsStore.get().fov,
      window.innerWidth / window.innerHeight,
      0.08,
      120,
    );

    this.ui = new UIManager(this.uiRoot, {
      onStartNewGame: (diff) => this.startNewGame(diff),
      onStartActDirect: (act, diff) => this.startActDirect(act, diff),
      onProceedToAct: (act) => this.proceedToNextAct(act),
      onLoadSave: (slot) => this.loadSaveSlot(slot),
      onManualSaveSlot: (slotId) => this.saveManualSlot(slotId),
      onResumeGameplay: () => this.resumeGameplay(),
      onReturnToMenu: () => this.returnToMenu(),
      onCloseOverlayToGameplay: () => this.resumeFromOverlay(),
      onRetryCheckpointOrRestart: () => this.retryFromCheckpointOrRestart(),
    });

    this.bindGlobalEvents();
    this.bindInputCallbacks();
    window.addEventListener('resize', () => this.handleResize());
    settingsStore.subscribe(() => this.applyGraphicsSettings());

    void this.boot();
  }

  private async boot(): Promise<void> {
    this.ui.showLoading();
    textureForge.setMaxAnisotropy(this.renderer.capabilities.getMaxAnisotropy());

    await textureForge.bakeAll((done, total, detail) => {
      this.ui.updateLoading(done, total, detail);
    });

    this.rebuildWorld(1);
    this.applyGraphicsSettings();
    this.input.attach(this.canvas);
    this.input.setMode('menu');

    this.ui.hideLoading();
    this.ui.showMainMenu();

    requestAnimationFrame((now) => this.loop(now));
  }

  private rebuildWorld(act: ActNumber): void {
    this.currentAct = act;
    if (this.world) this.scene.remove(this.world.root);
    if (this.controller) {
      for (const g of this.controller.guards) this.scene.remove(g.rig.root);
    }
    if (!this.player) {
      this.player = new PlayerController(this.scene, this.camera);
    }

    if (act === 5) {
      const w5 = buildAct5World(this.collision, this.nav);
      this.world = w5;
      this.scene.add(w5.root);
      this.controller = new Act5Controller(this.scene, w5, this.collision, this.nav, this.player);
    } else if (act === 4) {
      const w4 = buildAct4World(this.collision, this.nav);
      this.world = w4;
      this.scene.add(w4.root);
      this.controller = new Act4Controller(this.scene, w4, this.collision, this.nav, this.player);
    } else if (act === 3) {
      const w3 = buildAct3World(this.collision, this.nav);
      this.world = w3;
      this.scene.add(w3.root);
      this.controller = new Act3Controller(this.scene, w3, this.collision, this.nav, this.player);
    } else if (act === 2) {
      const w2 = buildAct2World(this.collision, this.nav);
      this.world = w2;
      this.scene.add(w2.root);
      this.controller = new Act2Controller(this.scene, w2, this.collision, this.nav, this.player);
    } else {
      const w1 = buildAct1World(this.collision, this.nav);
      this.world = w1;
      this.scene.add(w1.root);
      this.controller = new Act1Controller(this.scene, w1, this.collision, this.nav, this.player);
    }

    this.player.onMeleeHitCheck = (origin, fwd, range, dmg) => {
      this.controller?.onPlayerMeleeCheck(origin, fwd, range, dmg);
    };
    this.player.onTacticalAction = (kind, origin, fwd) => {
      this.controller?.onTacticalAction(kind, origin, fwd);
    };
    this.applyGraphicsSettings();
  }

  private applyGraphicsSettings(): void {
    const s = settingsStore.get();
    const pr = s.quality === 'high' ? Math.min(window.devicePixelRatio, 2) : s.quality === 'medium' ? Math.min(window.devicePixelRatio, 1.5) : 1.0;
    this.renderer.setPixelRatio(pr);
    if (this.world) {
      this.world.rainPoints.visible = true;
      (this.world.rainPoints.material as THREE.PointsMaterial).opacity = s.quality === 'low' ? 0.25 : 0.52;
      this.world.moonLight.castShadow = s.quality !== 'low';
    }
  }

  private startNewGame(difficulty: Difficulty): void {
    audioEngine.unlock();
    gameState.resetForNewGame(difficulty);
    this.rebuildWorld(1);
    this.controller?.applyDifficultyVisibility();
    this.player?.resetSpawn([-11.4, 3.8, -5.8], -Math.PI * 0.45, 0);

    if (difficulty === 'extreme') saveManager.clearCheckpoint();

    // ALWAYS play Cinematic Opening Intro Animation on New Game!
    this.ui.clearAll();
    this.input.setMode('intro');
    audioEngine.setActTheme(1);
    audioEngine.setIndoors(false);
    audioEngine.setBgmMode('intro');

    this.intro.start(this.uiRoot, () => {
      gameState.flags.introPlayed = true;
      this.player?.resetSpawn([-11.4, 3.8, -5.8], -Math.PI * 0.45, 0);
      this.ui.mountHUD();
      audioEngine.setIndoors(true);
      audioEngine.setBgmMode('gameplay');
      this.resumeGameplay();

      if (saveManager.canUseCheckpoint(gameState.difficulty)) {
        this.controller?.triggerCheckpoint('204宿舍 · 突围伊始');
      } else {
        this.ui.pushToast('极境硬核模式：已禁用全部存档点与手动存档，谨慎前行！', 'danger');
      }

      eventBus.emit('ui:subtitle', {
        speaker: '林彻',
        text: '熄灯查房刚过去……先从我床沿拿出自制铁丝针，再看看陈明床铺留下的字条。',
        tone: 'thought',
        duration: 5.5,
      });
    });
  }

  private proceedToNextAct(act: 2 | 3 | 4 | 5): void {
    audioEngine.unlock();
    if (act === 2) gameState.transitionToAct2();
    else if (act === 3) gameState.transitionToAct3();
    else if (act === 4) gameState.transitionToAct4();
    else if (act === 5) gameState.transitionToAct5();
    this.enterActLive(act);
  }

  private startActDirect(act: 2 | 3 | 4 | 5, difficulty: Difficulty): void {
    audioEngine.unlock();
    if (act === 2) gameState.resetForAct2Direct(difficulty);
    else if (act === 3) gameState.resetForAct3Direct(difficulty);
    else if (act === 4) gameState.resetForAct4Direct(difficulty);
    else if (act === 5) gameState.resetForAct5Direct(difficulty);
    if (difficulty === 'extreme') saveManager.clearCheckpoint();
    this.enterActLive(act);
  }

  private enterActLive(act: 2 | 3 | 4 | 5): void {
    this.rebuildWorld(act);
    this.controller?.applyDifficultyVisibility();

    const spawns: Record<2 | 3 | 4 | 5, { pos: [number, number, number]; yaw: number; indoors: boolean; cp: string; line: string }> = {
      2: {
        pos: [-14.2, 0.0, 0.0],
        yaw: -Math.PI / 2,
        indoors: true,
        cp: 'A栋 1F · 第二幕伊始',
        line: '已潜入 A 栋一楼大厅！绕过正面闸机走北侧后勤廊，上 3F 找苏晴拿旧主板，再去豹哥室取黄卡与 SIM 卡！',
      },
      3: {
        pos: [-14.2, 0.0, 0.0],
        yaw: -Math.PI / 2,
        indoors: true,
        cp: '1F 大食堂 · 第三幕伊始',
        line: '午夜零点，已抵达后勤食堂。先找后厨阿坤探听虚实，再下 B1 地下黑屋夺蓝卡、救陈明！',
      },
      4: {
        pos: [-15.8, 0.0, 0.0],
        yaw: -Math.PI / 2,
        indoors: false,
        cp: '暴雨中庭 · 第四幕伊始',
        line: '雷暴雨来了！北侧行政楼 2F 总监保险柜密码【3806】藏着全员护照与总账；南侧主配电房拉断三组总闸可令全园黑灯，小心雷队长！',
      },
      5: {
        pos: [0.0, 0.0, 11.5],
        yaw: 0,
        indoors: false,
        cp: '外围高墙 · 终章倒计时起点',
        line: '全园大停电！边境接应冲锋舟仅停留 5 分钟！西侧断线钳暗渠、东侧阿坤冷链货车、仓库火警强冲任选其一，穿香蕉林直奔北侧界河渡口！',
      },
    };

    const cfg = spawns[act];
    this.player?.resetSpawn(cfg.pos, cfg.yaw, 0);
    this.ui.clearAll();
    this.ui.mountHUD();
    audioEngine.setActTheme(act);
    audioEngine.setIndoors(cfg.indoors);
    audioEngine.setBgmMode('gameplay');
    this.resumeGameplay();

    if (saveManager.canUseCheckpoint(gameState.difficulty)) {
      this.controller?.triggerCheckpoint(cfg.cp);
    } else {
      this.ui.pushToast(`极境硬核模式：第 ${act} 幕全程无存档点！`, 'danger');
    }

    eventBus.emit('ui:subtitle', { speaker: '林彻', text: cfg.line, tone: 'thought', duration: 6.8 });
  }

  private loadSaveSlot(slot: SaveSlotData): void {
    audioEngine.unlock();
    const targetAct = Math.max(1, Math.min(5, slot.act)) as ActNumber;
    gameState.resetForNewGame(slot.difficulty);
    this.rebuildWorld(targetAct);
    this.controller?.restoreFromSnapshot(slot);

    this.ui.clearAll();
    this.ui.mountHUD();
    audioEngine.setActTheme(targetAct);
    audioEngine.setIndoors(gameState.isIndoors);
    audioEngine.setBgmMode('gameplay');
    this.ui.pushToast(`已读取存档：第${targetAct}幕 ${slot.roomLabel} (${slot.clockLabel})`, 'success');
    this.resumeGameplay();
  }

  private saveManualSlot(slotId: string): void {
    if (!this.controller) return;
    if (!saveManager.canManualSave(gameState.difficulty)) {
      this.ui.pushToast('仅「简单 · 剧情体验」模式开放随时手动存档！', 'warn');
      return;
    }
    const snap = this.controller.captureSaveSnapshot(slotId, 'manual', `手动存档 · ${gameState.currentRoom}`);
    const res = saveManager.save(slotId, snap);
    if (res.ok) {
      audioEngine.playSfx('checkpoint');
      this.ui.pushToast(`手动存档已保存（${gameState.currentRoom}）`, 'success');
    } else {
      this.ui.pushToast(res.reason ?? '存档失败', 'danger');
    }
  }

  private retryFromCheckpointOrRestart(): void {
    const canCp = saveManager.canUseCheckpoint(gameState.difficulty);
    const cp = canCp ? saveManager.load(CHECKPOINT_SLOT_ID) : null;
    if (cp && cp.difficulty === gameState.difficulty && cp.act === this.currentAct) {
      this.loadSaveSlot(cp);
      return;
    }
    const diff = gameState.difficulty;
    if (this.currentAct >= 2) {
      this.startActDirect(this.currentAct as 2 | 3 | 4 | 5, diff);
    } else {
      gameState.resetForNewGame(diff);
      gameState.flags.introPlayed = true;
      this.rebuildWorld(1);
      this.controller?.applyDifficultyVisibility();
      this.player?.resetSpawn([-11.4, 3.8, -5.8], -Math.PI * 0.45, 0);
      this.ui.clearAll();
      this.ui.mountHUD();
      audioEngine.setActTheme(1);
      audioEngine.setIndoors(true);
      audioEngine.setBgmMode('gameplay');
      this.resumeGameplay();
      this.ui.pushToast(diff === 'extreme' ? '极境铁人重置：重返 204 宿舍起点！' : '已重新开始第一幕', 'info');
    }
  }

  private resumeFromOverlay(): void {
    const mode = this.input.getMode();
    if (mode === 'ending' || mode === 'captured' || mode === 'menu' || mode === 'pause') return;
    if (this.ui.hasModalOpen() || this.ui.dialogue.isOpen() || this.ui.minigame.isOpen()) return;
    this.resumeGameplay();
  }

  private resumeGameplay(): void {
    this.ui.closeModal();
    this.ui.phone.close();
    this.ui.minigame.close();
    this.ui.dialogue.close();
    this.input.setMode('gameplay');
    this.input.requestPointerLock();
    setTimeout(() => {
      if (this.input.getMode() === 'gameplay' && !this.input.isPointerLocked()) {
        this.ui.setResumeBanner(true, () => this.input.requestPointerLock());
      }
    }, 80);
  }

  private returnToMenu(): void {
    this.intro.stop();
    gameState.liveCountdownActive = false;
    if (this.currentAct !== 1) this.rebuildWorld(1);
    this.input.setMode('menu');
    audioEngine.setActTheme(1);
    audioEngine.setIndoors(false);
    audioEngine.setBgmMode('menu');
    this.ui.showMainMenu();
  }

  private bindGlobalEvents(): void {
    eventBus.on('ui:toast', (p) => this.ui.pushToast(p.text, p.kind));
    eventBus.on('ui:radio', (m) => this.ui.showRadio(m));
    eventBus.on('ui:subtitle', (m) => this.ui.showSubtitle(m));
    eventBus.on('audio:footstep', (p) => audioEngine.playFootstep(p.surface, p.volume, p.position));
    eventBus.on('audio:sfx', (p) => audioEngine.playSfx(p.id, p.position, p.volume, p.pitch));
    eventBus.on('audio:alert', (p) => audioEngine.setAlertLevel(p.level));
    eventBus.on('world:noise', (p) => this.controller?.onNoiseEmitted(p.position, p.radius, p.source));
    eventBus.on('player:damaged', () => this.ui.triggerDamageFlash());

    eventBus.on('minigame:open', (req) => {
      this.input.setMode('minigame');
      this.ui.setResumeBanner(false);
      this.ui.openMinigame(req);
    });

    eventBus.on('dialogue:open', (payload) => {
      this.input.setMode('minigame');
      this.ui.setResumeBanner(false);
      this.ui.openDialogue(payload);
    });

    eventBus.on('player:captured', ({ reason, causeHint }) => {
      if (this.input.getMode() === 'captured') return;
      this.input.setMode('captured');
      this.ui.setResumeBanner(false);
      audioEngine.setBgmMode('captured');
      this.ui.showCapturedOverlay(reason, causeHint);
    });

    eventBus.on('act:completed', ({ act, ending, route }) => {
      this.input.setMode('ending');
      this.ui.setResumeBanner(false);
      const ko = this.controller?.guards.filter((g) => g.knockedOut).length ?? 0;
      audioEngine.playSfx('checkpoint');
      if (act === 5) this.ui.showFinaleEnding(ending ?? 'survivor', route ?? 'culvert');
      else if (act === 4) this.ui.showAct4Complete(ko);
      else if (act === 3) this.ui.showAct3Complete(ko);
      else if (act === 2) this.ui.showAct2Complete(ko);
      else this.ui.showAct1Complete(ko);
    });
  }

  private bindInputCallbacks(): void {
    this.input.onPointerLockChange = (locked) => {
      if (locked) this.ui.setResumeBanner(false);
    };

    this.input.onModeKey = (action) => {
      if (action === 'pause') {
        this.input.setMode('pause');
        this.ui.setResumeBanner(false);
        this.ui.openPauseMenu();
      } else if (action === 'resume') {
        this.resumeGameplay();
      } else if (action === 'toggle_phone') {
        if (this.input.getMode() === 'phone') {
          this.ui.phone.close();
          this.resumeGameplay();
        } else if (this.input.getMode() === 'gameplay' && this.player && this.world && this.controller) {
          this.input.setMode('phone');
          this.ui.setResumeBanner(false);
          this.ui.openPhone(this.player, this.world, this.controller.security);
        }
      } else if (action === 'toggle_inventory') {
        if (this.input.getMode() === 'inventory') {
          this.ui.closeModal();
          this.resumeGameplay();
        } else if (this.input.getMode() === 'gameplay') {
          this.input.setMode('inventory');
          this.ui.setResumeBanner(false);
          this.ui.openInventory();
        }
      } else if (action === 'close_minigame') {
        if (this.ui.dialogue.isOpen()) return;
        this.ui.minigame.close();
        this.resumeGameplay();
      } else if (action === 'quick_save') {
        this.saveManualSlot('manual_1');
      } else if (action === 'holster') {
        gameState.holstered = !gameState.holstered;
        if (!gameState.holstered && gameState.equippedSlot < 0) {
          const first = gameState.quickSlots.findIndex((s) => s !== null);
          if (first >= 0) gameState.equippedSlot = first;
          else gameState.holstered = true;
        }
        this.ui.pushToast(gameState.holstered ? '已收起手持工具（空手状态）' : '已取出装备', 'info');
      } else if (action.startsWith('slot_')) {
        const idx = Number(action.slice(5));
        if (gameState.quickSlots[idx] !== null) {
          gameState.equippedSlot = idx;
          gameState.holstered = false;
        }
      } else if (action === 'toggle_flashlight') {
        this.player?.toggleFlashlight();
      } else if (action === 'toggle_crouch') {
        this.player?.toggleCrouch(this.collision);
      } else if (action === 'use_bandage') {
        this.player?.useBandage();
      }
    };
  }

  private handleResize(): void {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }

  private loop(now: number): void {
    requestAnimationFrame((t) => this.loop(t));

    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) / 1000));
    this.lastFrameTime = now;
    this.elapsedTime += dt;
    this.fpsSmoothed = this.fpsSmoothed * 0.92 + (1 / dt) * 0.08;

    const mode = this.input.getMode();

    if (mode === 'menu' && this.world) {
      this.menuOrbitAngle += dt * 0.08;
      const camX = -16.2 + Math.sin(this.menuOrbitAngle) * 2.4;
      const camZ = 10.6 + Math.cos(this.menuOrbitAngle * 0.7) * 1.8;
      this.camera.position.set(camX, 5.9, camZ);
      this.camera.lookAt(-28.5, 9.2, -7.5);
      this.updateAmbientWorldOnly(dt);
    } else if (mode === 'intro' && this.world) {
      this.updateAmbientWorldOnly(dt);
      this.intro.update(dt, this.camera, this.input.isDown('Space'));
    } else if (mode === 'gameplay' && this.player && this.controller && this.world) {
      gameState.playTimeSeconds += dt;
      this.player.update(dt, this.input, this.collision);
      this.controller.update(dt, this.elapsedTime);
      audioEngine.setIndoors(gameState.isIndoors);

      const prompt = this.controller.findBestPrompt();
      if (prompt && this.input.wasPressed('KeyF')) {
        this.controller.executePrompt(prompt);
      }
      this.ui.updateHUD(dt, prompt, this.fpsSmoothed);
    } else if (mode === 'phone' && this.player && this.controller && this.world) {
      this.controller.update(dt, this.elapsedTime);
      const cctvCanvas = this.ui.phone.getCctvCanvas();
      if (cctvCanvas) {
        this.controller.security.renderPhoneFeed(
          dt,
          this.renderer,
          this.scene,
          this.world,
          cctvCanvas,
          this.player.viewmodel.root,
        );
      }
      this.ui.updateHUD(dt, null, this.fpsSmoothed);
    } else if (mode === 'captured') {
      this.updateAmbientWorldOnly(dt);
      this.ui.updateCapturedSkip(dt, this.input.isDown('Space'));
    } else if (mode === 'ending') {
      this.updateAmbientWorldOnly(dt);
    }

    audioEngine.update(dt, this.camera);
    this.renderer.render(this.scene, this.camera);
    this.input.endFrame();
  }

  private updateAmbientWorldOnly(dt: number): void {
    if (!this.world) return;
    if (this.world.watchtower) {
      this.world.watchtower.searchlightHead.rotation.y = Math.sin(this.elapsedTime * 0.34) * 0.78 + 0.35;
      this.world.watchtower.searchlightHead.rotation.x = 0.24;
      this.world.watchtower.beamMat.uniforms.uTime.value = this.elapsedTime;
    }
    const rainAttr = this.world.rainPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < rainAttr.count; i++) {
      let y = rainAttr.getY(i) - 16.5 * dt;
      if (y < 0) y = 17.5;
      rainAttr.setY(i, y);
    }
    rainAttr.needsUpdate = true;
    this.world.palmTrees.forEach((palm, i) => {
      palm.rotation.z = Math.sin(this.elapsedTime * 1.4 + i * 1.1) * 0.045;
    });
  }
}

new ExtremelyEscapeApp();
