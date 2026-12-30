/** Number of possible colorings of a five-letter guess: 3^5. */
export const PATTERN_COUNT = 243;
/** The pattern where every tile is green. */
export const SOLVED_PATTERN = PATTERN_COUNT - 1;

const WORD_LENGTH = 5;
const CODE_A = 97;

/** Turns a word into letter codes 0-25, so the hot loop never touches strings. */
export function encodeWord(word: string): Uint8Array {
  if (!/^[a-z]{5}$/.test(word)) {
    throw new Error(`Expected five lowercase letters, got "${word}"`);
  }
  return Uint8Array.from(word, (letter) => letter.charCodeAt(0) - CODE_A);
}

// Reused between calls to avoid allocating millions of arrays. Always left zeroed.
const unmatched = new Uint8Array(26);

/**
 * Colors a guess as one base-3 number: grey 0, yellow 1, green 2,
 * with the first letter in the lowest digit.
 */
export function feedback(guess: Uint8Array, answer: Uint8Array): number {
  for (let i = 0; i < WORD_LENGTH; i++) {
    if (guess[i] !== answer[i]) unmatched[answer[i]]++;
  }

  let pattern = 0;
  let digit = 1;
  for (let i = 0; i < WORD_LENGTH; i++) {
    const letter = guess[i];
    if (letter === answer[i]) {
      pattern += 2 * digit;
    } else if (unmatched[letter] > 0) {
      unmatched[letter]--;
      pattern += digit;
    }
    digit *= 3;
  }

  for (let i = 0; i < WORD_LENGTH; i++) unmatched[answer[i]] = 0;
  return pattern;
}
