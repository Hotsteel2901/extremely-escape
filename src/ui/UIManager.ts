import { ACT1_DOCUMENTS, DIFFICULTY_PROFILES, gameState } from '../core/GameState';
import { DialoguePayload, Difficulty, RadioMessage, SubtitleMessage } from '../core/EventBus';
import { CHECKPOINT_SLOT_ID, MANUAL_SLOT_IDS, saveManager, SaveSlotData } from '../core/SaveManager';
import { settingsStore } from '../core/Settings';
import { ActivePrompt } from '../systems/Act1Controller';
import { MinigameRequest, MinigameUI } from './MinigameUI';
import { PhoneOverlay } from './PhoneOverlay';
import { DialogueUI } from './DialogueUI';
import { PlayerController } from '../entities/PlayerController';
import { SharedBuiltWorld } from '../world/WorldTypes';
import { SecuritySystem } from '../entities/SecuritySystem';

export interface UICallbacks {
  onStartNewGame: (difficulty: Difficulty) => void;
  onStartActDirect: (act: 2 | 3 | 4 | 5, difficulty: Difficulty) => void;
  onProceedToAct: (act: 2 | 3 | 4 | 5) => void;
  onLoadSave: (slot: SaveSlotData) => void;
  onManualSaveSlot: (slotId: string) => void;
  onResumeGameplay: () => void;
  onReturnToMenu: () => void;
  onCloseOverlayToGameplay: () => void;
  onRetryCheckpointOrRestart: () => void;
}

export class UIManager {
  readonly minigame = new MinigameUI();
  readonly phone = new PhoneOverlay();
  readonly dialogue = new DialogueUI();

  private loadingEl: HTMLDivElement | null = null;
  private menuEl: HTMLDivElement | null = null;
  private hudEl: HTMLDivElement | null = null;
  private modalEl: HTMLDivElement | null = null;
  private resumeBannerEl: HTMLDivElement | null = null;

  private selectedDifficulty: Difficulty = 'realistic';

  // HUD live element refs
  private clockEl: HTMLElement | null = null;
  private roomEl: HTMLElement | null = null;
  private alertEl: HTMLElement | null = null;
  private objActEl: HTMLElement | null = null;
  private objTitleEl: HTMLElement | null = null;
  private objDetailEl: HTMLElement | null = null;
  private fpsEl: HTMLElement | null = null;
  private crosshairEl: HTMLElement | null = null;
  private promptEl: HTMLElement | null = null;
  private hpFillEl: HTMLElement | null = null;
  private staFillEl: HTMLElement | null = null;
  private hpTextEl: HTMLElement | null = null;
  private statusRowEl: HTMLElement | null = null;
  private stealthMetersEl: HTMLElement | null = null;
  private quickSlotsEl: HTMLElement | null = null;
  private radioEl: HTMLElement | null = null;
  private subtitleEl: HTMLElement | null = null;
  private toastStackEl: HTMLElement | null = null;

  private radioTimer = 0;
  private subtitleTimer = 0;
  private damageFlash = 0;
  private capturedSkipHold = 0;
  private capturedOverlayActive = false;

  constructor(private root: HTMLElement, private callbacks: UICallbacks) {}

  showLoading(): void {
    this.clearAll();
    const el = document.createElement('div');
    el.className = 'loading-screen';
    el.innerHTML = `
      <div class="loading-sub">EXTREMELY ESCAPE // PBR FORGE</div>
      <div class="loading-title">极境逃生：金隅突围</div>
      <div class="loading-bar-wrap"><div class="loading-bar-fill" id="ld-fill"></div></div>
      <div class="loading-detail" id="ld-detail">正在初始化 WebGL2 与 Worker 异步贴图管线…</div>
    `;
    this.root.appendChild(el);
    this.loadingEl = el;
  }

  updateLoading(done: number, total: number, detail: string): void {
    if (!this.loadingEl) return;
    const pct = Math.round((done / Math.max(1, total)) * 100);
    const fill = this.loadingEl.querySelector('#ld-fill') as HTMLElement | null;
    const det = this.loadingEl.querySelector('#ld-detail') as HTMLElement | null;
    if (fill) fill.style.width = `${pct}%`;
    if (det) det.textContent = `[${done}/${total}] ${detail}`;
  }

  hideLoading(): void {
    this.loadingEl?.remove();
    this.loadingEl = null;
  }

  clearAll(): void {
    this.hideLoading();
    this.menuEl?.remove();
    this.menuEl = null;
    this.hudEl?.remove();
    this.hudEl = null;
    this.modalEl?.remove();
    this.modalEl = null;
    this.resumeBannerEl?.remove();
    this.resumeBannerEl = null;
    this.minigame.close();
    this.phone.close();
    this.dialogue.close();
    this.capturedOverlayActive = false;
  }

