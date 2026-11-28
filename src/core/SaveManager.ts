import { Difficulty } from './EventBus';
import { GameState, InventoryItem, PhoneMessage, WorldFlags } from './GameState';

export interface DoorSaveState {
  id: string;
  open: boolean;
  locked: boolean;
}

export interface GuardSaveState {
  id: string;
  position: [number, number, number];
  yaw: number;
  knockedOut: boolean;
  hidden: boolean;
}

export interface WorldSnapshot {
  doors: DoorSaveState[];
  breakers: Record<string, boolean>;
  camerasHijacked: string[];
  pickedUpIds: string[];
  guards: GuardSaveState[];
}

export interface SaveSlotData {
  slotId: string;
  kind: 'checkpoint' | 'manual';
  savedAt: number;
  difficulty: Difficulty;
  act: number;
  actTitle: string;
  clockLabel: string;
  roomLabel: string;
  checkpointLabel: string;
  playTimeSeconds: number;
  player: {
    position: [number, number, number];
    yaw: number;
    pitch: number;
    health: number;
    stamina: number;
    bleeding: boolean;
    disguise: GameState['disguise'];
    holstered: boolean;
    equippedSlot: number;
    flashlightOn: boolean;
    crouched: boolean;
  };
  inventory: InventoryItem[];
  quickSlots: (string | null)[];
  documents: string[];
  exploredRooms: string[];
  phoneMessages: PhoneMessage[];
  flags: WorldFlags;
  world: WorldSnapshot;
}

const PREFIX = 'extremely_escape_save_v1_';
export const CHECKPOINT_SLOT_ID = 'checkpoint_auto';
export const MANUAL_SLOT_IDS = ['manual_1', 'manual_2', 'manual_3'] as const;

export class SaveManager {
  /** Strict difficulty save rule: ONLY Story mode allows manual save anytime */
  canManualSave(difficulty: Difficulty): boolean {
    return difficulty === 'story';
  }

  /** Strict difficulty save rule: Extreme Hardcore disables ALL checkpoints & saves */
  canUseCheckpoint(difficulty: Difficulty): boolean {
    return difficulty !== 'extreme';
  }

  save(slotId: string, data: SaveSlotData): { ok: boolean; reason?: string } {
    if (data.kind === 'manual' && !this.canManualSave(data.difficulty)) {
      return { ok: false, reason: '仅「简单 · 剧情体验」模式开放随时存档' };
    }
    if (data.kind === 'checkpoint' && !this.canUseCheckpoint(data.difficulty)) {
      return { ok: false, reason: '「极境 · 硬核铁人」模式已禁用所有存档点' };
    }
    try {
      localStorage.setItem(PREFIX + slotId, JSON.stringify(data));
      return { ok: true };
    } catch (err) {
      console.error('[SaveManager] Failed to save:', err);
      return { ok: false, reason: '浏览器存储空间不足' };
    }
  }

  load(slotId: string): SaveSlotData | null {
    try {
      const raw = localStorage.getItem(PREFIX + slotId);
      if (!raw) return null;
      return JSON.parse(raw) as SaveSlotData;
    } catch {
      return null;
    }
  }

  delete(slotId: string): void {
    try {
      localStorage.removeItem(PREFIX + slotId);
    } catch {
      // ignore
    }
  }

  listAll(): SaveSlotData[] {
    const ids = [CHECKPOINT_SLOT_ID, ...MANUAL_SLOT_IDS];
    const results: SaveSlotData[] = [];
    for (const id of ids) {
      const slot = this.load(id);
      if (slot) results.push(slot);
    }
    return results.sort((a, b) => b.savedAt - a.savedAt);
  }

  getLatestSave(): SaveSlotData | null {
    const all = this.listAll();
    return all.length > 0 ? all[0] : null;
  }

  clearCheckpoint(): void {
    this.delete(CHECKPOINT_SLOT_ID);
  }
}

export const saveManager = new SaveManager();
