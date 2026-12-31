import type { Clue } from '../engine/clues.ts';
import { hardModeCheck } from '../engine/hardMode.ts';
import { WORD_LENGTH } from './gameReducer.ts';
import { type PlayedRow, STATES } from './tiles.ts';
import { isAllowed } from './words.ts';

const PLACES = ['1st', '2nd', '3rd', '4th', '5th'];

interface Attempt {
  /** Guesses played so far. */
  rows: PlayedRow[];
  draft: string;
  isHard: boolean;
}

const clueFrom = ({ word, states }: PlayedRow): Clue => ({
  guess: word,
  pattern: states.reduce((sum, state, i) => sum + STATES.indexOf(state) * 3 ** i, 0),
});

/** Why the typed word can't be played, or null if it can. */
export function refusalFor({ rows, draft, isHard }: Attempt): string | null {
  if (draft.length < WORD_LENGTH) return 'Not enough letters';
  if (!isAllowed(draft)) return 'Not in the word list';

  const missed = isHard ? hardModeCheck(rows.map(clueFrom))(draft) : null;
  if (!missed) return null;
  const letter = missed.letter.toUpperCase();
  return missed.spot === undefined
    ? `You must use the letter ${letter}`
    : `${PLACES[missed.spot]} letter must be ${letter}`;
}
