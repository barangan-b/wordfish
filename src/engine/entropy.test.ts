import { describe, expect, test } from 'vitest';
import allowed from '../data/allowed_guesses.json' with { type: 'json' };
import answers from '../data/answers.json' with { type: 'json' };
import { moveValue, prepareCandidates, splitCandidates } from './entropy.ts';
import { encodeWord, feedback } from './feedback.ts';

const IGHT = ['eight', 'fight', 'light', 'might', 'night', 'right', 'sight', 'tight'];
const split = (guess: string, candidates: string[]) =>
  splitCandidates(encodeWord(guess), prepareCandidates(candidates.map(encodeWord)));

describe('splitCandidates', () => {
  test('gives zero bits when every answer looks the same', () => {
    expect(split('crane', ['fight', 'light'])).toEqual({
      entropy: 0,
      buckets: 1,
      largestMiss: 2,
    });
  });

  test('gives log2(N) bits when every answer looks different', () => {
    const result = split('ferns', ['fight', 'eight', 'right', 'night']);
    expect(result.buckets).toBe(4);
    expect(result.entropy).toBeCloseTo(2, 10);
  });

  test('scores an uneven split', () => {
    // FIGHT separates itself from the other seven: 1/8 and 7/8.
    const result = split('fight', IGHT);
    expect(result.buckets).toBe(2);
    expect(result.entropy).toBeCloseTo(0.5436, 4);
  });

  test('finds the largest group still possible after a miss', () => {
    // FIGHT leaves the other seven together. The solved group doesn't count.
    expect(split('fight', IGHT).largestMiss).toBe(7);
    expect(split('fight', ['fight']).largestMiss).toBe(0);
    expect(split('crane', ['fight']).largestMiss).toBe(1);
  });

  test('leaves no counts behind between calls', () => {
    const first = split('ferns', IGHT);
    split('fight', IGHT);
    expect(split('ferns', IGHT)).toEqual(first);
  });
});

describe('the fast scan', () => {
  // Every 40th guess against every 9th answer: 50,000+ pairs, with and without repeated letters.
  const guesses = allowed.filter((_, i) => i % 40 === 0);
  const targets = answers.filter((_, i) => i % 9 === 0);

  test('groups answers exactly as feedback() does', () => {
    for (const guess of guesses) {
      const sizes = new Map<number, number>();
      for (const target of targets) {
        const pattern = feedback(encodeWord(guess), encodeWord(target));
        sizes.set(pattern, (sizes.get(pattern) ?? 0) + 1);
      }
      let entropy = 0;
      for (const size of sizes.values()) {
        entropy -= (size / targets.length) * Math.log2(size / targets.length);
      }
      const result = split(guess, targets);
      expect(result.buckets, guess).toBe(sizes.size);
      expect(result.entropy, guess).toBeCloseTo(entropy, 9);
    }
  });
});

describe('moveValue', () => {
  const position = { isCandidate: false, candidateCount: 8, guessesLeft: 4 };

  test('is the information gained when three or more guesses are left', () => {
    expect(moveValue({ entropy: 2.4, buckets: 6 }, { ...position, guessesLeft: 3 })).toBe(2.4);
  });

  test('adds the chance of winning now for a possible answer', () => {
    expect(moveValue({ entropy: 2, buckets: 5 }, { ...position, isCandidate: true })).toBe(2.125);
  });

  test('is the chance of solving when two guesses are left', () => {
    expect(moveValue({ entropy: 2.4, buckets: 6 }, { ...position, guessesLeft: 2 })).toBe(0.75);
  });

  test('breaks two-guess ties in favor of a possible answer', () => {
    const value = moveValue(
      { entropy: 2.4, buckets: 6 },
      { ...position, guessesLeft: 2, isCandidate: true },
    );
    expect(value).toBeCloseTo(0.76, 10);
  });

  test.each([
    ['on the last guess', 8, 1],
    ['when one answer remains', 1, 5],
    ['when one answer remains with two guesses left', 1, 2],
  ])('is all or nothing %s', (_label, candidateCount, guessesLeft) => {
    const context = { candidateCount, guessesLeft };
    const best = { entropy: 3, buckets: 1 };
    expect(moveValue(best, { ...context, isCandidate: true })).toBe(1);
    expect(moveValue(best, { ...context, isCandidate: false })).toBe(0);
  });
});