  showMainMenu(): void {
    this.clearAll();
    const latest = saveManager.getLatestSave();

    const el = document.createElement('div');
    el.className = 'main-menu';
    el.innerHTML = `
      <div class="menu-left">
        <div class="menu-eyebrow">COMPLETE 5-ACT EDITION // 全五幕完整大型 3D 潜行突围</div>
        <h1 class="menu-title">极境逃生<br/><span style="font-size:26px;font-weight:500;letter-spacing:0.18em;color:#d6e2ec;">金隅突围</span></h1>
        <p class="menu-tagline">
          前弱电运维工程师林彻被高薪招聘骗入东南亚封闭式电诈园区。今夜 21:30 熄灯后、明晨 05:00 转卖车队进园前——凭弱电技术、冷静潜行与微光线索，杀出重围。
        </p>

        <div class="difficulty-grid" id="menu-diff-grid">
          ${(['story', 'realistic', 'extreme'] as Difficulty[])
            .map((d) => {
              const p = DIFFICULTY_PROFILES[d];
              return `
                <div class="diff-card ${d} ${this.selectedDifficulty === d ? 'selected' : ''}" data-diff="${d}">
                  <div class="diff-head">
                    <span class="diff-name">${p.name}</span>
                    <span class="diff-badge">${p.subtitle}</span>
                  </div>
                  <div class="diff-desc">${p.description}</div>
                </div>
              `;
            })
            .join('')}
        </div>

        <div class="menu-actions">
          <button class="btn btn-primary" id="btn-new-game">
            <span>开始完整五幕逃亡 · 第一幕《铁窗之下》（含开场动画）</span>
            <span style="font-family:var(--font-mono);font-size:12px;">START ➔</span>
          </button>
          <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;">
            <button class="btn btn-accent btn-small" data-jump-act="2">二幕·猫池</button>
            <button class="btn btn-accent btn-small" data-jump-act="3">三幕·黑屋</button>
            <button class="btn btn-accent btn-small" data-jump-act="4">四幕·断电</button>
            <button class="btn btn-accent btn-small" data-jump-act="5">五幕·界河</button>
          </div>
          ${
            latest
              ? `<button class="btn" id="btn-continue">
                  <span>继续存档 · 第${latest.act}幕 ${latest.roomLabel} (${DIFFICULTY_PROFILES[latest.difficulty].name.split('·')[0].trim()})</span>
                  <span style="font-family:var(--font-mono);font-size:11px;">${latest.clockLabel}</span>
                </button>`
              : `<button class="btn" disabled><span>继续存档（暂无存档记录）</span><span>--</span></button>`
          }
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
            <button class="btn" id="btn-menu-settings"><span>画质/防晕动设置</span><span>⚙</span></button>
            <button class="btn" id="btn-menu-controls"><span>反诈证据档案馆</span><span>📁</span></button>
          </div>
        </div>
      </div>

      <div class="menu-right">
        <div class="menu-info-box">
          <h4>存档规则（随难度严格锁定）</h4>
          <div>• <b style="color:var(--accent-green)">简单模式</b>：开放随时手动存档 (F5 / 菜单) + 存档点</div>
          <div>• <b style="color:var(--accent-amber)">标准模式</b>：仅限场景记事本存档点与剧情节点</div>
          <div>• <b style="color:#ff7878">极境硬核</b>：禁用所有存档点与随时存档</div>
        </div>
        <div class="menu-info-box">
          <h4>核心弱电潜行操控</h4>
          <div><b style="color:#fff">WASD</b> 移动 · <b style="color:#fff">C/Ctrl</b> 蹲伏潜行 · <b style="color:#fff">Q/E</b> 左右探头</div>
          <div><b style="color:#fff">F</b> 交互/背后无声勒晕 · <b style="color:#fff">T</b> 强光手电 · <b style="color:#fff">H</b> 一键空手</div>
          <div><b style="color:#fff">Tab/M</b> 旧手机(地图/监控) · <b style="color:#fff">B</b> 背包合成 · <b style="color:#fff">Esc</b> 暂停</div>
        </div>
      </div>
    `;

    this.root.appendChild(el);
    this.menuEl = el;

    el.querySelectorAll<HTMLElement>('[data-diff]').forEach((card) => {
      card.addEventListener('click', () => {
        this.selectedDifficulty = card.dataset.diff as Difficulty;
        el.querySelectorAll('.diff-card').forEach((c) => c.classList.remove('selected'));
        card.classList.add('selected');
      });
    });

    el.querySelector('#btn-new-game')?.addEventListener('click', () => {
      this.callbacks.onStartNewGame(this.selectedDifficulty);
    });
    el.querySelectorAll<HTMLButtonElement>('[data-jump-act]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const act = Number(btn.dataset.jumpAct) as 2 | 3 | 4 | 5;
        this.callbacks.onStartActDirect(act, this.selectedDifficulty);
      });
    });
    el.querySelector('#btn-continue')?.addEventListener('click', () => {
      if (latest) this.callbacks.onLoadSave(latest);
    });
    el.querySelector('#btn-menu-settings')?.addEventListener('click', () => {
      this.openSettingsModal(() => this.closeModal());
    });
    el.querySelector('#btn-menu-controls')?.addEventListener('click', () => {
      this.openGuideModal();
    });
  }

  mountHUD(): void {
    this.menuEl?.remove();
    this.menuEl = null;
    if (this.hudEl) return;

    const el = document.createElement('div');
    el.className = 'hud-layer';
    el.innerHTML = `
      <div class="hud-top">
        <span class="hud-clock" id="hud-clock">21:30</span>
        <span class="hud-divider"></span>
        <span class="hud-room" id="hud-room">B栋 204 宿舍</span>
        <span class="hud-divider"></span>
        <span class="hud-alert-pill alert-relaxed" id="hud-alert">隐蔽</span>
      </div>

      <div class="hud-objective" id="hud-objective">
        <div class="hud-obj-act" id="hud-obj-act">第一幕 · 铁窗之下</div>
        <div class="hud-obj-title" id="hud-obj-title">取回藏匿工具与线索</div>
        <div class="hud-obj-detail" id="hud-obj-detail"></div>
      </div>

      <div class="hud-fps" id="hud-fps" style="display:none;">60 FPS</div>

      <div class="radio-box" id="hud-radio" style="display:none;"></div>
      <div class="toast-stack" id="hud-toasts"></div>

      <div class="crosshair" id="hud-crosshair"></div>
      <div class="interact-prompt" id="hud-prompt" style="display:none;"></div>
      <div class="subtitle-bar" id="hud-subtitle" style="display:none;"></div>

      <div class="hud-bottom-left">
        <div class="status-pill-row" id="hud-status-row"></div>
        <div class="bar-row">
          <span style="width:36px;">生命</span>
          <div class="bar-track"><div class="bar-fill-hp" id="hud-hp-fill" style="width:100%"></div></div>
          <span style="width:32px;text-align:right;" id="hud-hp-text">100</span>
        </div>
        <div class="bar-row">
          <span style="width:36px;">体力</span>
          <div class="bar-track"><div class="bar-fill-stamina" id="hud-sta-fill" style="width:100%"></div></div>
          <span style="width:32px;text-align:right;"></span>
        </div>
        <div class="stealth-meters" id="hud-stealth-meters"></div>
      </div>

      <div class="hud-bottom-right">
        <div class="quick-slots" id="hud-quick-slots"></div>
        <div class="hud-controls-mini">[Tab]旧手机 · [B]背包 · [H]空手 · [T]手电 · [Q/E]探头 · [Esc]暂停</div>
      </div>
    `;

    this.root.appendChild(el);
    this.hudEl = el;

    this.clockEl = el.querySelector('#hud-clock');
    this.roomEl = el.querySelector('#hud-room');
    this.alertEl = el.querySelector('#hud-alert');
    this.objActEl = el.querySelector('#hud-obj-act');
    this.objTitleEl = el.querySelector('#hud-obj-title');
    this.objDetailEl = el.querySelector('#hud-obj-detail');
    this.fpsEl = el.querySelector('#hud-fps');
    this.crosshairEl = el.querySelector('#hud-crosshair');
    this.promptEl = el.querySelector('#hud-prompt');
    this.hpFillEl = el.querySelector('#hud-hp-fill');
    this.staFillEl = el.querySelector('#hud-sta-fill');
    this.hpTextEl = el.querySelector('#hud-hp-text');
    this.statusRowEl = el.querySelector('#hud-status-row');
    this.stealthMetersEl = el.querySelector('#hud-stealth-meters');
    this.quickSlotsEl = el.querySelector('#hud-quick-slots');
    this.radioEl = el.querySelector('#hud-radio');
    this.subtitleEl = el.querySelector('#hud-subtitle');
    this.toastStackEl = el.querySelector('#hud-toasts');
  }

  setResumeBanner(visible: boolean, onClick?: () => void): void {
    this.resumeBannerEl?.remove();
    this.resumeBannerEl = null;
    if (!visible) return;
    const b = document.createElement('div');
    b.className = 'click-resume-banner';
    b.textContent = '点击画面锁定鼠标视角继续潜行';
    b.addEventListener('click', () => onClick?.());
    this.root.appendChild(b);
    this.resumeBannerEl = b;
  }

  updateHUD(dt: number, prompt: ActivePrompt | null, fps: number): void {
    if (!this.hudEl) return;

    const vignette = document.getElementById('vignette-layer');
    if (vignette) {
      vignette.classList.toggle('crouched', gameState.crouched && !gameState.hiding);
      vignette.classList.toggle('hiding', gameState.hiding);
    }

    const dmgLayer = document.getElementById('damage-layer');
    if (dmgLayer) {
      this.damageFlash = Math.max(0, this.damageFlash - dt * 1.9);
      const lowHpPulse = gameState.health < 32 ? 0.35 + Math.sin(performance.now() * 0.008) * 0.14 : 0;
      dmgLayer.style.opacity = String(Math.min(0.9, Math.max(this.damageFlash, lowHpPulse)));
    }

    if (this.clockEl) {
      this.clockEl.textContent = gameState.clockLabel;
      this.clockEl.style.color = gameState.liveCountdownActive ? '#ff5e57' : 'var(--accent-amber)';
    }
    if (this.roomEl) this.roomEl.textContent = gameState.currentRoom;

    if (this.alertEl) {
      const map = {
        relaxed: { label: '隐蔽', cls: 'alert-relaxed' },
        suspicious: { label: `起疑 ${Math.round(gameState.maxSuspicion)}%`, cls: 'alert-suspicious' },
        searching: { label: '警戒搜查', cls: 'alert-searching' },
        lockdown: { label: '全区追捕!', cls: 'alert-lockdown' },
      };
      const cur = map[gameState.alertLevel];
      this.alertEl.textContent = cur.label;
      this.alertEl.className = `hud-alert-pill ${cur.cls}`;
    }

    const activeObj = gameState.getActiveObjective();
    if (this.objActEl) this.objActEl.textContent = `${gameState.actTitle} · ${gameState.profile.name.split('·')[0].trim()}`;
    if (this.objTitleEl) this.objTitleEl.textContent = activeObj ? activeObj.title : '继续探索或推进至下一区域';
    if (this.objDetailEl) this.objDetailEl.textContent = activeObj ? activeObj.detail : '';

    if (this.fpsEl) {
      const show = settingsStore.get().showFps;
      this.fpsEl.style.display = show ? 'block' : 'none';
      if (show) this.fpsEl.textContent = `${Math.round(fps)} FPS`;
    }

    // Prompt & crosshair
    if (this.crosshairEl) this.crosshairEl.classList.toggle('active', prompt !== null);
    if (this.promptEl) {
      if (prompt) {
        this.promptEl.style.display = 'flex';
        this.promptEl.innerHTML = `
          <span class="key-cap">${prompt.key}</span>
          <div>
            <div class="prompt-title">${prompt.label}</div>
            <div class="prompt-sub">${prompt.sublabel}</div>
          </div>
        `;
      } else {
        this.promptEl.style.display = 'none';
      }
    }

    // Vitals
    if (this.hpFillEl) this.hpFillEl.style.width = `${Math.max(0, (gameState.health / gameState.maxHealth) * 100)}%`;
    if (this.staFillEl) this.staFillEl.style.width = `${Math.max(0, (gameState.stamina / gameState.maxStamina) * 100)}%`;
    if (this.hpTextEl) this.hpTextEl.textContent = String(Math.ceil(gameState.health));

    // Disguise / Contraband / Bleeding / Stance tags
    if (this.statusRowEl) {
      const tags: string[] = [];
      if (gameState.hiding) tags.push('<span class="status-tag disguise-ok">柜内隐蔽中</span>');
      else if (gameState.crouched) tags.push('<span class="status-tag">蹲伏静步</span>');

      if (gameState.draggingBodyId) tags.push('<span class="status-tag" style="color:var(--accent-amber)">拖拽安保中</span>');

      if (gameState.disguise !== 'none') {
        const blown = gameState.disguiseBlownReason;
        if (blown) {
          tags.push(`<span class="status-tag disguise-blown">⚠ 外观破绽：${blown}</span>`);
        } else {
          const dName = gameState.disguise === 'guard' ? '安保蓝制服高伪装生效' : '物业工服伪装生效';
          tags.push(`<span class="status-tag disguise-ok">✔ ${dName}（空手）</span>`);
        }
      } else if (gameState.disguiseBlownReason && !gameState.holstered) {
        tags.push(`<span class="status-tag" style="color:var(--accent-amber)">手持：${gameState.disguiseBlownReason}</span>`);
      }

      if (gameState.bleeding) tags.push('<span class="status-tag bleed">🩸 流血中 [按R包扎]</span>');
      this.statusRowEl.innerHTML = tags.join('');
    }

    // Light & Sound stealth telemetry (hidden in Extreme Hardcore minimal HUD!)
    if (this.stealthMetersEl) {
      if (gameState.profile.minimalHud) {
        this.stealthMetersEl.style.display = 'none';
      } else {
        this.stealthMetersEl.style.display = 'flex';
        const lightPct = Math.round(gameState.lightExposure * 100);
        const noisePct = Math.round(gameState.noiseLevel * 100);
        const lightLabel = lightPct < 30 ? '暗影' : lightPct < 65 ? '微光' : '暴露!';
        const lightCol = lightPct < 30 ? '#42d97c' : lightPct < 65 ? '#f0b443' : '#ff6b6b';
        this.stealthMetersEl.innerHTML = `
          <span>👁 曝光 <b style="color:${lightCol}">${lightLabel} ${lightPct}%</b></span>
          <span>🔊 声响 <b>${noisePct}dB</b></span>
        `;
      }
    }

    // Quick slots + Empty Hands [H] indicator
    if (this.quickSlotsEl) {
      const slotsHtml = [
        `<div class="qslot ${gameState.holstered ? 'active' : ''}">
          <span class="qslot-num">H</span>
          <span style="color:${gameState.holstered ? 'var(--accent-amber)' : 'var(--text-dim)'}">空手</span>
        </div>`,
      ];
      for (let i = 0; i < 5; i++) {
        const id = gameState.quickSlots[i];
        const item = id ? gameState.inventory.find((x) => x.id === id) : null;
        const active = !gameState.holstered && gameState.equippedSlot === i;
        slotsHtml.push(`
          <div class="qslot ${active ? 'active' : ''} ${item?.contraband ? 'contraband' : ''}">
            <span class="qslot-num">${i + 1}</span>
            <span style="font-size:11px;color:${item ? 'var(--text-main)' : '#3d4c59'}">${item ? item.shortName : '--'}</span>
            ${item && item.quantity > 1 ? `<span class="qslot-qty">×${item.quantity}</span>` : ''}
          </div>
        `);
      }
      this.quickSlotsEl.innerHTML = slotsHtml.join('');
    }

    // Radio & Subtitle auto-hide timers
    if (this.radioTimer > 0) {
      this.radioTimer -= dt;
      if (this.radioTimer <= 0 && this.radioEl) this.radioEl.style.display = 'none';
    }
    if (this.subtitleTimer > 0) {
      this.subtitleTimer -= dt;
      if (this.subtitleTimer <= 0 && this.subtitleEl) this.subtitleEl.style.display = 'none';
    }
  }

  triggerDamageFlash(): void {
    this.damageFlash = 0.78;
  }

  showRadio(msg: RadioMessage): void {
    if (!this.radioEl) return;
    this.radioEl.style.display = 'block';
    this.radioEl.className = `radio-box ${msg.urgent ? 'urgent' : ''}`;
    this.radioEl.innerHTML = `
      <div class="radio-head">
        <span>📻 ${msg.channel}</span>
        <span>${msg.speaker}</span>
      </div>
      <div class="radio-text">「${msg.text}」</div>
    `;
    this.radioTimer = msg.duration ?? 4.5;
  }

  showSubtitle(msg: SubtitleMessage): void {
    if (!this.subtitleEl) return;
    this.subtitleEl.style.display = 'block';
    this.subtitleEl.innerHTML = `<b style="color:var(--accent-amber)">${msg.speaker}：</b>${msg.text}`;
    this.subtitleTimer = msg.duration ?? 4.5;
  }

  pushToast(text: string, kind: 'info' | 'warn' | 'danger' | 'success' = 'info'): void {
    if (!this.toastStackEl) return;
    const t = document.createElement('div');
    t.className = `toast ${kind}`;
    t.textContent = text;
    this.toastStackEl.appendChild(t);
    setTimeout(() => t.remove(), 4200);
  }

  openPhone(player: PlayerController, world: SharedBuiltWorld, security: SecuritySystem): void {
    this.closeModal();
    this.dialogue.close();
    this.phone.open(this.root, player, world, security, () => {
      this.phone.close();
      this.callbacks.onCloseOverlayToGameplay();
    });
  }

  openMinigame(req: MinigameRequest): void {
    this.closeModal();
    this.phone.close();
    this.dialogue.close();
    this.minigame.open(this.root, req, () => {
      if (!this.hasModalOpen() && !this.dialogue.isOpen() && !this.minigame.isOpen()) {
        this.callbacks.onCloseOverlayToGameplay();
      }
    });
  }

  openDialogue(payload: DialoguePayload): void {
    this.closeModal();
    this.phone.close();
    this.minigame.close();
    this.dialogue.open(this.root, payload, () => {
      if (!this.hasModalOpen() && !this.dialogue.isOpen() && !this.minigame.isOpen()) {
        this.callbacks.onCloseOverlayToGameplay();
      }
    });
  }

  openInventory(): void {
    this.closeModal();
    const el = document.createElement('div');
    el.className = 'modal-backdrop';
    this.root.appendChild(el);
    this.modalEl = el;

    const render = () => {
      const canCraftBandage = gameState.canCraftBandage();
      const canCraftPepper = gameState.canCraftPepperSpray();
      const canCraftPhone = gameState.canAssembleRescuePhone();
      el.innerHTML = `
        <div class="modal-card">
          <div class="modal-header">
            <h3 class="modal-title">🎒 随身背包与应急制作</h3>
            <span class="modal-exit-hint">[B / I] 关闭背包</span>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:16px;">
            ${
              gameState.inventory.length === 0
                ? '<div style="grid-column:span 2;color:var(--text-dim);padding:18px;text-align:center;">背包空空如也。</div>'
                : gameState.inventory
                    .map(
                      (item) => `
                  <div style="background:#111922;border:1px solid ${item.contraband ? 'rgba(232,69,69,0.5)' : 'var(--border)'};padding:10px;">
                    <div style="display:flex;justify-content:space-between;font-weight:700;font-size:13px;margin-bottom:4px;">
                      <span>${item.name} ×${item.quantity}</span>
                      ${item.contraband ? '<span style="color:#ff7878;font-size:11px;">违禁物</span>' : ''}
                    </div>
                    <div style="font-size:11px;color:var(--text-dim);line-height:1.5;">${item.description}</div>
                  </div>
                `,
                    )
                    .join('')
            }
          </div>
          <div style="border-top:1px solid var(--border);padding-top:14px;display:flex;flex-direction:column;gap:8px;">
            <div style="font-size:13px;font-weight:700;color:var(--accent-cyan);">应急制作与弱电拼装台</div>
            <div style="display:flex;justify-content:space-between;align-items:center;background:#10171f;border:1px solid var(--border);padding:10px 12px;">
              <div>
                <div style="font-size:13px;font-weight:700;">消毒止血绷带 ×1</div>
                <div style="font-size:11px;color:var(--text-dim);">配方：干净布条 ×1 + 医用酒精小瓶 ×1（止血并恢复 48 生命值）</div>
              </div>
              <button class="btn btn-accent btn-small" id="btn-craft-bandage" ${canCraftBandage ? '' : 'disabled'}>合成</button>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center;background:#10171f;border:1px solid var(--border);padding:10px 12px;">
              <div>
                <div style="font-size:13px;font-weight:700;">自制辣椒水喷雾 ×3</div>
                <div style="font-size:11px;color:var(--text-dim);">配方：高辣度辣椒粉 ×1 + 清洁塑料喷壶 ×1（扇形致盲 5.5 秒！）</div>
              </div>
              <button class="btn btn-accent btn-small" id="btn-craft-pepper" ${canCraftPepper ? '' : 'disabled'}>合成</button>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center;background:#10171f;border:1px solid var(--border);padding:10px 12px;">
              <div>
                <div style="font-size:13px;font-weight:700;">改装求救加密手机 ×1</div>
                <div style="font-size:11px;color:var(--text-dim);">配方：旧款双卡手机主板 ×1 + 锂电池与境外漫游 SIM 卡 ×1</div>
              </div>
              <button class="btn btn-accent btn-small" id="btn-craft-phone" ${canCraftPhone ? '' : 'disabled'}>拼装</button>
            </div>
          </div>
          <div style="margin-top:16px;display:flex;justify-content:flex-end;">
            <button class="btn btn-small" id="inv-close">返回游戏 [B]</button>
          </div>
        </div>
      `;

      el.querySelector('#btn-craft-bandage')?.addEventListener('click', () => {
        if (gameState.craftBandage()) render();
      });
      el.querySelector('#btn-craft-pepper')?.addEventListener('click', () => {
        if (gameState.craftPepperSpray()) render();
      });
      el.querySelector('#btn-craft-phone')?.addEventListener('click', () => {
        if (gameState.assembleRescuePhone()) render();
      });
      el.querySelector('#inv-close')?.addEventListener('click', () => {
        this.closeModal();
        this.callbacks.onCloseOverlayToGameplay();
      });
    };
    render();
  }

  openPauseMenu(): void {
    this.closeModal();
    const canManual = saveManager.canManualSave(gameState.difficulty);
    const canCp = saveManager.canUseCheckpoint(gameState.difficulty);
    const saves = saveManager.listAll();

    const el = document.createElement('div');
    el.className = 'modal-backdrop';
    this.root.appendChild(el);
    this.modalEl = el;

    const render = () => {
      const manualSlots = MANUAL_SLOT_IDS.map((slotId, idx) => {
        const existing = saveManager.load(slotId);
        return `
          <div style="display:flex;justify-content:space-between;align-items:center;background:#10171f;border:1px solid var(--border);padding:8px 12px;">
            <div>
              <div style="font-size:13px;font-weight:700;">手动槽位 ${idx + 1}</div>
              <div style="font-size:11px;color:var(--text-dim);">${
                existing ? `${existing.roomLabel} · ${existing.clockLabel} · ${new Date(existing.savedAt).toLocaleTimeString()}` : '空槽位'
              }</div>
            </div>
            <div style="display:flex;gap:6px;">
              <button class="btn btn-accent btn-small" data-save-slot="${slotId}" ${canManual ? '' : 'disabled'}>存档</button>
              <button class="btn btn-small" data-load-slot="${slotId}" ${existing ? '' : 'disabled'}>读档</button>
            </div>
          </div>
        `;
      }).join('');

      const cpSlot = saveManager.load(CHECKPOINT_SLOT_ID);

      el.innerHTML = `
        <div class="modal-card">
          <div class="modal-header">
            <h3 class="modal-title">⏸ 已暂停 · ${gameState.profile.name}</h3>
            <span class="modal-exit-hint">[Esc] 继续潜行</span>
          </div>

          <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:16px;">
            <button class="btn btn-primary" id="pause-resume"><span>继续游戏</span><span>Esc</span></button>
            <button class="btn" id="pause-settings"><span>画质 / FOV / 防晕动 / 音量设置</span><span>⚙</span></button>
            <button class="btn" id="pause-menu"><span>返回主界面</span><span>↩</span></button>
          </div>

          <div style="border-top:1px solid var(--border);padding-top:12px;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
              <span style="font-size:13px;font-weight:700;color:var(--accent-amber);">档案与检查点管理</span>
              <span style="font-size:11px;color:${canManual ? 'var(--accent-green)' : 'var(--text-dim)'};">
                ${
                  canManual
                    ? '✔ 当前为简单模式：开放随时手动存档'
                    : canCp
                      ? '🔒 标准模式：仅限场景存档点（禁用随时存档）'
                      : '☠ 极境硬核：已禁用所有存档点与随时存档'
                }
              </span>
            </div>

            <div style="display:flex;flex-direction:column;gap:8px;">
              <div style="display:flex;justify-content:space-between;align-items:center;background:#101a16;border:1px solid rgba(66,217,124,0.3);padding:8px 12px;">
                <div>
                  <div style="font-size:13px;font-weight:700;color:var(--accent-green);">自动检查点 / 场景存档点</div>
                  <div style="font-size:11px;color:var(--text-dim);">${
                    !canCp
                      ? '极境硬核模式已禁用检查点'
                      : cpSlot
                        ? `${cpSlot.checkpointLabel} (${cpSlot.roomLabel} · ${cpSlot.clockLabel})`
                        : '尚未触发存档点'
                  }</div>
                </div>
                <button class="btn btn-small" id="btn-load-cp" ${canCp && cpSlot ? '' : 'disabled'}>读取检查点</button>
              </div>
              ${manualSlots}
            </div>
          </div>
        </div>
      `;

      el.querySelector('#pause-resume')?.addEventListener('click', () => {
        this.closeModal();
        this.callbacks.onResumeGameplay();
      });
      el.querySelector('#pause-settings')?.addEventListener('click', () => {
        this.openSettingsModal(() => this.openPauseMenu());
      });
      el.querySelector('#pause-menu')?.addEventListener('click', () => {
        this.closeModal();
        this.callbacks.onReturnToMenu();
      });
      el.querySelector('#btn-load-cp')?.addEventListener('click', () => {
        if (cpSlot) {
          this.closeModal();
          this.callbacks.onLoadSave(cpSlot);
        }
      });
      el.querySelectorAll<HTMLButtonElement>('[data-save-slot]').forEach((b) => {
        b.addEventListener('click', () => {
          this.callbacks.onManualSaveSlot(b.dataset.saveSlot!);
          render();
        });
      });
      el.querySelectorAll<HTMLButtonElement>('[data-load-slot]').forEach((b) => {
        b.addEventListener('click', () => {
          const s = saveManager.load(b.dataset.loadSlot!);
          if (s) {
            this.closeModal();
            this.callbacks.onLoadSave(s);
          }
        });
      });
    };

    void saves;
    render();
  }

  openSettingsModal(onBack: () => void): void {
    this.closeModal();
    const s = settingsStore.get();
    const el = document.createElement('div');
    el.className = 'modal-backdrop';
    this.root.appendChild(el);
    this.modalEl = el;

    el.innerHTML = `
      <div class="modal-card">
        <div class="modal-header">
          <h3 class="modal-title">⚙ 系统、画质与防晕动设置</h3>
          <button class="btn btn-small" id="set-back">返回</button>
        </div>

        <div class="setting-row">
          <span>画面质量档位（控制阴影与粒子预算）</span>
          <select id="set-quality">
            <option value="low" ${s.quality === 'low' ? 'selected' : ''}>低（关闭动态手电投影 · 核显流畅）</option>
            <option value="medium" ${s.quality === 'medium' ? 'selected' : ''}>中（平衡阴影与清晰度）</option>
            <option value="high" ${s.quality === 'high' ? 'selected' : ''}>高（双动态阴影 · 电影氛围）</option>
          </select>
        </div>
        <div class="setting-row">
          <span>FOV 视野角度（防 3D 晕动）：<b id="val-fov">${s.fov}°</b></span>
          <input type="range" id="set-fov" min="65" max="100" value="${s.fov}" />
        </div>
        <div class="setting-row">
          <span>第一人称头部晃动（易晕 3D 建议关闭）</span>
          <select id="set-bob">
            <option value="off" ${s.headbob === 'off' ? 'selected' : ''}>关闭（最防晕）</option>
            <option value="mild" ${s.headbob === 'mild' ? 'selected' : ''}>轻微（推荐）</option>
            <option value="standard" ${s.headbob === 'standard' ? 'selected' : ''}>标准沉浸</option>
          </select>
        </div>
        <div class="setting-row">
          <span>鼠标视角灵敏度：<b id="val-sens">${s.mouseSensitivity.toFixed(1)}</b></span>
          <input type="range" id="set-sens" min="0.2" max="2.5" step="0.1" value="${s.mouseSensitivity}" />
        </div>
        <div class="setting-row">
          <span>主音量：<b id="val-vol-m">${Math.round(s.masterVolume * 100)}%</b></span>
          <input type="range" id="set-vol-m" min="0" max="1" step="0.05" value="${s.masterVolume}" />
        </div>
        <div class="setting-row">
          <span>动态自适应 BGM 音量：<b id="val-vol-b">${Math.round(s.bgmVolume * 100)}%</b></span>
          <input type="range" id="set-vol-b" min="0" max="1" step="0.05" value="${s.bgmVolume}" />
        </div>
        <div class="setting-row">
          <span>音效与环境雨声音量：<b id="val-vol-s">${Math.round(s.sfxVolume * 100)}%</b></span>
          <input type="range" id="set-vol-s" min="0" max="1" step="0.05" value="${s.sfxVolume}" />
        </div>
        <div class="setting-row">
          <span>撬锁视觉辅助弧线提示</span>
          <input type="checkbox" id="set-assist" ${s.lockpickAssist ? 'checked' : ''} />
        </div>
        <div class="setting-row">
          <span>右上角显示实时帧率 (FPS)</span>
          <input type="checkbox" id="set-fps" ${s.showFps ? 'checked' : ''} />
        </div>
      </div>
    `;

    el.querySelector('#set-back')?.addEventListener('click', onBack);
    el.querySelector('#set-quality')?.addEventListener('change', (e) => {
      settingsStore.update({ quality: (e.target as HTMLSelectElement).value as 'low' | 'medium' | 'high' });
    });
    el.querySelector('#set-fov')?.addEventListener('input', (e) => {
      const v = Number((e.target as HTMLInputElement).value);
      settingsStore.update({ fov: v });
      (el.querySelector('#val-fov') as HTMLElement).textContent = `${v}°`;
    });
    el.querySelector('#set-bob')?.addEventListener('change', (e) => {
      settingsStore.update({ headbob: (e.target as HTMLSelectElement).value as 'off' | 'mild' | 'standard' });
    });
    el.querySelector('#set-sens')?.addEventListener('input', (e) => {
      const v = Number((e.target as HTMLInputElement).value);
      settingsStore.update({ mouseSensitivity: v });
      (el.querySelector('#val-sens') as HTMLElement).textContent = v.toFixed(1);
    });
    el.querySelector('#set-vol-m')?.addEventListener('input', (e) => {
      const v = Number((e.target as HTMLInputElement).value);
      settingsStore.update({ masterVolume: v });
      (el.querySelector('#val-vol-m') as HTMLElement).textContent = `${Math.round(v * 100)}%`;
    });
    el.querySelector('#set-vol-b')?.addEventListener('input', (e) => {
      const v = Number((e.target as HTMLInputElement).value);
      settingsStore.update({ bgmVolume: v });
      (el.querySelector('#val-vol-b') as HTMLElement).textContent = `${Math.round(v * 100)}%`;
    });
    el.querySelector('#set-vol-s')?.addEventListener('input', (e) => {
      const v = Number((e.target as HTMLInputElement).value);
      settingsStore.update({ sfxVolume: v, ambienceVolume: v });
      (el.querySelector('#val-vol-s') as HTMLElement).textContent = `${Math.round(v * 100)}%`;
    });
    el.querySelector('#set-assist')?.addEventListener('change', (e) => {
      settingsStore.update({ lockpickAssist: (e.target as HTMLInputElement).checked });
    });
    el.querySelector('#set-fps')?.addEventListener('change', (e) => {
      settingsStore.update({ showFps: (e.target as HTMLInputElement).checked });
    });
  }

  private openGuideModal(): void {
    this.closeModal();
    const el = document.createElement('div');
    el.className = 'modal-backdrop';
    this.root.appendChild(el);
    this.modalEl = el;
    const docsList = Object.values(ACT1_DOCUMENTS)
      .map(
        (d) => `
      <div style="background:#0f161e;border:1px solid var(--border);padding:8px 10px;margin-bottom:6px;">
        <div style="font-size:12px;font-weight:700;color:var(--accent-cyan);">${d.title} <span style="color:var(--text-dim);font-weight:400;">(${d.location})</span></div>
        <div style="font-size:11px;color:var(--text-dim);margin-top:3px;line-height:1.5;">${d.content.slice(0, 96)}…</div>
      </div>
    `,
      )
      .join('');
    el.innerHTML = `
      <div class="modal-card" style="width:720px;">
        <div class="modal-header">
          <h3 class="modal-title">📁 反诈警示与园区犯罪证据档案馆</h3>
          <button class="btn btn-small" id="g-close">关闭</button>
        </div>
        <div style="font-size:13px;line-height:1.75;color:#d6e1ea;margin-bottom:14px;">
          <p style="color:var(--accent-amber);background:rgba(240,180,67,0.08);border-left:3px solid var(--accent-amber);padding:10px 12px;">
            <b>现实反诈硬核警示：</b>所有以“东南亚高薪 IT 运维 / 跨境电商客服 / 翻译月薪三万 / 包机票签证”名义诱骗出境的招聘，99% 为人口拐卖与封闭电诈园区陷阱。切勿轻信熟人担保，遇到疑似电诈请立即拨打国家反诈中心专线 <b>96110</b>！
          </p>
          <p><b>全五幕潜行核心技巧：</b>弱电工程师擅长拉闸引敌、短接监控、拨响内线电话与积水导电陷阱；穿上物业工服/保安蓝制服后按 <b>[H]</b> 保持空手且不流血即可隐藏伪装破绽。</p>
        </div>
        <div style="font-size:12px;font-weight:700;color:var(--accent-amber);margin-bottom:8px;">游戏内写实档案总览（共 ${Object.keys(ACT1_DOCUMENTS).length} 份）</div>
        <div style="max-height:260px;overflow-y:auto;">${docsList}</div>
      </div>
    `;
    el.querySelector('#g-close')?.addEventListener('click', () => this.closeModal());
  }

  showCapturedOverlay(reason: string, causeHint: string): void {
    this.closeModal();
    this.phone.close();
    this.minigame.close();
    this.capturedOverlayActive = true;
    this.capturedSkipHold = 0;

    const canCp = saveManager.canUseCheckpoint(gameState.difficulty);
    const hasCp = canCp && saveManager.load(CHECKPOINT_SLOT_ID) !== null;

    const el = document.createElement('div');
    el.className = 'modal-backdrop';
    el.style.background = 'rgba(18, 4, 5, 0.9)';
    this.root.appendChild(el);
    this.modalEl = el;

    el.innerHTML = `
      <div class="modal-card" style="border-color:rgba(232,69,69,0.65);text-align:center;">
        <div style="font-family:var(--font-mono);color:var(--accent-red);letter-spacing:0.25em;font-size:12px;margin-bottom:6px;">
          CONFINEMENT // CAPTURED
        </div>
        <h2 style="margin:0 0 10px 0;font-size:28px;color:#ffd2d2;">落网 · 拖回地下禁闭室</h2>
        <div style="font-size:15px;font-weight:700;margin-bottom:10px;">失手原因：${reason}</div>
        <div style="background:#150a0c;border:1px solid rgba(232,69,69,0.35);padding:12px 16px;font-size:13px;color:#e6c2c2;line-height:1.65;margin-bottom:18px;text-align:left;">
          <b>战术复盘建议：</b>${causeHint}
        </div>
        <div style="display:flex;gap:12px;justify-content:center;flex-wrap:wrap;">
          <button class="btn btn-primary" id="cap-retry">
            <span>${
              hasCp
                ? '一键重开最近检查点'
                : gameState.difficulty === 'extreme'
                  ? '极境无存档点 · 重新挑战第一幕'
                  : '重新开始第一幕'
            }</span>
          </button>
          <button class="btn" id="cap-menu">返回主界面</button>
        </div>
        <div style="margin-top:14px;display:flex;justify-content:center;align-items:center;gap:10px;font-size:11px;color:var(--text-dim);font-family:var(--font-mono);">
          <span>长按 [SPACE] 快速跳过并立即重试</span>
          <div class="skip-track"><div class="skip-fill" id="cap-skip-fill"></div></div>
        </div>
      </div>
    `;

    el.querySelector('#cap-retry')?.addEventListener('click', () => {
      this.capturedOverlayActive = false;
      this.closeModal();
      this.callbacks.onRetryCheckpointOrRestart();
    });
    el.querySelector('#cap-menu')?.addEventListener('click', () => {
      this.capturedOverlayActive = false;
      this.closeModal();
      this.callbacks.onReturnToMenu();
    });
  }

  updateCapturedSkip(dt: number, spaceHeld: boolean): void {
    if (!this.capturedOverlayActive || !this.modalEl) return;
    const fill = this.modalEl.querySelector('#cap-skip-fill') as HTMLElement | null;
    if (spaceHeld) {
      this.capturedSkipHold += dt;
      if (fill) fill.style.width = `${Math.min(100, (this.capturedSkipHold / 0.6) * 100)}%`;
      if (this.capturedSkipHold >= 0.6) {
        this.capturedOverlayActive = false;
        this.closeModal();
        this.callbacks.onRetryCheckpointOrRestart();
      }
    } else {
      this.capturedSkipHold = Math.max(0, this.capturedSkipHold - dt * 2.5);
      if (fill) fill.style.width = `${Math.min(100, (this.capturedSkipHold / 0.6) * 100)}%`;
    }
  }

  showAct1Complete(knockedOutCount: number): void {
    this.closeModal();
    this.phone.close();
    this.minigame.close();

    const el = document.createElement('div');
    el.className = 'modal-backdrop';
    this.root.appendChild(el);
    this.modalEl = el;

    const totalDocs = Object.keys(ACT1_DOCUMENTS).length;
    el.innerHTML = `
      <div class="modal-card" style="border-color:var(--accent-green);">
        <div style="font-family:var(--font-mono);color:var(--accent-green);letter-spacing:0.22em;font-size:12px;">
          ACT I COMPLETE // VERTICAL SLICE CLEARED
        </div>
        <h2 style="margin:6px 0 10px 0;font-size:28px;">第一幕《铁窗之下》突围成功！</h2>
        <p style="font-size:14px;color:var(--text-dim);line-height:1.7;">
          你成功突破 B 栋宿舍楼封锁踏入雨夜中庭！前方百米外，A 栋“金隅国际科技园”霓虹在雨幕中闪烁，数百台猫池手机蓝光彻夜不息——第二幕《猫池迷宫》与陈明的地下室营救正待展开。
        </p>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:16px 0;font-family:var(--font-mono);font-size:12px;">
          <div style="background:#101820;border:1px solid var(--border);padding:10px;">
            难度档位：<b style="color:var(--accent-amber)">${gameState.profile.name}</b>
          </div>
          <div style="background:#101820;border:1px solid var(--border);padding:10px;">
            收集线索档案：<b style="color:var(--accent-cyan)">${gameState.documents.size} / ${totalDocs}</b>
          </div>
          <div style="background:#101820;border:1px solid var(--border);padding:10px;">
            放倒安保人数：<b>${knockedOutCount}</b>
          </div>
          <div style="background:#101820;border:1px solid var(--border);padding:10px;">
            弱电监控劫持：<b style="color:${gameState.flags.cameraHijacked ? 'var(--accent-green)' : 'var(--text-dim)'}">${gameState.flags.cameraHijacked ? '已完成' : '未触发'}</b>
          </div>
        </div>
        <div style="display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap;">
          <button class="btn" id="act1-explore">留在雨夜中庭探索</button>
          <button class="btn btn-primary" id="act1-next">潜入 A 栋 · 进入第二幕《猫池迷宫》➔</button>
        </div>
      </div>
    `;

    el.querySelector('#act1-explore')?.addEventListener('click', () => {
      this.closeModal();
      this.callbacks.onResumeGameplay();
    });
    el.querySelector('#act1-next')?.addEventListener('click', () => {
      this.closeModal();
      this.callbacks.onProceedToAct(2);
    });
  }

  showAct2Complete(knockedOutCount: number): void {
    this.closeModal();
    this.phone.close();
    this.minigame.close();
    this.dialogue.close();

    const el = document.createElement('div');
    el.className = 'modal-backdrop';
    this.root.appendChild(el);
    this.modalEl = el;

    const totalDocs = Object.keys(ACT1_DOCUMENTS).length;
    el.innerHTML = `
      <div class="modal-card" style="border-color:var(--accent-cyan);">
        <div style="font-family:var(--font-mono);color:var(--accent-cyan);letter-spacing:0.22em;font-size:12px;">
          ACT II COMPLETE // SIGNAL TRANSMITTED
        </div>
        <h2 style="margin:6px 0 10px 0;font-size:28px;">第二幕《猫池迷宫》圆满突围！</h2>
        <p style="font-size:14px;color:var(--text-dim);line-height:1.7;">
          精准定位坐标已跨越重重屏蔽送达边境反诈联勤！接应冲锋舟将于 <b>03:30</b> 抵达界河废弃排污渡口。此刻午夜 <b>00:00</b> 钟声已敲响，中雨渐密——前方货梯井直通<b>第三幕《黑屋深处》</b>（食堂与地下禁闭室），陈明正等待你的抉择！
        </p>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:16px 0;font-family:var(--font-mono);font-size:12px;">
          <div style="background:#101820;border:1px solid var(--border);padding:10px;">
            苏晴命运抉择：<b style="color:${gameState.flags.helpedSuQing ? 'var(--accent-green)' : 'var(--accent-amber)'}">${gameState.flags.helpedSuQing ? '已约定界河汇合（真结局条件+1）' : '选择独自突围'}</b>
          </div>
          <div style="background:#101820;border:1px solid var(--border);padding:10px;">
            豹哥应对方式：<b style="color:var(--accent-cyan)">${gameState.flags.baoGeSpiked ? '茶杯下药无声智取' : gameState.flags.baoGeNeutralized ? '近战/电击制服' : '幽灵潜行偷取'}</b>
          </div>
          <div style="background:#101820;border:1px solid var(--border);padding:10px;">
            累计收集犯罪物证：<b style="color:var(--accent-cyan)">${gameState.documents.size} / ${totalDocs}</b>
          </div>
          <div style="background:#101820;border:1px solid var(--border);padding:10px;">
            本幕放倒人数：<b>${knockedOutCount}</b>
          </div>
        </div>
        <div style="display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap;">
          <button class="btn" id="act2-explore">留在 A栋 3F 探索</button>
          <button class="btn btn-primary" id="act2-next">进入第三幕《黑屋深处》（午夜营救陈明）➔</button>
        </div>
      </div>
    `;

    el.querySelector('#act2-explore')?.addEventListener('click', () => {
      this.closeModal();
      this.callbacks.onResumeGameplay();
    });
    el.querySelector('#act2-next')?.addEventListener('click', () => {
      this.closeModal();
      this.callbacks.onProceedToAct(3);
    });
  }

  showAct3Complete(knockedOutCount: number): void {
    this.closeModal();
    this.phone.close();
    this.minigame.close();
    this.dialogue.close();

    const el = document.createElement('div');
    el.className = 'modal-backdrop';
    this.root.appendChild(el);
    this.modalEl = el;

    const totalDocs = Object.keys(ACT1_DOCUMENTS).length;
    el.innerHTML = `
      <div class="modal-card" style="border-color:var(--accent-amber);">
        <div style="font-family:var(--font-mono);color:var(--accent-amber);letter-spacing:0.22em;font-size:12px;">
          ACT III COMPLETE // OUT OF THE BLACK CELL
        </div>
        <h2 style="margin:6px 0 10px 0;font-size:28px;">第三幕《黑屋深处》突围成功！</h2>
        <p style="font-size:14px;color:var(--text-dim);line-height:1.7;">
          时钟推进至 <b>01:30</b>，热带强雷暴雨正猛烈拍打金隅园区！你手握物业安保蓝卡与关键线索踏出装卸区重门——前方正是<b>第四幕《断电风暴》</b>（行政楼总监室保险柜、主配电房级联跳闸与雷队长战术 Boss 战）及终章<b>第五幕《界河突围》</b>！
        </p>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:16px 0;font-family:var(--font-mono);font-size:12px;">
          <div style="background:#101820;border:1px solid var(--border);padding:10px;">
            陈明营救状态：<b style="color:${gameState.flags.rescuedChenMing ? 'var(--accent-green)' : 'var(--accent-red)'}">${gameState.flags.rescuedChenMing ? '已安全转移至暗格（真结局+1）' : '未营救'}</b>
          </div>
          <div style="background:#101820;border:1px solid var(--border);padding:10px;">
            阿坤秘密交易：<b style="color:${gameState.flags.unlockedTruckRoute ? 'var(--accent-green)' : 'var(--text-dim)'}">${gameState.flags.unlockedTruckRoute ? '已解锁终章【冷链货车线】' : '未完成交易'}</b>
          </div>
          <div style="background:#101820;border:1px solid var(--border);padding:10px;">
            累计收集犯罪物证：<b style="color:var(--accent-cyan)">${gameState.documents.size} / ${totalDocs}</b>
          </div>
          <div style="background:#101820;border:1px solid var(--border);padding:10px;">
            本幕放倒人数：<b>${knockedOutCount}</b>
          </div>
        </div>
        <div style="display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap;">
          <button class="btn" id="act3-explore">留在本区探索</button>
          <button class="btn btn-primary" id="act3-next">进入第四幕《断电风暴》（行政楼 & 雷队长 Boss）➔</button>
        </div>
      </div>
    `;

    el.querySelector('#act3-explore')?.addEventListener('click', () => {
      this.closeModal();
      this.callbacks.onResumeGameplay();
    });
    el.querySelector('#act3-next')?.addEventListener('click', () => {
      this.closeModal();
      this.callbacks.onProceedToAct(4);
    });
  }

  showAct4Complete(knockedOutCount: number): void {
    this.closeModal();
    this.phone.close();
    this.minigame.close();
    this.dialogue.close();

    const el = document.createElement('div');
    el.className = 'modal-backdrop';
    this.root.appendChild(el);
    this.modalEl = el;

    el.innerHTML = `
      <div class="modal-card" style="border-color:var(--accent-red);">
        <div style="font-family:var(--font-mono);color:var(--accent-red);letter-spacing:0.22em;font-size:12px;">
          ACT IV COMPLETE // FULL COMPOUND BLACKOUT
        </div>
        <h2 style="margin:6px 0 10px 0;font-size:28px;">第四幕《断电风暴》全园黑灯！</h2>
        <p style="font-size:14px;color:var(--text-dim);line-height:1.7;">
          三组高压总闸相继爆出蓝色电弧，整个金隅国际科技园彻底坠入黑暗与血红应急灯光！外围脉冲电子围栏已失压——前方就是终章<b>第五幕《界河突围》</b>，<b>02:45 → 03:30 实时逃生倒计时</b>即将启动！
        </p>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:16px 0;font-family:var(--font-mono);font-size:12px;">
          <div style="background:#101820;border:1px solid var(--border);padding:10px;">
            总监总账与护照：<b style="color:${gameState.flags.hasMasterEvidence ? 'var(--accent-green)' : 'var(--accent-amber)'}">${gameState.flags.hasMasterEvidence ? '已全部夺回（真结局+1）' : '未拿取'}</b>
          </div>
          <div style="background:#101820;border:1px solid var(--border);padding:10px;">
            雷队长交锋结果：<b style="color:var(--accent-cyan)">${gameState.flags.bossLeiDefeated ? '已彻底制伏' : '潜行智取绕过'}</b>
          </div>
          <div style="background:#101820;border:1px solid var(--border);padding:10px;">
            绝缘断线钳：<b style="color:${gameState.hasItem('bolt_cutter') ? 'var(--accent-green)' : 'var(--text-dim)'}">${gameState.hasItem('bolt_cutter') ? '已携带（暗渠线可用）' : '未携带'}</b>
          </div>
          <div style="background:#101820;border:1px solid var(--border);padding:10px;">
            本幕放倒人数：<b>${knockedOutCount}</b>
          </div>
        </div>
        <div style="display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap;">
          <button class="btn" id="act4-explore">留在此处探索</button>
          <button class="btn btn-primary" id="act4-next">冲入第五幕《界河突围》（实时倒计时开启！）➔</button>
        </div>
      </div>
    `;

    el.querySelector('#act4-explore')?.addEventListener('click', () => {
      this.closeModal();
      this.callbacks.onResumeGameplay();
    });
    el.querySelector('#act4-next')?.addEventListener('click', () => {
      this.closeModal();
      this.callbacks.onProceedToAct(5);
    });
  }

  showFinaleEnding(ending: 'true' | 'survivor' | 'sacrifice', route: 'culvert' | 'truck' | 'fire'): void {
    this.closeModal();
    this.phone.close();
    this.minigame.close();
    this.dialogue.close();

    const routeLabels = {
      culvert: '路线 A · 断线钳排污暗渠潜逃',
      truck: '路线 B · 阿坤冷链垃圾车伪装突围',
      fire: '路线 C · 仓库火警混乱强冲突围',
    };

    const meta = {
      true: {
        tag: 'TRUE ENDING // 破晓雷霆',
        title: '真结局：《破晓雷霆》',
        color: '#42d97c',
        story:
          '冲锋舟撕开暴雨江面驶向对岸曙光。船舱里，你紧紧护住那袋沉甸甸的 47 本受害者护照、陈明的加密 U 盘与完整洗钱总账；陈明与苏晴并肩裹着防雨布，终于长出一口气。三周后，跨境联合执法行动依据你发出的精确坐标与完整铁证，雷霆捣毁“金隅国际科技园”，解救余下百余名被困人员，幕后头目坤爷与雷队长全数落网。',
      },
      sacrifice: {
        tag: 'SACRIFICE ENDING // 火种未灭',
        title: '悲壮结局：《火种未灭》',
        color: '#f0b443',
        story:
          '武装皮卡刺眼的远光灯正压向渡口芦苇丛。你咬牙把加密手机与罪证袋用力抛进已启动的冲锋舟，转身冲向东侧橡胶林点燃强光信号弹吸引全部追兵火力。马达轰鸣远去，冲锋舟安全穿过界河——数周后，凭那批用命送出的铁证，联合执法一举拔除了金隅黑窝点。你倒在了黎明前最暗的雨夜，却替更多人点亮了回家的火种。',
      },
      survivor: {
        tag: 'SURVIVOR ENDING // 孤身渡河',
        title: '幸存结局：《孤身渡河》',
        color: '#4cd4e8',
        story:
          '冲锋舟载着你冲出枪声与探照灯交织的雨夜。你活了下来，重新踏上安全的土地。然而由于未能同时救出两位同伴或未能带齐行政楼总监室核心总账，金隅园区在次日清晨火速拆迁转移巢穴，隐没在更深的边境密林里。每逢雷雨夜，204 宿舍焊死的铁窗与未寄出的家书仍在梦中反复回响……',
      },
    }[ending];

    const totalDocs = Object.keys(ACT1_DOCUMENTS).length;
    const mins = Math.floor(gameState.playTimeSeconds / 60);
    const secs = Math.floor(gameState.playTimeSeconds % 60);

    const el = document.createElement('div');
    el.className = 'modal-backdrop';
    el.style.background = 'rgba(4, 7, 11, 0.94)';
    this.root.appendChild(el);
    this.modalEl = el;

    el.innerHTML = `
      <div class="modal-card" style="width:720px;border-color:${meta.color};">
        <div style="font-family:var(--font-mono);color:${meta.color};letter-spacing:0.25em;font-size:12px;">
          ${meta.tag}
        </div>
        <h1 style="margin:8px 0 14px 0;font-size:32px;color:#fff;">${meta.title}</h1>
        <p style="font-size:15px;line-height:1.9;color:#e4ecf2;background:#0a1118;border-left:4px solid ${meta.color};padding:16px 20px;">
          ${meta.story}
        </p>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:18px 0;font-family:var(--font-mono);font-size:12px;">
          <div style="background:#101820;border:1px solid var(--border);padding:10px;">
            最终突围路线：<b style="color:var(--accent-cyan)">${routeLabels[route]}</b>
          </div>
          <div style="background:#101820;border:1px solid var(--border);padding:10px;">
            通关难度与用时：<b style="color:var(--accent-amber)">${gameState.profile.name.split('·')[0].trim()} · ${mins}分${secs}秒</b>
          </div>
          <div style="background:#101820;border:1px solid var(--border);padding:10px;">
            同伴结局：陈明(${gameState.flags.rescuedChenMing ? '✔生还' : '✖失联'}) · 苏晴(${gameState.flags.helpedSuQing ? '✔生还' : '✖失联'})
          </div>
          <div style="background:#101820;border:1px solid var(--border);padding:10px;">
            核心物证与档案：总账(${gameState.flags.hasMasterEvidence ? '✔完整' : '✖缺失'}) · 文档 ${gameState.documents.size}/${totalDocs}
          </div>
        </div>

        <div style="font-size:12px;color:var(--accent-amber);background:rgba(240,180,67,0.08);border:1px solid rgba(240,180,67,0.3);padding:10px 14px;line-height:1.65;margin-bottom:18px;">
          <b>【反诈公益寄语】</b> 现实中没有读档重来。警惕境外“高薪招聘、免费包机、熟人介绍日进斗金”的诱骗话术，守住个人证件与底线；如遇可疑电诈或亲友失联，请立即拨打 <b>96110</b> 或 <b>110</b> 报警求助！
        </div>

        <div style="display:flex;gap:12px;justify-content:flex-end;flex-wrap:wrap;">
          <button class="btn" id="end-replay-act5">重玩第五幕（体验其他路线 / 结局）</button>
          <button class="btn btn-primary" id="end-menu">返回主界面</button>
        </div>
      </div>
    `;

    el.querySelector('#end-replay-act5')?.addEventListener('click', () => {
      this.closeModal();
      this.callbacks.onStartActDirect(5, gameState.difficulty);
    });
    el.querySelector('#end-menu')?.addEventListener('click', () => {
      this.closeModal();
      this.callbacks.onReturnToMenu();
    });
  }

  hasModalOpen(): boolean {
    return this.modalEl !== null;
  }

  closeModal(): void {
    this.modalEl?.remove();
    this.modalEl = null;
  }
}
