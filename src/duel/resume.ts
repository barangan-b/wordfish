import { type DuelView, type GroupView, isGroup } from './types.ts';

const KEY = 'wordfish-in-duel';
/** How long the server shows the result to a player who was away. */
const RESULT_TIME = 10 * 60_000;

/** When, by this device's clock, an open duel stops mattering. */
interface Note {
  /** By then the match is over, or lost by staying away. */
  endsAt: number;
  /** By then the result is gone too. */
  forgetAt: number;
}

/** Notes the open duel, so the app can return to it after it was closed. */
export function rememberDuel(view: DuelView | GroupView | null): void {
  try {
    if (!view) {
      localStorage.removeItem(KEY);
      return;
    }
    const endsAt = Date.now() + timeLeft(view);
    const note: Note = { endsAt, forgetAt: endsAt + RESULT_TIME };
    localStorage.setItem(KEY, JSON.stringify(note));
  } catch {
    // Without storage, the player can still go back through the Duel button.
  }
}

function timeLeft(view: DuelView | GroupView): number {
  const { status, timing, expiresAt, serverNow } = view;
  if (status === 'finished') return 0;
  // A group goes on without a player, who can come back until it ends.
  if (status === 'playing' && isGroup(view)) return view.lastsUntil - serverNow;
  if (status === 'playing') return timing.goneAfter;
  return Math.max(timing.goneAfter, expiresAt - serverNow);
}

function readNote(): Partial<Note> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}');
  } catch {
    return {};
  }
}

/** Whether there may be a match or a result to return to. */
export const wasInDuel = (): boolean => (readNote().forgetAt ?? 0) > Date.now();

/** Whether the match may still be going, so that it's worth trying again and again to return. */
export const mayStillPlay = (): boolean => (readNote().endsAt ?? 0) > Date.now();
