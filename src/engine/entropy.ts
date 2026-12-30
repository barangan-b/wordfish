import { PATTERN_COUNT, SOLVED_PATTERN } from './feedback.ts';
import { THRESHOLDS } from './thresholds.ts';

export interface Split {
  /** Average information the guess reveals, in bits. */
  entropy: number;
  /** How many different feedback patterns the guess could produce. */
  buckets: number;
  /** The most answers that could still be left if this guess is wrong. */
  largestMiss: number;
}

export interface MoveContext {
  /** The guess is on the answer list and fits every clue. */
  isCandidate: boolean;
  candidateCount: number;
  /** Guesses left, including this one. */
  guessesLeft: number;
}

/** Base-3 place value of each tile. */
const PLACE = [1, 3, 9, 27, 81];

/** Possible answers, laid out for fast scanning. */
export interface CandidateSet {
  count: number;
  /** All letters back to back, five per word. */
  letters: Uint8Array;
  /** One bit per letter each word contains. */
  letterMasks: Uint32Array;
}

export function prepareCandidates(words: Uint8Array[]): CandidateSet {
  const letters = new Uint8Array(words.length * 5);
  words.forEach((word, i) => {
    letters.set(word, i * 5);
  });
  const maskOf = (word: Uint8Array) => word.reduce((mask, letter) => mask | (1 << letter), 0);
  return { count: words.length, letters, letterMasks: Uint32Array.from(words, maskOf) };
}

// Reused between calls to avoid allocating per guess. Always left zeroed.
const counts = new Uint16Array(PATTERN_COUNT);

/** Groups the possible answers by the feedback the guess would get against each. */
export function splitCandidates(guess: Uint8Array, candidates: CandidateSet): Split {
  countPatterns(guess, candidates);

  let entropy = 0;
  let buckets = 0;
  let largestMiss = 0;
  for (let pattern = 0; pattern < PATTERN_COUNT; pattern++) {
    const size = counts[pattern];
    if (size === 0) continue;
    const share = size / candidates.count;
    entropy -= share * Math.log2(share);
    buckets++;
    if (pattern !== SOLVED_PATTERN) largestMiss = Math.max(largestMiss, size);
    counts[pattern] = 0;
  }
  // Avoids -0 when there is only one bucket.
  return { entropy: entropy || 0, buckets, largestMiss };
}

/**
 * Counts how many answers would give each pattern, following the same rules as feedback().
 *
 * Usually each tile stands alone: green on a match, otherwise yellow if the answer has the
 * letter anywhere. Only an answer containing a letter the guess repeats needs more care.
 */
function countPatterns(guess: Uint8Array, { letters, letterMasks }: CandidateSet): void {
  const [g0, g1, g2, g3, g4] = guess;
  const repeats = repeatedLetters(guess);
  for (let i = 0, at = 0; i < letterMasks.length; i++, at += 5) {
    const mask = letterMasks[i];
    const pattern =
      mask & repeats
        ? patternWithRepeats(guess, letters, at)
        : (letters[at] === g0 ? 2 : (mask >> g0) & 1) +
          (letters[at + 1] === g1 ? 6 : ((mask >> g1) & 1) * 3) +
          (letters[at + 2] === g2 ? 18 : ((mask >> g2) & 1) * 9) +
          (letters[at + 3] === g3 ? 54 : ((mask >> g3) & 1) * 27) +
          (letters[at + 4] === g4 ? 162 : ((mask >> g4) & 1) * 81);
    counts[pattern]++;
  }
}

/** One bit per letter that appears more than once in the word. */
function repeatedLetters(word: Uint8Array): number {
  let seen = 0;
  let repeated = 0;
  for (const letter of word) {
    repeated |= seen & (1 << letter);
    seen |= 1 << letter;
  }
  return repeated;
}

function patternWithRepeats(guess: Uint8Array, letters: Uint8Array, at: number): number {
  let pattern = 0;
  let greens = 0;
  for (let g = 0; g < 5; g++) {
    if (guess[g] === letters[at + g]) {
      greens |= 1 << g;
      pattern += 2 * PLACE[g];
    }
  }
  // Each letter of the answer can color only one tile.
  let used = greens;
  for (let g = 0; g < 5; g++) {
    if ((greens >> g) & 1) continue;
    for (let a = 0; a < 5; a++) {
      if (letters[at + a] !== guess[g] || (used >> a) & 1) continue;
      used |= 1 << a;
      pattern += PLACE[g];
      break;
    }
  }
  return pattern;
}

/** How good a guess is. The goal changes as guesses run out. */
export function moveValue(
  { entropy, buckets }: Pick<Split, 'entropy' | 'buckets'>,
  context: MoveContext,
): number {
  const { isCandidate, candidateCount, guessesLeft } = context;
  if (candidateCount === 1 || guessesLeft === 1) return isCandidate ? 1 : 0;
  if (guessesLeft === 2) {
    return buckets / candidateCount + (isCandidate ? THRESHOLDS.candidateTieBreak : 0);
  }
  return entropy + (isCandidate ? 1 / candidateCount : 0);
}
