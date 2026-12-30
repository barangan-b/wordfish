import type { Clue } from './clues.ts';
import { tilesOf } from './clues.ts';

/** The clue a guess ignored. `spot` is set when the letter must be in that place. */
export interface MissedClue {
  letter: string;
  spot?: number;
}

const GREY = 0;
const GREEN = 2;

/** Hard mode: green letters stay in place, and yellow letters must be used again. */
export function hardModeCheck(clues: Clue[]): (word: string) => MissedClue | null {
  const greens: { letter: string; spot: number }[] = [];
  const needed = new Map<string, number>();
  for (const tiles of clues.map(tilesOf)) {
    const found = new Map<string, number>();
    for (const { letter, spot, color } of tiles) {
      if (color === GREEN) greens.push({ letter, spot });
      if (color !== GREY) found.set(letter, (found.get(letter) ?? 0) + 1);
    }
    for (const [letter, count] of found) {
      needed.set(letter, Math.max(count, needed.get(letter) ?? 0));
    }
  }

  return (word) => {
    for (const green of greens) if (word[green.spot] !== green.letter) return green;
    for (const [letter, count] of needed) {
      if (word.split(letter).length - 1 < count) return { letter };
    }
    return null;
  };
}
