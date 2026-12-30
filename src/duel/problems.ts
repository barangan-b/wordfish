import type { ProblemCode } from './types.ts';

/** Shown when the server can't be reached. */
export const NO_ANSWER = 'Duels are unavailable right now';

/** What to tell the player. Codes without a text need none, because the screen shows what is new. */
const TEXTS: Partial<Record<ProblemCode, string>> = {
  'bad-name': 'Use 2 to 12 letters or numbers',
  'not-found': 'No room has that code',
  expired: 'That code has expired',
  'room-full': 'That room is full',
  'own-room': "That's your own room",
  'already-playing': "You're already in a duel",
  'old-version': 'Update Wordfish to play duels',
  'not-a-word': 'Not in the word list',
  'breaks-hard-mode': 'You must use every clue you find',
};

export const problemText = (code: ProblemCode): string => TEXTS[code] ?? '';
