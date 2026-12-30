import { expect, test } from 'vitest';
import { gameAccuracy } from './accuracy.ts';

test('a flawless game scores exactly 100', () => {
  expect(gameAccuracy([1, 1, 1])).toBe(100);
});

test('averages move credit and rounds to one decimal', () => {
  expect(gameAccuracy([1, 0.5, 0.5])).toBe(66.7);
});
