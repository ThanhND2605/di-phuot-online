import { DEFAULT_SOUND_SETTINGS, parseSoundSettings } from '@phuot/shared';

export type SoundSettings = Readonly<ReturnType<typeof parseSoundSettings>>;
const STORAGE_KEY = 'phuot.sound.settings';
type SettingsStorage = Pick<Storage, 'getItem' | 'setItem'>;

export class SoundSettingsStore {
  private snapshot: SoundSettings;
  private readonly listeners = new Set<() => void>();
  private readonly storage: () => SettingsStorage;

  constructor(storage: () => SettingsStorage = () => localStorage) {
    this.storage = storage;
    let raw: unknown = DEFAULT_SOUND_SETTINGS;
    try {
      raw = JSON.parse(storage().getItem(STORAGE_KEY) ?? 'null');
    } catch {
      // Private browsing and corrupt JSON must still allow playing with default sound.
    }
    this.snapshot = Object.freeze(parseSoundSettings(raw));
  }

  getSnapshot = (): SoundSettings => this.snapshot;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  setVolume(bus: keyof SoundSettings, value: number): void {
    const next = parseSoundSettings({ ...this.snapshot, [bus]: value });
    if (next.world === this.snapshot.world && next.effects === this.snapshot.effects) return;
    this.snapshot = Object.freeze(next);
    try {
      this.storage().setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Storage failure must not delay the live bus update.
    }
    this.listeners.forEach((listener) => listener());
  }
}

export const soundSettings = new SoundSettingsStore();
