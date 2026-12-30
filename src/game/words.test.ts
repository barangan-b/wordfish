import { expect, test } from 'vitest';
import { isAllowed, isAnswer, pickAnswer } from './words.ts';

test('accepts dictionary words as guesses but not as secrets', () => {
  expect(isAllowed('salet')).toBe(true);
  expect(isAnswer('salet')).toBe(false);
  expect(isAnswer('light')).toBe(true);
  expect(isAllowed('zzzzz')).toBe(false);
});

test('picks secrets from the whole answer list', () => {
  expect(pickAnswer(() => 0)).toBe('aback');
  expect(isAnswer(pickAnswer(() => 0.9999999))).toBe(true);
});
