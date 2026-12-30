import { encodeWord, feedback } from '../engine/feedback.ts';

export type TileState = 'correct' | 'present' | 'absent';

/** Ordered by how much each state tells the player. The position is also the engine's digit. */
export const STATES: TileState[] = ['absent', 'present', 'correct'];

/** A guess and the colors it got. All the board needs, so it works without the answer. */
export interface PlayedRow {
  word: string;
  states: TileState[];
}

export function playedRows(guesses: string[], answer: string): PlayedRow[] {
  return guesses.map((word) => {
    const pattern = feedback(encodeWord(word), encodeWord(answer));
    return { word, states: Array.from(word, (_, i) => STATES[Math.floor(pattern / 3 ** i) % 3]) };
  });
}

/** A row from a duel server, which sends one digit per letter. */
export function rowFromColors(word: string, colors: string): PlayedRow {
  return { word, states: Array.from(colors, (digit) => STATES[Number(digit)]) };
}

/** The best state each guessed letter has earned so far. */
export function keyStates(rows: PlayedRow[]): Map<string, TileState> {
  const best = new Map<string, TileState>();
  for (const { word, states } of rows) {
    states.forEach((state, i) => {
      const current = best.get(word[i]);
      if (!current || STATES.indexOf(state) > STATES.indexOf(current)) best.set(word[i], state);
    });
  }
  return best;
}
