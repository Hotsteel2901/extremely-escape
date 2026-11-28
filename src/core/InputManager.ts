export type InputMode = 'menu' | 'intro' | 'gameplay' | 'phone' | 'inventory' | 'minigame' | 'pause' | 'captured' | 'ending';

export class InputManager {
  private keysDown = new Set<string>();
  private keysPressed = new Set<string>();
  private mouseButtonsDown = new Set<number>();
  private mouseButtonsPressed = new Set<number>();
  private mouseDeltaX = 0;
  private mouseDeltaY = 0;
  private wheelDelta = 0;

  private canvas: HTMLCanvasElement | null = null;
  private mode: InputMode = 'menu';
  private pointerLocked = false;
  private lastPointerUnlockTime = 0;

  onModeKey?: (action: string) => void;
  onPointerLockChange?: (locked: boolean) => void;

  attach(canvas: HTMLCanvasElement): void {
    this.canvas = canvas;

    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('mousemove', this.handleMouseMove);
    window.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mouseup', this.handleMouseUp);
    window.addEventListener('wheel', this.handleWheel, { passive: true });
    window.addEventListener('contextmenu', this.handleContextMenu);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    window.addEventListener('blur', this.handleBlur);
  }

  detach(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('mousemove', this.handleMouseMove);
    window.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('mouseup', this.handleMouseUp);
    window.removeEventListener('wheel', this.handleWheel);
    window.removeEventListener('contextmenu', this.handleContextMenu);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    window.removeEventListener('blur', this.handleBlur);
  }

  setMode(mode: InputMode): void {
    this.mode = mode;
    this.keysDown.clear();
    this.keysPressed.clear();
    this.mouseButtonsDown.clear();
    this.mouseButtonsPressed.clear();
    this.mouseDeltaX = 0;
    this.mouseDeltaY = 0;

    if (mode !== 'gameplay' && document.pointerLockElement) {
      document.exitPointerLock();
    }
  }

  getMode(): InputMode {
    return this.mode;
  }

  isPointerLocked(): boolean {
    return this.pointerLocked;
  }

