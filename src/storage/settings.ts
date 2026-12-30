import { db } from './db.ts';

export interface Settings {
  vibration: boolean;
  highContrast: boolean;
  /** The mode last picked, which the next new game starts in. */
  hardMode: boolean;
  /** The name last used in a duel, or empty. */
  duelName: string;
}

export const DEFAULT_SETTINGS: Settings = {
  vibration: false,
  highContrast: false,
  hardMode: false,
  duelName: '',
};

export async function loadSettings(): Promise<Settings> {
  const record = await db.settings.get('preferences');
  if (!record) return DEFAULT_SETTINGS;
  const { vibration = false, highContrast, hardMode = false, duelName = '' } = record;
  return { vibration, highContrast, hardMode, duelName };
}

export async function saveSettings(settings: Settings): Promise<void> {
  await db.settings.put({ key: 'preferences', ...settings });
}
