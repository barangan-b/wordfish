import { describe, expect, test } from 'vitest';
import { clueChecker, whatWasLearned } from './clues.ts';
import { encodeWord, feedback } from './feedback.ts';

const clue = (guess: string, answer: string) => ({
  guess,
  pattern: feedback(encodeWord(guess), encodeWord(answer)),
});
const lessonOf = (answer: string, ...guesses: string[]) => {
  const clues = guesses.map((guess) => clue(guess, answer));
  return whatWasLearned(clues.slice(0, -1), clues[clues.length - 1]);
};
const learned = (answer: string, ...guesses: string[]) => lessonOf(answer, ...guesses).kind;

test('clueChecker accepts only words that would have given the same colors', () => {
  const fits = clueChecker([clue('candy', 'siren'), clue('sower', 'siren')]);
  expect(fits(encodeWord('siren'))).toBe(true);
  expect(fits(encodeWord('light'))).toBe(false);
});

describe('whatWasLearned', () => {
  test('a new green or yellow letter is a find', () => {
    expect(learned('siren', 'candy', 'sower', 'plumb', 'fight')).toBe('found');
    expect(learned('siren', 'candy')).toBe('found');
  });
  test('a known letter turning green is a find', () => {
    expect(learned('light', 'stare', 'night')).toBe('found');
  });
  test('new letters that all miss only rule things out', () => {
    expect(learned('siren', 'candy', 'sower', 'plumb')).toBe('ruledOut');
  });
  test('a known letter missing in a new spot only rules that spot out', () => {
    // T was yellow second in STARE, and is yellow again first in TUBBY.
    expect(learned('light', 'stare', 'dumpy', 'tubby')).toBe('ruledOut');
  });
  test('repeating a guess teaches nothing', () => {
    expect(learned('siren', 'candy', 'sower', 'plumb', 'plumb')).toBe('nothing');
  });
  test('rearranging letters known to be absent teaches nothing', () => {
    expect(learned('light', 'space', 'capes')).toBe('nothing');
  });
  test('counts each new letter that turned out to be absent once', () => {
    expect(lessonOf('siren', 'candy', 'sower', 'plumb').lettersRuledOut).toBe(5);
    expect(lessonOf('siren', 'candy', 'sower', 'fight').lettersRuledOut).toBe(4);
    expect(lessonOf('siren', 'puppy').lettersRuledOut).toBe(3);
  });
  test('does not count letters already known, or extra copies of a letter in the word', () => {
    expect(lessonOf('siren', 'plumb', 'plumb').lettersRuledOut).toBe(0);
    expect(lessonOf('light', 'tight').lettersRuledOut).toBe(0);
  });
});