  requestPointerLock(): void {
    if (!this.canvas || this.mode !== 'gameplay') return;
    if (document.pointerLockElement === this.canvas) return;
    try {
      const p = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          // User gesture required or browser rejected; UI shows click-to-resume cleanly
        });
      }
    } catch {
      // ignore
    }
  }

  isDown(code: string): boolean {
    return this.keysDown.has(code);
  }

  wasPressed(code: string): boolean {
    return this.keysPressed.has(code);
  }

  isMouseDown(button: number): boolean {
    return this.mouseButtonsDown.has(button);
  }

  wasMousePressed(button: number): boolean {
    return this.mouseButtonsPressed.has(button);
  }

  consumeMouseDelta(): { dx: number; dy: number } {
    const res = { dx: this.mouseDeltaX, dy: this.mouseDeltaY };
    this.mouseDeltaX = 0;
    this.mouseDeltaY = 0;
    return res;
  }

  consumeWheel(): number {
    const w = this.wheelDelta;
    this.wheelDelta = 0;
    return w;
  }

  endFrame(): void {
    this.keysPressed.clear();
    this.mouseButtonsPressed.clear();
    this.mouseDeltaX = 0;
    this.mouseDeltaY = 0;
    this.wheelDelta = 0;
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;

    // Prevent browser default on Tab / Space during gameplay/overlays
    if (code === 'Tab' && this.mode !== 'menu') {
      e.preventDefault();
    }
    if (code === 'Space' && (this.mode === 'gameplay' || this.mode === 'intro' || this.mode === 'captured')) {
      e.preventDefault();
    }

    if (!e.repeat) {
      this.keysPressed.add(code);
    }
    this.keysDown.add(code);

    if (e.repeat) return;

    // Strict Pointer Lock separation:
    // Esc is RESERVED ONLY for Pause menu (never bound to closing Phone/Minigame!)
    if (code === 'Escape') {
      // Prevent browser pointerlockchange + Esc keydown double-firing from instantly closing Pause
      if (performance.now() - this.lastPointerUnlockTime < 240) {
        return;
      }
      if (this.mode === 'pause') {
        this.onModeKey?.('resume');
      } else if (this.mode === 'gameplay') {
        this.onModeKey?.('pause');
      }
      return;
    }

    // Tab / M toggles Phone (works in gameplay and phone mode)
    if (code === 'Tab' || code === 'KeyM') {
      if (this.mode === 'gameplay' || this.mode === 'phone') {
        this.onModeKey?.('toggle_phone');
        return;
      }
    }

    // B / I toggles Inventory (works in gameplay and inventory mode)
    if (code === 'KeyB' || code === 'KeyI') {
      if (this.mode === 'gameplay' || this.mode === 'inventory') {
        this.onModeKey?.('toggle_inventory');
        return;
      }
    }

    // Q exits minigames / document viewer cleanly without touching Esc
    if (code === 'KeyQ' && this.mode === 'minigame') {
      this.onModeKey?.('close_minigame');
      return;
    }

    // Quick save F5 (only valid in Story mode; UI will warn if blocked)
    if (code === 'F5' && this.mode === 'gameplay') {
      e.preventDefault();
      this.onModeKey?.('quick_save');
      return;
    }

    if (this.mode === 'gameplay') {
      if (code === 'KeyH' || code === 'Digit0') this.onModeKey?.('holster');
      else if (code === 'Digit1') this.onModeKey?.('slot_0');
      else if (code === 'Digit2') this.onModeKey?.('slot_1');
      else if (code === 'Digit3') this.onModeKey?.('slot_2');
      else if (code === 'Digit4') this.onModeKey?.('slot_3');
      else if (code === 'Digit5') this.onModeKey?.('slot_4');
      else if (code === 'KeyT') this.onModeKey?.('toggle_flashlight');
      else if (code === 'KeyC') this.onModeKey?.('toggle_crouch');
      else if (code === 'KeyR') this.onModeKey?.('use_bandage');
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keysDown.delete(e.code);
  };

  private handleMouseMove = (e: MouseEvent): void => {
    if (this.mode === 'gameplay' && this.pointerLocked) {
      // Guard against occasional huge pointer lock spike jumps
      const dx = Math.max(-180, Math.min(180, e.movementX));
      const dy = Math.max(-180, Math.min(180, e.movementY));
      this.mouseDeltaX += dx;
      this.mouseDeltaY += dy;
    }
  };

  private handleMouseDown = (e: MouseEvent): void => {
    if (this.mode === 'minigame' && e.button === 2) {
      e.preventDefault();
      this.onModeKey?.('close_minigame');
      return;
    }
    if (this.mode === 'gameplay') {
      if (!this.pointerLocked) {
        this.requestPointerLock();
        return;
      }
      if (!this.mouseButtonsDown.has(e.button)) {
        this.mouseButtonsPressed.add(e.button);
      }
      this.mouseButtonsDown.add(e.button);
    }
  };

  private handleMouseUp = (e: MouseEvent): void => {
    this.mouseButtonsDown.delete(e.button);
  };

  private handleWheel = (e: WheelEvent): void => {
    if (this.mode === 'gameplay' && this.pointerLocked) {
      this.wheelDelta += Math.sign(e.deltaY);
    }
  };

  private handleContextMenu = (e: MouseEvent): void => {
    if (this.mode !== 'menu') {
      e.preventDefault();
    }
  };

  private handlePointerLockChange = (): void => {
    const locked = document.pointerLockElement === this.canvas;
    this.pointerLocked = locked;
    this.onPointerLockChange?.(locked);
    // If browser unlocked pointer via Esc while in gameplay, open Pause menu cleanly
    if (!locked && this.mode === 'gameplay') {
      this.lastPointerUnlockTime = performance.now();
      this.onModeKey?.('pause');
    }
  };

  private handleBlur = (): void => {
    this.keysDown.clear();
    this.mouseButtonsDown.clear();
  };
}
