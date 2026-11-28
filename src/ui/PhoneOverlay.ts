import { ACT1_DOCUMENTS, gameState } from '../core/GameState';
import { saveManager } from '../core/SaveManager';
import { PlayerController } from '../entities/PlayerController';
import { SecuritySystem } from '../entities/SecuritySystem';
import { SharedBuiltWorld } from '../world/WorldTypes';
import { eventBus } from '../core/EventBus';

type PhoneTab = 'map' | 'cctv' | 'docs' | 'msgs';

/**
 * Handheld Old Phone UI (Toggled via Tab / M — NEVER Esc!):
 * Supports BOTH Act 1 (Building B 2F/1F) AND Act 2 (Building A 3F/2F/1F) floorplans
 * + Live 256×144 @ 6 FPS CCTV monitor feed across all cameras in the active building!
 */
export class PhoneOverlay {
  private container: HTMLDivElement | null = null;
  private activeTab: PhoneTab = 'map';
  private mapFloor: -1 | 1 | 2 | 3 = 2;
  private cctvCanvas: HTMLCanvasElement | null = null;
  private mapCanvas: HTMLCanvasElement | null = null;
  private selectedDocId: string | null = null;
  private currentAct: 1 | 2 | 3 | 4 | 5 = 1;

  isOpen(): boolean {
    return this.container !== null;
  }

  getCctvCanvas(): HTMLCanvasElement | null {
    const unlocked =
      this.currentAct === 4
        ? gameState.flags.cameraHijackedAct4
        : this.currentAct === 3
          ? gameState.flags.cameraHijackedAct3
          : this.currentAct === 2
            ? gameState.flags.cameraHijackedAct2
            : gameState.flags.cameraHijacked;
    return this.activeTab === 'cctv' && unlocked ? this.cctvCanvas : null;
  }

  close(): void {
    this.container?.remove();
    this.container = null;
    this.cctvCanvas = null;
    this.mapCanvas = null;
  }

  open(uiRoot: HTMLElement, player: PlayerController, world: SharedBuiltWorld, security: SecuritySystem, onClose: () => void): void {
    this.close();
    this.currentAct = world.act;
    this.mapFloor = gameState.currentFloor;
    eventBus.emit('audio:sfx', { id: 'phone_open' });

    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    uiRoot.appendChild(backdrop);
    this.container = backdrop;

    const render = () => {
      const sigLabel = gameState.signalBars > 0 ? `📶 跨境微弱信号 (${gameState.signalBars}/5)` : `📵 无 SIM 信号 (0/5)`;
      backdrop.innerHTML = `
        <div class="phone-frame">
          <div class="phone-status-bar">
            <span style="color:${gameState.signalBars > 0 ? 'var(--accent-green)' : 'var(--text-dim)'}">${sigLabel}</span>
            <span>${gameState.clockLabel} · ${gameState.actTitle}</span>
            <span>🔋 31%</span>
          </div>
          <div class="phone-tabs">
            <button class="phone-tab ${this.activeTab === 'map' ? 'active' : ''}" data-tab="map">🗺 手绘图</button>
            <button class="phone-tab ${this.activeTab === 'cctv' ? 'active' : ''}" data-tab="cctv">📹 监控</button>
            <button class="phone-tab ${this.activeTab === 'docs' ? 'active' : ''}" data-tab="docs">📄 档案(${gameState.documents.size})</button>
            <button class="phone-tab ${this.activeTab === 'msgs' ? 'active' : ''}" data-tab="msgs">💬 备忘</button>
          </div>
          <div class="phone-screen" id="phone-screen-body"></div>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-top:10px;">
            <span style="font-size:11px;color:var(--text-dim);font-family:var(--font-mono);">[Tab / M] 收起旧手机</span>
            <button class="btn btn-small" id="phone-close-btn">关闭手机</button>
          </div>
        </div>
      `;

      backdrop.querySelector('#phone-close-btn')?.addEventListener('click', onClose);
      backdrop.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((b) => {
        b.addEventListener('click', () => {
          this.activeTab = b.dataset.tab as PhoneTab;
          eventBus.emit('audio:sfx', { id: 'keypad_beep', pitch: 1.15 });
          render();
        });
      });

      const body = backdrop.querySelector('#phone-screen-body') as HTMLElement;
      this.cctvCanvas = null;
      this.mapCanvas = null;

      if (this.activeTab === 'map') {
        this.renderMapTab(body, player, world, () => render());
      } else if (this.activeTab === 'cctv') {
        this.renderCctvTab(body, world, security, () => render());
      } else if (this.activeTab === 'docs') {
        this.renderDocsTab(body, () => render());
      } else {
        this.renderMsgsTab(body);
      }
    };

    render();
  }

