import { DocumentEntry, gameState } from '../core/GameState';
import { settingsStore } from '../core/Settings';
import { eventBus } from '../core/EventBus';

export interface MinigameRequest {
  kind: 'circuit' | 'lockpick' | 'keypad' | 'document' | 'signal_bridge';
  targetId: string;
  title: string;
  meta?: Record<string, unknown>;
  onSuccess?: () => void;
}

/**
 * Interactive Weak-Current / Stealth Minigame & Document UI:
 * Strictly exited via [Right-Click] or [Q] or Close button — NEVER uses Esc so Pointer Lock stays sane!
 */
export class MinigameUI {
  private container: HTMLDivElement | null = null;
  private lockpickRaf = 0;
  private lockpickCleanup: (() => void) | null = null;

  isOpen(): boolean {
    return this.container !== null;
  }

  close(): void {
    if (this.lockpickRaf) {
      cancelAnimationFrame(this.lockpickRaf);
      this.lockpickRaf = 0;
    }
    this.lockpickCleanup?.();
    this.lockpickCleanup = null;
    this.container?.remove();
    this.container = null;
  }

  open(uiRoot: HTMLElement, req: MinigameRequest, onClosed: () => void): void {
    this.close();

    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    uiRoot.appendChild(backdrop);
    this.container = backdrop;

    const finishAndClose = (succeeded: boolean) => {
      this.close();
      if (succeeded) req.onSuccess?.();
      onClosed();
    };

    if (req.kind === 'document') {
      this.renderDocument(backdrop, req, () => finishAndClose(false));
    } else if (req.kind === 'circuit') {
      this.renderCircuit(backdrop, req, () => finishAndClose(true), () => finishAndClose(false));
    } else if (req.kind === 'keypad') {
      this.renderKeypad(backdrop, req, () => finishAndClose(true), () => finishAndClose(false));
    } else if (req.kind === 'lockpick') {
      this.renderLockpick(backdrop, req, () => finishAndClose(true), () => finishAndClose(false));
    } else if (req.kind === 'signal_bridge') {
      this.renderSignalBridge(backdrop, req, () => finishAndClose(true), () => finishAndClose(false));
    }
  }

  private renderDocument(root: HTMLElement, req: MinigameRequest, onExit: () => void): void {
    const doc = req.meta?.doc as DocumentEntry | undefined;
    root.innerHTML = `
      <div class="modal-card">
        <div class="modal-header">
          <h3 class="modal-title">📄 ${doc?.title ?? req.title}</h3>
          <span class="modal-exit-hint">[右键 / Q] 收起文档</span>
        </div>
        <div style="font-size:12px;color:var(--accent-cyan);margin-bottom:10px;font-family:var(--font-mono)">
          发现地点：${doc?.location ?? 'B栋'} · ${doc?.dateLabel ?? ''}
        </div>
        <div class="doc-paper">${doc?.content ?? ''}</div>
        <div style="margin-top:16px;display:flex;justify-content:flex-end;">
          <button class="btn btn-accent btn-small" id="doc-close-btn">已收录至旧手机档案 [Q]</button>
        </div>
      </div>
    `;
    root.querySelector('#doc-close-btn')?.addEventListener('click', onExit);
  }

