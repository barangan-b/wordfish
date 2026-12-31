import type { ProblemCode } from './types.ts';

/** Shown when the server can't be reached. */
export const NO_ANSWER = 'Duels are unavailable right now';

export const TOO_OLD = 'This version is too old for duels';

/** What to tell the player. Codes without a text need none, because the screen shows what is new. */
const TEXTS: Partial<Record<ProblemCode, string>> = {
  'bad-name': 'Use 2 to 12 letters or numbers',
  'not-found': 'No room has that code',
  expired: 'That code has expired',
  'room-full': 'That room is full',
  'own-room': "That's your own room",
  'already-playing': "You're already in a duel",
  'old-version': TOO_OLD,
  started: 'That room has already started',
  'not-ready': 'Type READY first',
  'not-enough-players': 'Wait for another player to get ready',
  'captcha-failed': "Couldn't check that you're human. An ad blocker may be in the way.",
  'not-a-word': 'Not in the word list',
  'breaks-hard-mode': 'You must use every clue you find',
};

export const problemText = (code: ProblemCode): string => TEXTS[code] ?? '';
