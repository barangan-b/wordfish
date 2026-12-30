import type { DuelView } from './types.ts';

const KEY = 'wordfish-in-duel';

/** Notes the open duel, so the app can return to it after it was closed. The note runs out when the
    match must be lost, because an old one would open the app on a duel that is long gone. */
export function rememberDuel(view: DuelView | null): void {
  try {
    if (!view || view.status === 'finished') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, String(Date.now() + returnTime(view)));
  } catch {
    // Without storage, the player can still go back through the Duel button.
  }
}

function returnTime({ status, timing, expiresAt, serverNow }: DuelView): number {
  if (status === 'playing') return timing.goneAfter;
  return Math.max(timing.goneAfter, expiresAt - serverNow);
}

export function wasInDuel(): boolean {
  try {
    return Number(localStorage.getItem(KEY)) > Date.now();
  } catch {
    return false;
  }
}
