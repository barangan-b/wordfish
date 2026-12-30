import { db } from './db.ts';

export interface Settings {
  highContrast: boolean;
  /** The mode last picked, which the next new game starts in. */
  hardMode: boolean;
  /** The name last used in a duel, or empty. */
  duelName: string;
}

export const DEFAULT_SETTINGS: Settings = {
  highContrast: false,
  hardMode: false,
  duelName: '',
};

export async function loadSettings(): Promise<Settings> {
  const record = await db.settings.get('preferences');
  if (!record) return DEFAULT_SETTINGS;
  const { highContrast, hardMode = false, duelName = '' } = record;
  return { highContrast, hardMode, duelName };
}

export async function saveSettings(settings: Settings): Promise<void> {
  await db.settings.put({ key: 'preferences', ...settings });
}