  private renderMapTab(body: HTMLElement, player: PlayerController, world: SharedBuiltWorld, rerender: () => void): void {
    const act = world.act;
    const title =
      act === 5
        ? '外围高墙 → 香蕉林 → 界河老渡口'
        : act === 4
          ? '行政楼 & 中心主配电房 · 强电图'
          : act === 3
            ? '后勤食堂 & B1 禁闭区 · 立体布线图'
            : act === 2
              ? 'A栋业务大楼 · 立体布线图'
              : 'B栋宿舍楼 · 手绘布线图';
    body.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
        <span style="font-size:12px;font-weight:700;color:var(--accent-amber);">${title}</span>
        <div style="display:flex;gap:5px;">
          ${act === 2 ? `<button class="btn btn-small ${this.mapFloor === 3 ? 'btn-accent' : ''}" id="map-f3">3F</button>` : ''}
          ${act === 1 || act === 2 || act === 4 ? `<button class="btn btn-small ${this.mapFloor === 2 ? 'btn-accent' : ''}" id="map-f2">2F</button>` : ''}
          <button class="btn btn-small ${this.mapFloor === 1 ? 'btn-accent' : ''}" id="map-f1">${act === 5 ? '全区俯瞰' : '1F'}</button>
          ${act === 3 ? `<button class="btn btn-small ${this.mapFloor === -1 ? 'btn-accent' : ''}" id="map-fb1">B1 黑屋</button>` : ''}
        </div>
      </div>
      <canvas id="phone-map-canvas" width="396" height="250" style="width:100%;background:#101518;border:1px solid #2b3844;display:block;"></canvas>
      <div style="margin-top:8px;font-size:11px;color:var(--text-dim);display:flex;flex-wrap:wrap;gap:9px;font-family:var(--font-mono);">
        <span><b style="color:#4cd4e8">▲</b> 当前位置</span>
        ${act === 4 ? '<span><b style="color:#f0b443">⚡</b> 三组高压总闸</span><span><b style="color:#ff5252">☠</b> 雷队长</span>' : ''}
        ${act === 5 ? '<span><b style="color:#42d97c">🚤</b> 北侧界河冲锋舟</span><span><b style="color:#ff5252">🚙</b> 武装皮卡泥路</span>' : ''}
        ${act <= 3 ? '<span><b style="color:#f0b443">⚡</b> 空开</span><span><b style="color:#ff5252">●</b> 监控</span>' : ''}
        ${saveManager.canUseCheckpoint(gameState.difficulty) ? '<span><b style="color:#42d97c">★</b> 存档点</span>' : ''}
      </div>
    `;

    body.querySelector('#map-f3')?.addEventListener('click', () => { this.mapFloor = 3; rerender(); });
    body.querySelector('#map-f2')?.addEventListener('click', () => { this.mapFloor = 2; rerender(); });
    body.querySelector('#map-f1')?.addEventListener('click', () => { this.mapFloor = 1; rerender(); });
    body.querySelector('#map-fb1')?.addEventListener('click', () => { this.mapFloor = -1; rerender(); });

    this.mapCanvas = body.querySelector('#phone-map-canvas') as HTMLCanvasElement;
    if (act === 5) this.drawAct5Map(this.mapCanvas, player);
    else if (act === 4) this.drawAct4Map(this.mapCanvas, player);
    else if (act === 3) this.drawAct3Map(this.mapCanvas, player);
    else if (act === 2) this.drawBuildingAMap(this.mapCanvas, player);
    else this.drawBuildingBMap(this.mapCanvas, player);
  }

  private drawGrid(ctx: CanvasRenderingContext2D, W: number, H: number): void {
    ctx.clearRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(76, 212, 232, 0.08)';
    ctx.lineWidth = 1;
    for (let x = 0; x < W; x += 20) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }
    for (let y = 0; y < H; y += 20) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }
  }

  private drawPlayerArrow(ctx: CanvasRenderingContext2D, px: number, pz: number, yaw: number): void {
    ctx.save();
    ctx.translate(px, pz);
    ctx.rotate(-yaw);
    ctx.fillStyle = '#4cd4e8';
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5, 6);
    ctx.lineTo(-5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private drawBuildingBMap(canvas: HTMLCanvasElement, player: PlayerController): void {
    const ctx = canvas.getContext('2d')!;
    const W = canvas.width;
    const H = canvas.height;
    this.drawGrid(ctx, W, H);

    const wx = (x: number) => ((x + 15.5) / 31) * W;
    const wz = (z: number) => ((z + 9.2) / 18.4) * H;

    const drawRoom = (id: string, x1: number, z1: number, x2: number, z2: number, label: string) => {
      const explored = gameState.exploredRooms.has(id) || gameState.flags.foundMapAndPick;
      ctx.fillStyle = explored ? 'rgba(34, 52, 66, 0.55)' : 'rgba(18, 22, 28, 0.5)';
      ctx.strokeStyle = explored ? '#5c7c94' : '#2a333b';
      ctx.lineWidth = 1.5;
      ctx.fillRect(wx(x1), wz(z1), wx(x2) - wx(x1), wz(z2) - wz(z1));
      ctx.strokeRect(wx(x1), wz(z1), wx(x2) - wx(x1), wz(z2) - wz(z1));
      ctx.fillStyle = explored ? '#c2d6e4' : '#4a5864';
      ctx.font = '10px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, wx((x1 + x2) / 2), wz((z1 + z2) / 2) + 3);
    };

    if (this.mapFloor === 2) {
      drawRoom('room204', -14, -8, -6.5, -1.8, '204宿舍');
      drawRoom('closet2f', -6.5, -8, -1.5, -1.8, '储藏间');
      drawRoom('room203', -1.5, -8, 9.5, -1.8, '203宿舍');
      drawRoom('corr2f', -14, -1.8, 9.5, 1.8, '2F 走廊');
      drawRoom('wash2f', -14, 1.8, -5.0, 8, '洗漱间');
      drawRoom('room206', -5.0, 1.8, 4.0, 8, '206宿舍');
      drawRoom('riser2f', 4.0, 1.8, 9.5, 8, '弱电监控室');
      drawRoom('stairwell', 9.5, -8, 14, 2, '东楼梯间');
      ctx.fillStyle = '#f0b443';
      ctx.fillText('⚡', wx(-2.6), wz(1.5));
      ctx.fillStyle = '#ff5252';
      ctx.beginPath();
      ctx.arc(wx(9.1), wz(-1.45), 4, 0, Math.PI * 2);
      ctx.fill();
      if (saveManager.canUseCheckpoint(gameState.difficulty)) {
        ctx.fillStyle = '#42d97c';
        ctx.fillText('★', wx(-6.0), wz(6.8));
      }
    } else {
      drawRoom('boiler1f', -14, -8, 1.5, -1.8, '配电杂物间');
      drawRoom('laundry1f', 1.5, -8, 9.5, -1.8, '物业洗衣房');
      drawRoom('corr1f', -14, -1.8, 9.5, 1.8, '1F 主走廊');
      drawRoom('duty1f', -6.5, 1.8, 4.0, 8, '安保值班室');
      drawRoom('supply1f', 4.0, 1.8, 9.5, 8, '楼梯杂物角');
      drawRoom('stairwell', 9.5, -8, 14, 2, '东楼梯间');
      ctx.fillStyle = '#42d97c';
      ctx.font = 'bold 10px monospace';
      ctx.fillText('EXIT', wx(-14.2), wz(0) + 3);
      ctx.fillStyle = '#f0b443';
      ctx.fillText('⚡', wx(-4.2), wz(-2.0));
      ctx.fillStyle = '#ff5252';
      ctx.beginPath();
      ctx.arc(wx(-13.4), wz(-1.45), 4, 0, Math.PI * 2);
      ctx.fill();
      if (saveManager.canUseCheckpoint(gameState.difficulty)) {
        ctx.fillStyle = '#42d97c';
        ctx.fillText('★', wx(7.6), wz(6.8));
      }
    }

    if (gameState.currentFloor === this.mapFloor) {
      this.drawPlayerArrow(ctx, wx(player.position.x), wz(player.position.z), player.yaw);
    }
  }

  private drawBuildingAMap(canvas: HTMLCanvasElement, player: PlayerController): void {
    const ctx = canvas.getContext('2d')!;
    const W = canvas.width;
    const H = canvas.height;
    this.drawGrid(ctx, W, H);

    const wx = (x: number) => ((x + 17.5) / 35) * W;
    const wz = (z: number) => ((z + 11.2) / 22.4) * H;

    const drawRoom = (x1: number, z1: number, x2: number, z2: number, label: string, tint = 'rgba(34, 52, 66, 0.55)') => {
      ctx.fillStyle = tint;
      ctx.strokeStyle = '#5c7c94';
      ctx.lineWidth = 1.4;
      ctx.fillRect(wx(x1), wz(z1), wx(x2) - wx(x1), wz(z2) - wz(z1));
      ctx.strokeRect(wx(x1), wz(z1), wx(x2) - wx(x1), wz(z2) - wz(z1));
      ctx.fillStyle = '#d0e2ee';
      ctx.font = '10px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, wx((x1 + x2) / 2), wz((z1 + z2) / 2) + 3);
    };

    if (this.mapFloor === 1) {
      drawRoom(-16, -10, 11.5, -5.6, '北侧后勤绕行廊（辣椒粉/喷瓶/灭火器）');
      drawRoom(-16, -5.6, 11.5, 2.5, '1F 打卡安检大厅');
      drawRoom(-16, 2.5, 3.5, 10, '安保值班前台');
      drawRoom(3.5, 2.5, 11.5, 10, '配电杂物间');
      drawRoom(11.5, -10, 16, 2, '三层楼梯间');
      ctx.fillStyle = '#f0b443';
      ctx.fillText('⚡', wx(3.2), wz(-5.8));
      ctx.fillStyle = '#4cd4e8';
      ctx.fillText('📞', wx(-4.2), wz(-6.0));
      ctx.fillStyle = '#ff5252';
      ctx.beginPath();
      ctx.arc(wx(10.8), wz(-1.8), 4, 0, Math.PI * 2);
      ctx.fill();
      if (saveManager.canUseCheckpoint(gameState.difficulty)) {
        ctx.fillStyle = '#42d97c';
        ctx.fillText('★', wx(10.2), wz(8.6));
      }
    } else if (this.mapFloor === 2) {
      drawRoom(-16, -10, 11.5, 5.0, '2F 320路“猫池”手机墙群控大厅', 'rgba(20, 56, 84, 0.62)');
      drawRoom(-16, 5.0, -2.0, 10, '2F 茶水间（安眠滴剂）');
      drawRoom(-2.0, 5.0, 11.5, 10, '杂物储藏间');
      drawRoom(11.5, -10, 16, 2, '三层楼梯间');
      ctx.fillStyle = '#f0b443';
      ctx.fillText('⚡', wx(10.5), wz(-5.2));
      ctx.fillStyle = '#4cd4e8';
      ctx.fillText('📞', wx(10.6), wz(4.6));
      ctx.fillStyle = '#ff5252';
      ctx.beginPath();
      ctx.arc(wx(10.8), wz(-4.5), 4, 0, Math.PI * 2);
      ctx.fill();
    } else {
      drawRoom(-16, -10, -5.5, -2.2, '苏晴翻译工位');
      drawRoom(-5.5, -10, 11.5, -2.2, '豹哥组长室（黄卡/SIM/茶杯）', 'rgba(72, 34, 34, 0.55)');
      drawRoom(-16, -2.2, 11.5, 2.2, '3F 管理层走廊');
      drawRoom(-16, 2.2, -5.5, 10, 'B-03 弱电信号井 📡', 'rgba(18, 66, 62, 0.62)');
      drawRoom(-5.5, 2.2, 11.5, 10, '监控弱电室 & 档案间');
      drawRoom(11.5, -10, 16, 2, '三层楼梯间');
      drawRoom(11.5, 2, 16, 10, '货梯出口➔', 'rgba(22, 68, 38, 0.62)');
      ctx.fillStyle = '#f0b443';
      ctx.fillText('⚡', wx(-4.8), wz(2.0));
      ctx.fillStyle = '#4cd4e8';
      ctx.fillText('📞', wx(8.8), wz(-1.8));
      ctx.fillStyle = '#ff5252';
      ctx.beginPath();
      ctx.arc(wx(10.8), wz(-1.6), 4, 0, Math.PI * 2);
      ctx.fill();
      if (saveManager.canUseCheckpoint(gameState.difficulty)) {
        ctx.fillStyle = '#42d97c';
        ctx.fillText('★', wx(-3.2), wz(8.8));
      }
    }

    if (gameState.currentFloor === this.mapFloor) {
      this.drawPlayerArrow(ctx, wx(player.position.x), wz(player.position.z), player.yaw);
    }
  }

  private drawAct3Map(canvas: HTMLCanvasElement, player: PlayerController): void {
    const ctx = canvas.getContext('2d')!;
    const W = canvas.width;
    const H = canvas.height;
    this.drawGrid(ctx, W, H);

    const wx = (x: number) => ((x + 17.5) / 35) * W;
    const wz = (z: number) => ((z + 11.2) / 22.4) * H;
    const drawRoom = (x1: number, z1: number, x2: number, z2: number, label: string, tint = 'rgba(34, 52, 66, 0.55)') => {
      ctx.fillStyle = tint;
      ctx.strokeStyle = '#5c7c94';
      ctx.lineWidth = 1.4;
      ctx.fillRect(wx(x1), wz(z1), wx(x2) - wx(x1), wz(z2) - wz(z1));
      ctx.strokeRect(wx(x1), wz(z1), wx(x2) - wx(x1), wz(z2) - wz(z1));
      ctx.fillStyle = '#d0e2ee';
      ctx.font = '10px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, wx((x1 + x2) / 2), wz((z1 + z2) / 2) + 3);
    };

    if (this.mapFloor === -1) {
      drawRoom(-16, -10, -9.5, -2.2, '03号黑屋(陈明🗝)', 'rgba(84, 34, 34, 0.62)');
      drawRoom(-9.5, -10, -3.0, -2.2, '02号空牢');
      drawRoom(-3.0, -10, 11.5, -2.2, '地下排水泵房');
      drawRoom(-16, -2.2, 11.5, 2.2, 'B1 潮湿水牢通道');
      drawRoom(-16, 2.2, -2.0, 10, '杂物储室');
      drawRoom(-2.0, 2.2, 11.5, 10, '审讯值班室（蓝卡/密码）', 'rgba(26, 60, 74, 0.62)');
      drawRoom(11.5, -10, 16, 2, '地下楼梯');
      ctx.fillStyle = '#4cd4e8';
      ctx.fillText('💧', wx(-2.5), wz(0.2));
      ctx.fillStyle = '#f0b443';
      ctx.fillText('⚡', wx(8.5), wz(-2.0));
      ctx.fillStyle = '#ff5252';
      ctx.beginPath();
      ctx.arc(wx(10.6), wz(-1.6), 4, 0, Math.PI * 2);
      ctx.fill();
      if (saveManager.canUseCheckpoint(gameState.difficulty)) {
        ctx.fillStyle = '#42d97c';
        ctx.fillText('★', wx(0.2), wz(-8.6));
      }
    } else {
      drawRoom(-16, -10, -2, 3.5, '1F 午夜大食堂');
      drawRoom(-2, -10, 6.2, 3.5, '不锈钢后厨（阿坤）', 'rgba(32, 62, 54, 0.58)');
      drawRoom(6.2, -10, 11.5, -5.0, '步入冷库');
      drawRoom(-16, 3.5, -3.5, 10, '装卸值班室（阿坤药盒）', 'rgba(68, 52, 26, 0.58)');
      drawRoom(-3.5, 3.5, 11.5, 10, '垃圾装卸中转站');
      drawRoom(11.5, -10, 16, 2, '下B1楼梯');
      drawRoom(11.5, 2, 16, 10, '蓝卡出口➔', 'rgba(22, 68, 38, 0.62)');
      ctx.fillStyle = '#f0b443';
      ctx.fillText('⚡', wx(-3.2), wz(3.3));
      ctx.fillStyle = '#ff5252';
      ctx.beginPath();
      ctx.arc(wx(10.6), wz(4.2), 4, 0, Math.PI * 2);
      ctx.fill();
      if (saveManager.canUseCheckpoint(gameState.difficulty)) {
        ctx.fillStyle = '#42d97c';
        ctx.fillText('★', wx(10.2), wz(-8.8));
      }
    }

    if (gameState.currentFloor === this.mapFloor) {
      this.drawPlayerArrow(ctx, wx(player.position.x), wz(player.position.z), player.yaw);
    }
  }

  private drawAct4Map(canvas: HTMLCanvasElement, player: PlayerController): void {
    const ctx = canvas.getContext('2d')!;
    const W = canvas.width;
    const H = canvas.height;
    this.drawGrid(ctx, W, H);

    const wx = (x: number) => ((x + 19.5) / 39) * W;
    const wz = (z: number) => ((z + 13.5) / 27) * H;
    const drawRoom = (x1: number, z1: number, x2: number, z2: number, label: string, tint = 'rgba(34, 52, 66, 0.55)') => {
      ctx.fillStyle = tint;
      ctx.strokeStyle = '#5c7c94';
      ctx.lineWidth = 1.4;
      ctx.fillRect(wx(x1), wz(z1), wx(x2) - wx(x1), wz(z2) - wz(z1));
      ctx.strokeRect(wx(x1), wz(z1), wx(x2) - wx(x1), wz(z2) - wz(z1));
      ctx.fillStyle = '#d0e2ee';
      ctx.font = '10px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, wx((x1 + x2) / 2), wz((z1 + z2) / 2) + 3);
    };

    if (this.mapFloor === 2) {
      drawRoom(-18, -12, -2, -2.5, '2F 坤爷总监室（保险柜 3806）', 'rgba(84, 58, 22, 0.62)');
      drawRoom(-2, -12, 13.5, -2.5, '2F 财务档案层');
      drawRoom(13.5, -12, 18, -2.5, '楼梯');
      if (saveManager.canUseCheckpoint(gameState.difficulty)) {
        ctx.fillStyle = '#42d97c';
        ctx.fillText('★', wx(11.5), wz(-10.6));
      }
    } else {
      drawRoom(-18, -12, -4, -2.5, '1F 物业总监控中心', 'rgba(20, 62, 60, 0.6)');
      drawRoom(-4, -12, 18, -2.5, '1F 行政大厅 & 上2F楼梯');
      drawRoom(-18, -2.5, 18, 2.5, '暴雨中庭（西门：高管红卡出口➔）', 'rgba(24, 42, 68, 0.55)');
      drawRoom(-18, 2.5, 18, 12, '1F 中心主配电房（三组高压总闸 ⚡ + 雷队长）', 'rgba(84, 28, 28, 0.58)');
      ctx.fillStyle = '#f0b443';
      ctx.fillText('⚡1', wx(-10), wz(11.2));
      ctx.fillText('⚡2', wx(0.5), wz(11.2));
      ctx.fillText('⚡3', wx(11), wz(11.2));
      ctx.fillStyle = '#4cd4e8';
      ctx.fillText('💧', wx(0.5), wz(4.6));
      if (saveManager.canUseCheckpoint(gameState.difficulty)) {
        ctx.fillStyle = '#42d97c';
        ctx.fillText('★', wx(-16.2), wz(10.6));
      }
    }

    if (gameState.currentFloor === this.mapFloor) {
      this.drawPlayerArrow(ctx, wx(player.position.x), wz(player.position.z), player.yaw);
    }
  }

  private drawAct5Map(canvas: HTMLCanvasElement, player: PlayerController): void {
    const ctx = canvas.getContext('2d')!;
    const W = canvas.width;
    const H = canvas.height;
    this.drawGrid(ctx, W, H);

    const wx = (x: number) => ((x + 25) / 50) * W;
    const wz = (z: number) => ((z + 60) / 76) * H;
    const drawZone = (x1: number, z1: number, x2: number, z2: number, label: string, tint: string) => {
      ctx.fillStyle = tint;
      ctx.strokeStyle = '#5c7c94';
      ctx.lineWidth = 1.2;
      ctx.fillRect(wx(x1), wz(z1), wx(x2) - wx(x1), wz(z2) - wz(z1));
      ctx.strokeRect(wx(x1), wz(z1), wx(x2) - wx(x1), wz(z2) - wz(z1));
      ctx.fillStyle = '#d6e6f0';
      ctx.font = '10px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, wx((x1 + x2) / 2), wz((z1 + z2) / 2) + 3);
    };

    drawZone(-23, -58, 23, -46, '界河水域 · 接应冲锋舟 🚤 (木栈渡口)', 'rgba(18, 72, 68, 0.7)');
    drawZone(-23, -46, 23, -4, '暴雨香蕉林（小心 Z=-24 武装皮卡泥路 🚙）', 'rgba(26, 48, 30, 0.62)');
    drawZone(-23, -4, 23, 14, '外围高墙区（西:暗渠A · 中:火警C · 东:冷链车B）', 'rgba(54, 34, 34, 0.58)');

    // Pickup road dashed line
    ctx.strokeStyle = '#ff6058';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(wx(-22), wz(-24.5));
    ctx.lineTo(wx(22), wz(-24.5));
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#42d97c';
    ctx.fillText('A暗渠', wx(-13.5), wz(-4));
    ctx.fillText('C中门', wx(0), wz(-4));
    ctx.fillText('B货车', wx(12.5), wz(5));

    this.drawPlayerArrow(ctx, wx(player.position.x), wz(player.position.z), player.yaw);
  }

  private renderCctvTab(body: HTMLElement, world: SharedBuiltWorld, security: SecuritySystem, rerender: () => void): void {
    const unlocked =
      world.act === 4
        ? gameState.flags.cameraHijackedAct4
        : world.act === 3
          ? gameState.flags.cameraHijackedAct3
          : world.act === 2
            ? gameState.flags.cameraHijackedAct2
            : gameState.flags.cameraHijacked;
    if (world.act === 5) {
      body.innerHTML = `<div style="padding:36px 14px;text-align:center;color:var(--accent-amber);font-size:13px;">⚡ 全园主配电房已级联断电！全部安防监控已彻底瘫痪离线！</div>`;
      return;
    }
    if (!unlocked) {
      body.innerHTML = `
        <div style="padding:36px 14px;text-align:center;color:var(--text-dim);">
          <div style="font-size:30px;margin-bottom:10px;">📡</div>
          <div style="font-weight:700;color:var(--text-main);margin-bottom:8px;">尚未接入本栋安防监控流</div>
          <div style="font-size:12px;line-height:1.65;">
            ${
              world.act === 4
                ? '前往 <b>行政楼 1F 西北角物业总监控中心</b> 短接报警总台，即可接入本区全部三路实时监控！'
                : world.act === 3
                  ? '前往 <b>B1 审讯值班室东南角弱电盒</b> 短接后，即可在此实时监看 1F 装卸站与 B1 禁闭走廊！'
                  : world.act === 2
                    ? '前往 <b>A栋 3F 东南侧监控弱电室</b> 短接总盒后，即可在此实时预览 A栋 1F/2F/3F 全部三路 256×144 低帧监控！'
                    : '前往 <b>B栋 2F 东侧弱电监控井室</b> 短接监控接线盒后，即可在此实时查看 256×144 低帧安保监控分屏。'
            }
          </div>
        </div>
      `;
      return;
    }

    const cam = world.cameras[security.getActiveCameraIndex() % world.cameras.length];
    body.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
        <span style="font-size:12px;font-family:var(--font-mono);color:var(--accent-green);">● SIGNAL LOCKED (256×144 @ 6FPS)</span>
        <button class="btn btn-accent btn-small" id="cctv-next">切换机位 (${(security.getActiveCameraIndex() % world.cameras.length) + 1}/${world.cameras.length})</button>
      </div>
      <canvas id="phone-cctv-canvas" class="cctv-canvas" width="256" height="144"></canvas>
      <div style="margin-top:10px;font-size:12px;color:var(--text-dim);line-height:1.6;">
        当前机位：<b style="color:var(--text-main)">${cam?.label ?? 'CAM'}</b><br/>
        已通过弱电环路低帧分流，不会惊动物业总控室。
      </div>
    `;
    this.cctvCanvas = body.querySelector('#phone-cctv-canvas') as HTMLCanvasElement;
    body.querySelector('#cctv-next')?.addEventListener('click', () => {
      security.cyclePhoneCamera(world.cameras.length);
      eventBus.emit('audio:sfx', { id: 'keypad_beep', pitch: 1.25 });
      rerender();
    });
  }

