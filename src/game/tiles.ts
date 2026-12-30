import { encodeWord, feedback } from '../engine/feedback.ts';

export type TileState = 'correct' | 'present' | 'absent';

/** Ordered by how much each state tells the player, so states can be compared. */
const STATES: TileState[] = ['absent', 'present', 'correct'];

export function tileStates(guess: string, answer: string): TileState[] {
  let pattern = feedback(encodeWord(guess), encodeWord(answer));
  return Array.from(guess, () => {
    const state = STATES[pattern % 3];
    pattern = Math.floor(pattern / 3);
    return state;
  });
}

/** The best state each guessed letter has earned so far. */
export function keyStates(guesses: string[], answer: string): Map<string, TileState> {
  const best = new Map<string, TileState>();
  for (const guess of guesses) {
    tileStates(guess, answer).forEach((state, i) => {
      const current = best.get(guess[i]);
      if (!current || STATES.indexOf(state) > STATES.indexOf(current)) best.set(guess[i], state);
    });
  }
  return best;
}