  private renderCircuit(root: HTMLElement, req: MinigameRequest, onSuccess: () => void, onExit: () => void): void {
    const pairs = [
      { id: 'pwr', left: 'L1 · +12V 弱电供电', right: 'R2 · 稳压旁路端子 (+12V)', color: '#f0b443' },
      { id: 'sig', left: 'L2 · TX/VIDEO 信号线', right: 'R3 · 循环帧注入端 (TX)', color: '#4cd4e8' },
      { id: 'gnd', left: 'L3 · GND 屏蔽接地', right: 'R1 · 公共接地排 (GND)', color: '#42d97c' },
    ];
    const rightShuffled = [pairs[2], pairs[0], pairs[1]];
    const matched = new Set<string>();
    let selectedLeft: string | null = null;
    let statusText = '弱电工程师短接：依次点击左侧端子与对应的右侧匹配端子完成跳线。';

    const draw = () => {
      root.innerHTML = `
        <div class="modal-card">
          <div class="modal-header">
            <h3 class="modal-title">⚡ ${req.title}</h3>
            <span class="modal-exit-hint">[右键 / Q] 退出接线</span>
          </div>
          <div style="font-size:13px;color:var(--text-dim);margin-bottom:8px;">${statusText}</div>
          <div class="circuit-board">
            <div class="circuit-col">
              ${pairs
                .map(
                  (p) => `
                <button class="circuit-node ${matched.has(p.id) ? 'matched' : selectedLeft === p.id ? 'selected' : ''}" data-left="${p.id}">
                  <span>${p.left}</span>
                  <span style="width:10px;height:10px;border-radius:50%;background:${p.color};display:inline-block;"></span>
                </button>`,
                )
                .join('')}
            </div>
            <div style="text-align:center;font-family:var(--font-mono);font-size:12px;color:var(--accent-cyan);">
              <div>已桥接</div>
              <div style="font-size:26px;font-weight:800;margin:6px 0;">${matched.size} / 3</div>
              <div style="color:var(--text-dim);font-size:11px;">12.0V DC</div>
            </div>
            <div class="circuit-col">
              ${rightShuffled
                .map(
                  (p) => `
                <button class="circuit-node ${matched.has(p.id) ? 'matched' : ''}" data-right="${p.id}">
                  <span style="width:10px;height:10px;border-radius:50%;background:${matched.has(p.id) ? p.color : '#44525e'};display:inline-block;"></span>
                  <span>${p.right}</span>
                </button>`,
                )
                .join('')}
            </div>
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-top:12px;">
            <span style="font-size:11px;color:var(--text-dim);">提示：注意观察线序标识 (+12V / TX / GND)</span>
            <button class="btn btn-small" id="circuit-cancel">断开退出 [Q]</button>
          </div>
        </div>
      `;

      root.querySelector('#circuit-cancel')?.addEventListener('click', onExit);
      root.querySelectorAll<HTMLButtonElement>('[data-left]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.left!;
          if (matched.has(id)) return;
          selectedLeft = id;
          eventBus.emit('audio:sfx', { id: 'keypad_beep', pitch: 0.9 });
          draw();
        });
      });

      root.querySelectorAll<HTMLButtonElement>('[data-right]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const rid = btn.dataset.right!;
          if (!selectedLeft || matched.has(rid)) return;
          if (selectedLeft === rid) {
            matched.add(rid);
            selectedLeft = null;
            statusText = '✔ 桥接阻抗正常，继续下一路跳线！';
            eventBus.emit('audio:sfx', { id: 'circuit_connect', pitch: 0.9 + matched.size * 0.14 });
            if (matched.size === 3) {
              eventBus.emit('audio:sfx', { id: 'keypad_success' });
              setTimeout(onSuccess, 260);
            }
          } else {
            selectedLeft = null;
            statusText = '⚠ 极性错接产生火花！请核对 (+12V / TX / GND) 标识。';
            eventBus.emit('audio:sfx', { id: 'circuit_spark' });
          }
          draw();
        });
      });
    };

    draw();
  }

  private renderKeypad(root: HTMLElement, req: MinigameRequest, onSuccess: () => void, onExit: () => void): void {
    const targetCode = String(req.meta?.code ?? '7419');
    const allowBypass = Boolean(req.meta?.allowCircuitBypass);
    let entered = '';
    let feedback = gameState.flags.knowExitCode
      ? '已从 1F 值班日志获取密码线索：7419'
      : '请输入 4 位门禁密码（线索在 1F 值班台交接记录本），或直接使用弱电短接破门。';

    const draw = () => {
      const display = (entered + '____').slice(0, 4);
      root.innerHTML = `
        <div class="modal-card" style="width:440px;">
          <div class="modal-header">
            <h3 class="modal-title">🔐 ${req.title}</h3>
            <span class="modal-exit-hint">[右键 / Q] 离开</span>
          </div>
          <div style="font-size:12px;color:var(--text-dim);margin-bottom:12px;">${feedback}</div>
          <div class="keypad-display">${display}</div>
          <div class="keypad-grid">
            ${['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '✓']
              .map((k) => `<button class="keypad-btn" data-key="${k}">${k}</button>`)
              .join('')}
          </div>
          <div style="display:flex;gap:10px;justify-content:space-between;margin-top:10px;">
            ${
              allowBypass
                ? `<button class="btn btn-accent btn-small" id="kp-bypass">⚡ 拆壳弱电短接破门</button>`
                : `<span></span>`
            }
            <button class="btn btn-small" id="kp-exit">退出 [Q]</button>
          </div>
        </div>
      `;

      root.querySelector('#kp-exit')?.addEventListener('click', onExit);
      root.querySelector('#kp-bypass')?.addEventListener('click', () => {
        this.renderCircuit(
          root,
          { ...req, kind: 'circuit', title: '中庭铁门磁力锁 · 弱电强行短接' },
          onSuccess,
          onExit,
        );
      });

      root.querySelectorAll<HTMLButtonElement>('[data-key]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const k = btn.dataset.key!;
          if (k === 'C') {
            entered = '';
            eventBus.emit('audio:sfx', { id: 'keypad_beep', pitch: 0.7 });
          } else if (k === '✓') {
            if (entered === targetCode) {
              eventBus.emit('audio:sfx', { id: 'keypad_success' });
              onSuccess();
              return;
            } else {
              eventBus.emit('audio:sfx', { id: 'keypad_error' });
              feedback = '✖ 密码错误！请查阅 1F 值班台日志，或点击下方「弱电短接破门」。';
              entered = '';
            }
          } else if (entered.length < 4) {
            entered += k;
            eventBus.emit('audio:sfx', { id: 'keypad_beep', pitch: 0.95 + entered.length * 0.08 });
            if (entered === targetCode) {
              eventBus.emit('audio:sfx', { id: 'keypad_success' });
              setTimeout(onSuccess, 180);
              return;
            }
          }
          draw();
        });
      });
    };

    draw();
  }

  private renderLockpick(root: HTMLElement, req: MinigameRequest, onSuccess: () => void, onExit: () => void): void {
    const sweetSpot = 24 + Math.random() * 132; // degrees in [0..180]
    const tolerance = 18 * gameState.profile.lockpickWindowScale;
    const assist = settingsStore.get().lockpickAssist;

    let pickAngle = 90;
    let torque = 0;
    let holding = false;
    let moveLeft = false;
    let moveRight = false;
    let lastTick = 0;

    root.innerHTML = `
      <div class="modal-card" style="width:460px;text-align:center;">
        <div class="modal-header">
          <h3 class="modal-title">🔓 ${req.title}</h3>
          <span class="modal-exit-hint">[右键 / Q] 放弃</span>
        </div>
        <div style="font-size:12px;color:var(--text-dim);margin-bottom:10px;">
          按 [A/D] 或左右移动滑块微调铁丝角度，按住 [Space / 拧动锁芯] 试探弹子解锁！
        </div>
        <canvas id="lp-canvas" width="320" height="210" style="background:#0a0f14;border:1px solid var(--border);margin:0 auto;display:block;"></canvas>
        <div style="margin:12px 0;">
          <input id="lp-slider" type="range" min="10" max="170" value="90" style="width:280px;accent-color:var(--accent-amber);" />
        </div>
        <div style="display:flex;gap:10px;justify-content:center;">
          <button class="btn btn-accent btn-small" id="lp-turn-btn">按住拧动锁芯 [Space]</button>
          <button class="btn btn-small" id="lp-cancel">退出 [Q]</button>
        </div>
      </div>
    `;

    const canvas = root.querySelector('#lp-canvas') as HTMLCanvasElement;
    const ctx = canvas.getContext('2d')!;
    const slider = root.querySelector('#lp-slider') as HTMLInputElement;
    const turnBtn = root.querySelector('#lp-turn-btn') as HTMLButtonElement;

    slider.addEventListener('input', () => {
      pickAngle = Number(slider.value);
    });
    turnBtn.addEventListener('mousedown', () => (holding = true));
    turnBtn.addEventListener('mouseup', () => (holding = false));
    turnBtn.addEventListener('mouseleave', () => (holding = false));
    root.querySelector('#lp-cancel')?.addEventListener('click', onExit);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'KeyA' || e.code === 'ArrowLeft') moveLeft = true;
      if (e.code === 'KeyD' || e.code === 'ArrowRight') moveRight = true;
      if (e.code === 'Space') holding = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'KeyA' || e.code === 'ArrowLeft') moveLeft = false;
      if (e.code === 'KeyD' || e.code === 'ArrowRight') moveRight = false;
      if (e.code === 'Space') holding = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    this.lockpickCleanup = () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };

    const tick = (now: number) => {
      if (moveLeft) pickAngle = Math.max(10, pickAngle - 1.7);
      if (moveRight) pickAngle = Math.min(170, pickAngle + 1.7);
      slider.value = String(Math.round(pickAngle));

      const dist = Math.abs(pickAngle - sweetSpot);
      const maxTurn = dist <= tolerance ? 1.0 : Math.max(0.08, 1 - (dist - tolerance) / 72);

      if (holding) {
        torque = Math.min(maxTurn, torque + 0.032);
        if (now - lastTick > 140) {
          lastTick = now;
          eventBus.emit('audio:sfx', { id: 'lockpick_tick', pitch: 0.8 + maxTurn * 0.65 });
        }
        if (torque >= 0.96 && dist <= tolerance) {
          onSuccess();
          return;
        }
      } else {
        torque = Math.max(0, torque - 0.06);
      }

      // Render brass lock cylinder + pick needle
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const cx = 160;
      const cy = 115;

      // Outer housing
      ctx.strokeStyle = '#4e5d6b';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(cx, cy, 74, 0, Math.PI * 2);
      ctx.stroke();

      // Subtle assist hint arc when Lockpick Assist is ON
      if (assist) {
        const aStart = Math.PI + ((sweetSpot - tolerance) * Math.PI) / 180;
        const aEnd = Math.PI + ((sweetSpot + tolerance) * Math.PI) / 180;
        ctx.strokeStyle = 'rgba(76, 212, 232, 0.28)';
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.arc(cx, cy, 62, aStart, aEnd);
        ctx.stroke();
      }

      // Rotating inner plug
      ctx.save();
      ctx.translate(cx, cy);
      const jitter = holding && torque >= maxTurn - 0.02 && dist > tolerance ? (Math.random() - 0.5) * 0.07 : 0;
      ctx.rotate(torque * (Math.PI * 0.45) + jitter);
      ctx.fillStyle = '#313a42';
      ctx.beginPath();
      ctx.arc(0, 0, 44, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#070a0d';
      ctx.fillRect(-5, -24, 10, 48);
      ctx.restore();

      // Wire pick indicator needle
      const rad = Math.PI + (pickAngle * Math.PI) / 180;
      ctx.strokeStyle = dist <= tolerance ? '#42d97c' : '#f0b443';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(rad) * 68, cy + Math.sin(rad) * 68);
      ctx.stroke();

      ctx.fillStyle = '#8fa3b4';
      ctx.font = '11px monospace';
      ctx.fillText(`TORQUE: ${Math.round(torque * 100)}%`, 12, 20);
      if (dist <= tolerance && holding) {
        ctx.fillStyle = '#42d97c';
        ctx.fillText('弹子已对齐！保持拧动…', 155, 20);
      }

      this.lockpickRaf = requestAnimationFrame(tick);
    };

    this.lockpickRaf = requestAnimationFrame(tick);
  }

  /**
   * Weak-Current RF Signal Bridge Minigame (Act 2 Climax in 3F B-03 Signal Well):
   * Match Frequency & Phase sliders to align carrier wave with cross-border tower signal!
   */
  private renderSignalBridge(root: HTMLElement, req: MinigameRequest, onSuccess: () => void, onExit: () => void): void {
    const targetFreq = 2.4 + Math.random() * 2.2; // 2.4..4.6
    const targetPhase = 1.0 + Math.random() * 4.2; // 1.0..5.2
    let freq = 1.6;
    let phase = 0.2;
    let lockProgress = 0;

    root.innerHTML = `
      <div class="modal-card" style="width:520px;">
        <div class="modal-header">
          <h3 class="modal-title">📡 ${req.title}</h3>
          <span class="modal-exit-hint">[右键 / Q] 断开退出</span>
        </div>
        <div style="font-size:12px;color:var(--text-dim);margin-bottom:10px;line-height:1.55;">
          调节下方<b>载波频率</b>与<b>相位偏移</b>，将青色改装手机信号与橙色跨境基站反射波完全重合，保持锁定 1 秒即可发出加密坐标！
        </div>
        <canvas id="sig-canvas" width="460" height="170" style="width:100%;background:#060c10;border:1px solid #2b4c5e;display:block;margin-bottom:12px;"></canvas>
        <div class="setting-row">
          <span>载波频率 (MHz)：<b id="sig-f-val">1.60</b></span>
          <input id="sig-f" type="range" min="1.2" max="5.2" step="0.04" value="1.6" style="width:240px;" />
        </div>
        <div class="setting-row">
          <span>相位校准 (RAD)：<b id="sig-p-val">0.20</b></span>
          <input id="sig-p" type="range" min="0" max="6.28" step="0.05" value="0.2" style="width:240px;" />
        </div>
        <div style="margin:12px 0 8px;">
          <div style="display:flex;justify-content:space-between;font-family:var(--font-mono);font-size:11px;margin-bottom:4px;">
            <span id="sig-status" style="color:var(--accent-amber);">正在搜索跨境河谷基站反射波…</span>
            <span id="sig-pct">0%</span>
          </div>
          <div class="bar-track" style="height:8px;"><div class="bar-fill-stamina" id="sig-lock-bar" style="width:0%"></div></div>
        </div>
        <div style="display:flex;justify-content:flex-end;margin-top:8px;">
          <button class="btn btn-small" id="sig-cancel">断开连接 [Q]</button>
        </div>
      </div>
    `;

    const canvas = root.querySelector('#sig-canvas') as HTMLCanvasElement;
    const ctx = canvas.getContext('2d')!;
    const fInput = root.querySelector('#sig-f') as HTMLInputElement;
    const pInput = root.querySelector('#sig-p') as HTMLInputElement;
    const fVal = root.querySelector('#sig-f-val') as HTMLElement;
    const pVal = root.querySelector('#sig-p-val') as HTMLElement;
    const statusEl = root.querySelector('#sig-status') as HTMLElement;
    const pctEl = root.querySelector('#sig-pct') as HTMLElement;
    const barEl = root.querySelector('#sig-lock-bar') as HTMLElement;

    fInput.addEventListener('input', () => {
      freq = Number(fInput.value);
      fVal.textContent = freq.toFixed(2);
    });
    pInput.addEventListener('input', () => {
      phase = Number(pInput.value);
      pVal.textContent = phase.toFixed(2);
    });
    root.querySelector('#sig-cancel')?.addEventListener('click', onExit);

    let lastTime = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const freqDiff = Math.abs(freq - targetFreq);
      let phaseDiff = Math.abs(phase - targetPhase);
      if (phaseDiff > Math.PI) phaseDiff = Math.PI * 2 - phaseDiff;
      const match = Math.max(0, 1 - freqDiff * 0.55 - phaseDiff * 0.35);

      if (match > 0.84) {
        lockProgress = Math.min(1, lockProgress + dt * 0.95);
        statusEl.textContent = '✔ 频段已对齐！正在加密发射 GPS 坐标数据包…';
        statusEl.style.color = '#42d97c';
      } else {
        lockProgress = Math.max(0, lockProgress - dt * 0.45);
        statusEl.textContent = match > 0.58 ? '信号接近锁定，继续微调频率与相位…' : '正在搜索跨境河谷基站反射波…';
        statusEl.style.color = '#f0b443';
      }

      const pct = Math.round(lockProgress * 100);
      pctEl.textContent = `${pct}%`;
      barEl.style.width = `${pct}%`;

      // Render Dual Oscilloscope Waves
      const W = canvas.width;
      const H = canvas.height;
      ctx.clearRect(0, 0, W, H);
      ctx.strokeStyle = 'rgba(76, 212, 232, 0.1)';
      ctx.beginPath();
      ctx.moveTo(0, H / 2);
      ctx.lineTo(W, H / 2);
      ctx.stroke();

      const drawWave = (f: number, ph: number, color: string, width: number) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.beginPath();
        for (let x = 0; x < W; x += 3) {
          const t = (x / W) * Math.PI * 2;
          const y = H / 2 + Math.sin(t * f + ph + now * 0.0025) * 54;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      };

      drawWave(targetFreq, targetPhase, 'rgba(240, 180, 67, 0.85)', 3);
      drawWave(freq, phase, match > 0.84 ? '#42d97c' : '#4cd4e8', 2.4);

      if (lockProgress >= 1) {
        onSuccess();
        return;
      }

      this.lockpickRaf = requestAnimationFrame(tick);
    };
    this.lockpickRaf = requestAnimationFrame(tick);
  }
}