  private renderDocsTab(body: HTMLElement, rerender: () => void): void {
    const ids = Array.from(gameState.documents);
    if (ids.length === 0) {
      body.innerHTML = `<div style="padding:36px 12px;text-align:center;color:var(--text-dim);font-size:12px;">暂未收集到任何园区文档或线索。</div>`;
      return;
    }

    if (this.selectedDocId && ACT1_DOCUMENTS[this.selectedDocId]) {
      const doc = ACT1_DOCUMENTS[this.selectedDocId];
      body.innerHTML = `
        <button class="btn btn-small" id="doc-back" style="margin-bottom:10px;">← 返回档案列表</button>
        <div style="font-weight:700;margin-bottom:4px;color:var(--accent-amber);">${doc.title}</div>
        <div style="font-size:11px;color:var(--text-dim);margin-bottom:8px;">${doc.location} · ${doc.dateLabel}</div>
        <div class="doc-paper" style="padding:12px;font-size:12px;">${doc.content}</div>
      `;
      body.querySelector('#doc-back')?.addEventListener('click', () => {
        this.selectedDocId = null;
        rerender();
      });
      return;
    }

    body.innerHTML = ids
      .map((id) => {
        const d = ACT1_DOCUMENTS[id];
        if (!d) return '';
        return `
          <div class="diff-card" data-doc="${id}" style="margin-bottom:8px;">
            <div class="diff-head">
              <span class="diff-name">${d.title}</span>
              <span class="diff-badge">${d.location}</span>
            </div>
            <div class="diff-desc">${d.content.slice(0, 52)}...</div>
          </div>
        `;
      })
      .join('');

    body.querySelectorAll<HTMLElement>('[data-doc]').forEach((el) => {
      el.addEventListener('click', () => {
        this.selectedDocId = el.dataset.doc!;
        rerender();
      });
    });
  }

