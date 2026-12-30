import { describe, expect, test } from 'vitest';
import { encodeWord, feedback, PATTERN_COUNT, SOLVED_PATTERN } from './feedback.ts';

/** Spells a pattern the way a player sees it: G green, Y yellow, - grey. */
function colors(guess: string, answer: string): string {
  let pattern = feedback(encodeWord(guess), encodeWord(answer));
  let text = '';
  for (let i = 0; i < 5; i++) {
    text += ['-', 'Y', 'G'][pattern % 3];
    pattern = Math.floor(pattern / 3);
  }
  return text;
}

test('encodes letters as 0 to 25', () => {
  expect([...encodeWord('abyzc')]).toEqual([0, 1, 24, 25, 2]);
});

test.each(['cat', 'cranes', 'CRANE', 'cr4ne'])('refuses to encode %s', (word) => {
  expect(() => encodeWord(word)).toThrow('five lowercase letters');
});

describe('feedback', () => {
  test('is the solved pattern when the guess is the answer', () => {
    expect(feedback(encodeWord('crane'), encodeWord('crane'))).toBe(SOLVED_PATTERN);
  });

  test('is zero when no letters match', () => {
    expect(feedback(encodeWord('fight'), encodeWord('caned'))).toBe(0);
  });

  test('gives the first letter the lowest base-3 digit', () => {
    expect(feedback(encodeWord('cbbbb'), encodeWord('caaaa'))).toBe(2);
    expect(feedback(encodeWord('bbbbc'), encodeWord('aaaac'))).toBe(162);
  });

  test.each([
    ['marks misplaced letters yellow', 'trace', 'crate', 'YGGYG'],
    ['marks a repeated guess letter only as often as the answer has it', 'speed', 'abide', '--Y-Y'],
    ['marks both copies when the answer has two', 'geese', 'elder', '-YY--'],
    ['marks every misplaced letter, including both copies of one', 'allow', 'local', 'YYYY-'],
    ['spends the only copy on the green tile', 'sissy', 'basin', '-YG--'],
    ['handles a repeated letter on both sides', 'llama', 'allow', 'YGY--'],
  ])('%s: %s vs %s', (_label, guess, answer, expected) => {
    expect(colors(guess, answer)).toBe(expected);
  });

  test('leaves no state behind between calls', () => {
    const first = colors('speed', 'abide');
    colors('geese', 'elder');
    expect(colors('speed', 'abide')).toBe(first);
  });

  test('stays within the pattern range', () => {
    expect(SOLVED_PATTERN).toBe(PATTERN_COUNT - 1);
  });
});
