import { expect, test } from 'vitest';
import { refusalFor } from './refusal.ts';
import { playedRows, rowFromColors } from './tiles.ts';

const attempt = (isHard: boolean, guesses: string[], draft: string) => ({
  rows: playedRows(guesses, 'light'),
  draft,
  isHard,
});

test('says why a word is refused', () => {
  expect(refusalFor(attempt(false, [], 'lig'))).toBe('Not enough letters');
  expect(refusalFor(attempt(false, [], 'zzzzz'))).toBe('Not in the word list');
  expect(refusalFor(attempt(false, [], 'crane'))).toBeNull();
});
test('hard mode names the clue that was missed', () => {
  expect(refusalFor(attempt(true, ['night'], 'thing'))).toBe('2nd letter must be I');
  expect(refusalFor(attempt(true, ['stare'], 'cloud'))).toBe('You must use the letter T');
  expect(refusalFor(attempt(true, ['stare'], 'light'))).toBeNull();
});
test('hard mode needs only the colors, as in a duel', () => {
  const rows = [rowFromColors('night', '02222')];
  expect(refusalFor({ rows, draft: 'thing', isHard: true })).toBe('2nd letter must be I');
  expect(refusalFor({ rows, draft: 'eight', isHard: true })).toBeNull();
});
test('normal mode allows words that ignore clues', () => {
  expect(refusalFor(attempt(false, ['stare'], 'cloud'))).toBeNull();
});
test('an unknown word is refused as unknown first', () => {
  expect(refusalFor(attempt(true, ['night'], 'zzzzz'))).toBe('Not in the word list');
});
