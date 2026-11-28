export type QualityPreset = 'low' | 'medium' | 'high';
export type HeadbobMode = 'off' | 'mild' | 'standard';

export interface GameSettings {
  quality: QualityPreset;
  fov: number;
  headbob: HeadbobMode;
  mouseSensitivity: number;
  masterVolume: number;
  bgmVolume: number;
  sfxVolume: number;
  ambienceVolume: number;
  lockpickAssist: boolean;
  showFps: boolean;
}

const STORAGE_KEY = 'extremely_escape_settings_v1';

export const DEFAULT_SETTINGS: GameSettings = {
  quality: 'high',
  fov: 78,
  headbob: 'mild',
  mouseSensitivity: 1.0,
  masterVolume: 0.85,
  bgmVolume: 0.65,
  sfxVolume: 0.9,
  ambienceVolume: 0.75,
  lockpickAssist: true,
  showFps: false,
};

export class SettingsStore {
  private settings: GameSettings;
  private listeners = new Set<(s: GameSettings) => void>();

  constructor() {
    this.settings = this.load();
  }

  private load(): GameSettings {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULT_SETTINGS };
      const parsed = JSON.parse(raw) as Partial<GameSettings>;
      return {
        ...DEFAULT_SETTINGS,
        ...parsed,
        fov: clamp(parsed.fov ?? DEFAULT_SETTINGS.fov, 65, 100),
        mouseSensitivity: clamp(parsed.mouseSensitivity ?? DEFAULT_SETTINGS.mouseSensitivity, 0.2, 2.5),
      };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  get(): GameSettings {
    return this.settings;
  }

  update(patch: Partial<GameSettings>): void {
    this.settings = {
      ...this.settings,
      ...patch,
    };
    this.settings.fov = clamp(this.settings.fov, 65, 100);
    this.settings.mouseSensitivity = clamp(this.settings.mouseSensitivity, 0.2, 2.5);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings));
    } catch {
      // ignore storage quota errors
    }
    for (const fn of this.listeners) fn(this.settings);
  }

  subscribe(fn: (s: GameSettings) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export const settingsStore = new SettingsStore();
