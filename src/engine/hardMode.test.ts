import { expect, test } from 'vitest';
import { cluesOf } from './clues.ts';
import { hardModeCheck } from './hardMode.ts';

const check = (answer: string, guesses: string[], next: string) =>
  hardModeCheck(cluesOf(guesses, answer))(next);

test('any word is fine before the first clue', () => {
  expect(check('light', [], 'fuzzy')).toBeNull();
});
test('a green letter must stay in its spot', () => {
  expect(check('light', ['night'], 'thing')).toEqual({ letter: 'i', spot: 1 });
  expect(check('light', ['night'], 'fight')).toBeNull();
});
test('a yellow letter must be used, in any spot', () => {
  expect(check('light', ['stare'], 'cloud')).toEqual({ letter: 't' });
  expect(check('light', ['stare'], 'stony')).toBeNull();
});
test('gray letters may be used again', () => {
  expect(check('light', ['stare'], 'taser')).toBeNull();
});
test('two known copies of a letter must both be used', () => {
  expect(check('geese', ['elves'], 'speak')).toEqual({ letter: 'e' });
  expect(check('geese', ['elves'], 'sheep')).toBeNull();
});
test('clues from every past guess count, not only the last', () => {
  expect(check('siren', ['candy', 'sower'], 'shyer')).toEqual({ letter: 'n' });
});
test('the secret word always passes', () => {
  expect(check('geese', ['elves', 'siege', 'these'], 'geese')).toBeNull();
});
