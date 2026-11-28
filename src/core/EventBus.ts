export type AlertLevel = 'relaxed' | 'suspicious' | 'searching' | 'lockdown';
export type Difficulty = 'story' | 'realistic' | 'extreme';
export type DisguiseType = 'none' | 'worker' | 'guard';
export type SurfaceType = 'concrete' | 'tile' | 'metal' | 'wood' | 'water' | 'gravel';

export interface RadioMessage {
  channel: string;
  speaker: string;
  text: string;
  duration?: number;
  urgent?: boolean;
}

export interface SubtitleMessage {
  speaker: string;
  text: string;
  duration?: number;
  tone?: 'normal' | 'thought' | 'system' | 'warning';
}

export interface DialogueChoice {
  id: string;
  label: string;
  sublabel?: string;
  tone?: 'ally' | 'cautious' | 'neutral';
  onSelect: () => void;
}

export interface DialoguePayload {
  speaker: string;
  role: string;
  text: string;
  choices: DialogueChoice[];
}

export interface GameEvents {
  'ui:toast': { text: string; kind?: 'info' | 'warn' | 'danger' | 'success' };
  'ui:subtitle': SubtitleMessage;
  'ui:radio': RadioMessage;
  'ui:objective': { title: string; detail: string; actTitle?: string };
  'audio:footstep': { surface: SurfaceType; volume: number; position?: [number, number, number] };
  'audio:sfx': { id: string; position?: [number, number, number]; volume?: number; pitch?: number };
  'audio:alert': { level: AlertLevel };
  'world:noise': { position: [number, number, number]; radius: number; source: 'player' | 'decoy' | 'door' | 'breaker' | 'combat' | 'intercom' };
  'world:breaker': { id: string; powered: boolean };
  'world:camera-hijacked': { id: string; duration: number };
  'world:door-changed': { id: string; open: boolean; locked: boolean };
  'player:damaged': { amount: number; bleed?: boolean; source: string };
  'player:captured': { reason: string; causeHint: string };
  'player:checkpoint': { id: string; label: string };
  'quest:flag': { key: string; value: boolean | number | string };
  'act:completed': { act: number; ending?: 'true' | 'survivor' | 'sacrifice'; route?: 'culvert' | 'truck' | 'fire' };
  'dialogue:open': DialoguePayload;
  'minigame:open': {
    kind: 'circuit' | 'lockpick' | 'keypad' | 'document' | 'signal_bridge';
    targetId: string;
    title: string;
    meta?: Record<string, unknown>;
    onSuccess?: () => void;
  };
}

type Listener<T> = (payload: T) => void;

export class EventBus {
  private listeners = new Map<keyof GameEvents, Set<Listener<unknown>>>();

  on<K extends keyof GameEvents>(event: K, fn: Listener<GameEvents[K]>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(fn as Listener<unknown>);
    return () => {
      set?.delete(fn as Listener<unknown>);
    };
  }

  emit<K extends keyof GameEvents>(event: K, payload: GameEvents[K]): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const fn of set) {
      try {
        (fn as Listener<GameEvents[K]>)(payload);
      } catch (err) {
        console.error(`[EventBus] Error in listener for ${String(event)}:`, err);
      }
    }
  }

  clear(): void {
    this.listeners.clear();
  }
}

export const eventBus = new EventBus();
