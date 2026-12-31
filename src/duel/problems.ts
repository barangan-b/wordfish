import type { ProblemCode } from './types.ts';

/** Shown when the server can't be reached. */
export const NO_ANSWER = "Duels aren't working right now. Try again later.";

export const TOO_OLD = 'Update the app to play duels';

/** What to tell the player. Codes without a text need none, because the screen shows what is new. */
const TEXTS: Partial<Record<ProblemCode, string>> = {
  'bad-name': 'Use 2 to 12 letters or numbers',
  'not-found': 'No room has that code',
  expired: 'That code has expired',
  'room-full': 'That room is full',
  'own-room': "That's your own room",
  'already-playing': "You're already in a duel",
  'old-version': TOO_OLD,
  started: 'That game has already started',
  'not-ready': 'Type READY first',
  'not-enough-players': 'Wait for another player to get ready',
  'captcha-failed':
    "Couldn't check that you're human. If you use an ad blocker, turn it off and try again.",
  'not-a-word': 'Not in the word list',
  'breaks-hard-mode': 'Reuse every letter you find',
};

export const problemText = (code: ProblemCode): string => TEXTS[code] ?? '';
