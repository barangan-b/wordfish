import { cluesOf } from '../engine/clues.ts';
import { hardModeCheck } from '../engine/hardMode.ts';
import { type GameState, WORD_LENGTH } from './gameReducer.ts';
import { isAllowed } from './words.ts';

const PLACES = ['1st', '2nd', '3rd', '4th', '5th'];

/** Why the typed word can't be played, or null if it can. */
export function refusalFor({ answer, guesses, draft, isHard }: GameState): string | null {
  if (draft.length < WORD_LENGTH) return 'Not enough letters';
  if (!isAllowed(draft)) return 'Not in the word list';

  const missed = isHard ? hardModeCheck(cluesOf(guesses, answer))(draft) : null;
  if (!missed) return null;
  const letter = missed.letter.toUpperCase();
  return missed.spot === undefined
    ? `Guess must contain ${letter}`
    : `${PLACES[missed.spot]} letter must be ${letter}`;
}