  private renderMsgsTab(body: HTMLElement): void {
    const sigMsg =
      gameState.signalBars >= 3
        ? `✔ 检测到河谷跨境基站反射波 (${gameState.signalBars}/5 格)！可立即在 B-03 光猫端口发射求救坐标！`
        : gameState.signalBars > 0
          ? `检测到微量跨境杂波 (${gameState.signalBars}/5 格)，靠近 3F 西南角 B-03 弱电井可增强信号。`
          : `无线信号探测：0 / 5 格（需前往 A栋 3F 西南角 B-03 弱电信号井）。`;

    body.innerHTML = `
      <div style="background:${gameState.signalBars >= 3 ? 'rgba(66,217,124,0.14)' : 'rgba(232,69,69,0.12)'};border:1px solid ${gameState.signalBars >= 3 ? 'rgba(66,217,124,0.45)' : 'rgba(232,69,69,0.35)'};padding:8px 10px;margin-bottom:10px;font-size:11px;font-family:var(--font-mono);">
        ${sigMsg}
      </div>
      ${gameState.phoneMessages
        .map(
          (m) => `
        <div style="background:#10171f;border:1px solid var(--border);padding:9px 11px;margin-bottom:8px;">
          <div style="display:flex;justify-content:space-between;font-size:11px;color:var(--accent-cyan);margin-bottom:4px;">
            <b>${m.sender}</b><span>${m.time}</span>
          </div>
          <div style="font-size:12px;line-height:1.55;color:#dce5ec;">${m.text}</div>
        </div>
      `,
        )
        .join('')}
    `;
  }
}
