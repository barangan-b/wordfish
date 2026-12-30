import { encodeWord, feedback } from './feedback.ts';

/** A past guess and the colors it got. */
export interface Clue {
  guess: string;
  pattern: number;
}

/** What a guess taught a player who reads the colors but doesn't know the answer list. */
export interface Learned {
  /** Found a new green or yellow, only ruled something out, or taught nothing new. */
  kind: 'found' | 'ruledOut' | 'nothing';
  /** New letters that turned out not to be in the word. */
  lettersRuledOut: number;
}

/** Returns a test for words that would have produced every clue so far. */
export function clueChecker(clues: Clue[]): (code: Uint8Array) => boolean {
  const encoded = clues.map(({ guess, pattern }) => ({ code: encodeWord(guess), pattern }));
  return (code) => encoded.every((clue) => feedback(clue.code, code) === clue.pattern);
}

const GREY = 0;
const GREEN = 2;

/** The colors every guess got against the secret word. */
export function cluesOf(guesses: string[], answer: string): Clue[] {
  const answerCode = encodeWord(answer);
  return guesses.map((guess) => ({ guess, pattern: feedback(encodeWord(guess), answerCode) }));
}

export function tilesOf({
  guess,
  pattern,
}: Clue): { letter: string; spot: number; color: number }[] {
  return Array.from(guess, (letter, spot) => ({
    letter,
    spot,
    color: Math.floor(pattern / 3 ** spot) % 3,
  }));
}

export function whatWasLearned(clues: Clue[], played: Clue): Learned {
  const present = new Set<string>();
  const seen = new Set<string>();
  const tried = new Set<string>();
  const solvedSpots = new Set<number>();
  for (const { letter, spot, color } of clues.flatMap(tilesOf)) {
    seen.add(letter);
    tried.add(letter + spot);
    if (color !== GREY) present.add(letter);
    if (color === GREEN) solvedSpots.add(spot);
  }

  const tiles = tilesOf(played);
  const colored = new Set(tiles.filter(({ color }) => color !== GREY).map(({ letter }) => letter));
  const ruledOut = new Set(
    tiles.map(({ letter }) => letter).filter((letter) => !seen.has(letter) && !colored.has(letter)),
  );
  let kind: Learned['kind'] = 'nothing';
  for (const { letter, spot, color } of tiles) {
    const isNewGreen = color === GREEN && !solvedSpots.has(spot);
    const isNewLetter = color !== GREY && !present.has(letter);
    if (isNewGreen || isNewLetter) {
      kind = 'found';
      break;
    }

    const isAbsent = seen.has(letter) && !present.has(letter);
    const isPredictable =
      isAbsent || tried.has(letter + spot) || (present.has(letter) && solvedSpots.has(spot));
    if (!isPredictable) kind = 'ruledOut';
  }
  return { kind, lettersRuledOut: ruledOut.size };
}
