import { db } from './db.ts';

export interface Settings {
  vibration: boolean;
  /** Swaps Enter and Delete on the on-screen keyboard. */
  enterOnRight: boolean;
  highContrast: boolean;
  /** The mode last picked, which the next new game starts in. */
  hardMode: boolean;
  /** The name last used in a duel, or empty. */
  duelName: string;
}

export const DEFAULT_SETTINGS: Settings = {
  vibration: false,
  enterOnRight: false,
  highContrast: false,
  hardMode: false,
  duelName: '',
};

export async function loadSettings(): Promise<Settings> {
  const record = await db.settings.get('preferences');
  if (!record) return DEFAULT_SETTINGS;
  const { key: _, ...saved } = record;
  // Settings saved by an older version may lack the newer ones.
  return { ...DEFAULT_SETTINGS, ...saved };
}

export async function saveSettings(settings: Settings): Promise<void> {
  await db.settings.put({ key: 'preferences', ...settings });
}
