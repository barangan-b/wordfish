import allowed from '../../src/data/allowed_guesses.json' with { type: 'json' };
import answers from '../../src/data/answers.json' with { type: 'json' };
import { type Clue, clueChecker } from '../../src/engine/clues.ts';
import { encodeWord, feedback } from '../../src/engine/feedback.ts';

const codeOf = new Map(allowed.map((word) => [word, encodeWord(word)]));
const encoded = (word: string) => codeOf.get(word) ?? encodeWord(word);

let opener: string | undefined;

/** A clue from the colors the server sends, one digit per letter. */
export const clueFrom = (guess: string, colors: string): Clue => ({
  guess,
  pattern: [...colors].reduce((sum, color, spot) => sum + Number(color) * 3 ** spot, 0),
});

export function possibleAnswers(clues: Clue[]): string[] {
  const fits = clueChecker(clues);
  return answers.filter((word) => fits(encoded(word)));
}

/**
 * Finds the word from the colors alone, like a player. Until it is certain, it picks the guess that
 * splits the possible answers into the most groups, and never one of them, so it can't win by luck.
 */
export function nextGuess(clues: Clue[]): { word: string; isCertain: boolean } {
  const left = possibleAnswers(clues);
  if (left.length === 1) return { word: left[0], isCertain: true };
  if (clues.length === 0 && opener) return { word: opener, isCertain: false };

  const isLeft = new Set(left);
  const codes = left.map(encoded);
  let best = { word: '', groups: 0 };
  for (const word of allowed) {
    if (isLeft.has(word)) continue;
    const code = encoded(word);
    const groups = new Set(codes.map((answer) => feedback(code, answer))).size;
    if (groups > best.groups) best = { word, groups };
  }
  if (clues.length === 0) opener = best.word;
  return { word: best.word, isCertain: false };
}
