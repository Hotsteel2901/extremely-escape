import { DialoguePayload, eventBus } from '../core/EventBus';

/**
 * Cinema-grade branching NPC dialogue overlay.
 * Allows moral & tactical choices that persist directly to GameState causal flags.
 */
export class DialogueUI {
  private container: HTMLDivElement | null = null;

  isOpen(): boolean {
    return this.container !== null;
  }

  close(): void {
    this.container?.remove();
    this.container = null;
  }

  open(uiRoot: HTMLElement, payload: DialoguePayload, onDone: () => void): void {
    this.close();
    const el = document.createElement('div');
    el.className = 'modal-backdrop';
    el.style.alignItems = 'flex-end';
    el.style.paddingBottom = '42px';
    this.container = el;

    el.innerHTML = `
      <div class="modal-card" style="width:740px;border-left:4px solid var(--accent-cyan);">
        <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:10px;">
          <div>
            <span style="font-size:20px;font-weight:800;color:#fff;margin-right:10px;">${payload.speaker}</span>
            <span style="font-size:12px;color:var(--accent-cyan);font-family:var(--font-mono);">${payload.role}</span>
          </div>
          <span style="font-size:11px;color:var(--text-dim);font-family:var(--font-mono);">对话抉择将影响最终结局</span>
        </div>
        <div style="font-size:15px;line-height:1.8;color:#e6eef4;background:#0a1017;border:1px solid var(--border);padding:14px 18px;margin-bottom:16px;">
          「${payload.text}」
        </div>
        <div style="display:flex;flex-direction:column;gap:9px;">
          ${payload.choices
            .map(
              (c, idx) => `
            <button class="btn ${c.tone === 'ally' ? 'btn-accent' : ''}" data-choice="${idx}" style="flex-direction:column;align-items:flex-start;gap:4px;">
              <span style="font-size:14px;">${c.label}</span>
              ${c.sublabel ? `<span style="font-size:11px;color:var(--text-dim);font-weight:400;">${c.sublabel}</span>` : ''}
            </button>
          `,
            )
            .join('')}
        </div>
      </div>
    `;

    uiRoot.appendChild(el);
    el.querySelectorAll<HTMLButtonElement>('[data-choice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.choice);
        const choice = payload.choices[idx];
        eventBus.emit('audio:sfx', { id: 'keypad_beep', pitch: 1.08 });
        this.close();
        choice?.onSelect();
        onDone();
      });
    });
  }
}
