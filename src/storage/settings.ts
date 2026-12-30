import { db } from './db.ts';

export interface Settings {
  highContrast: boolean;
  /** The mode last picked, which the next new game starts in. */
  hardMode: boolean;
}

export const DEFAULT_SETTINGS: Settings = { highContrast: false, hardMode: false };

export async function loadSettings(): Promise<Settings> {
  const record = await db.settings.get('preferences');
  if (!record) return DEFAULT_SETTINGS;
  return { highContrast: record.highContrast, hardMode: record.hardMode ?? false };
}

export async function saveSettings(settings: Settings): Promise<void> {
  await db.settings.put({ key: 'preferences', ...settings });
}
