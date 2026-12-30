import { expect, test } from 'vitest';
import { createGame } from './gameReducer.ts';
import { refusalFor } from './refusal.ts';

const game = (isHard: boolean, guesses: string[], draft: string) => ({
  ...createGame('light', 'a', 0, isHard),
  guesses,
  draft,
});

test('says why a word is refused', () => {
  expect(refusalFor(game(false, [], 'lig'))).toBe('Not enough letters');
  expect(refusalFor(game(false, [], 'zzzzz'))).toBe('Not in the word list');
  expect(refusalFor(game(false, [], 'crane'))).toBeNull();
});
test('hard mode names the clue that was missed', () => {
  expect(refusalFor(game(true, ['night'], 'thing'))).toBe('2nd letter must be I');
  expect(refusalFor(game(true, ['stare'], 'cloud'))).toBe('Guess must contain T');
  expect(refusalFor(game(true, ['stare'], 'light'))).toBeNull();
});
test('normal mode allows words that ignore clues', () => {
  expect(refusalFor(game(false, ['stare'], 'cloud'))).toBeNull();
});
test('an unknown word is refused as unknown first', () => {
  expect(refusalFor(game(true, ['night'], 'zzzzz'))).toBe('Not in the word list');
});
