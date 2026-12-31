import { Dexie, type EntityTable } from 'dexie';
import type { GameStatus } from '../game/gameReducer.ts';

/** Guesses only. Reviews are recomputed, so engine improvements reach old games too. */
export interface GameRecord {
  id: string;
  answer: string;
  guesses: string[];
  status: GameStatus;
  /** Missing in games saved before hard mode existed. */
  isHard?: boolean;
  startedAt: number;
  finishedAt: number | null;
  wordListVersion: string;
}

export interface SettingsRecord {
  key: 'preferences';
  vibration?: boolean;
  /** Missing in settings saved before the keys could be swapped. */
  enterOnRight?: boolean;
  highContrast: boolean;
  /** Missing in settings saved before hard mode existed. */
  hardMode?: boolean;
  /** Missing until the first duel. */
  duelName?: string;
}

export const db = new Dexie('wordfish') as Dexie & {
  games: EntityTable<GameRecord, 'id'>;
  settings: EntityTable<SettingsRecord, 'key'>;
};

db.version(1).stores({ games: 'id, startedAt', settings: 'key' });
