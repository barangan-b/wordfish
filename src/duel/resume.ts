const KEY = 'wordfish-in-duel';

/** Notes whether a duel is open, so the app can return to it after it was closed. */
export function rememberDuel(isOpen: boolean): void {
  try {
    if (isOpen) localStorage.setItem(KEY, 'yes');
    else localStorage.removeItem(KEY);
  } catch {
    // Without storage, the player can still go back through the Duel button.
  }
}

export function wasInDuel(): boolean {
  try {
    return localStorage.getItem(KEY) !== null;
  } catch {
    return false;
  }
}
