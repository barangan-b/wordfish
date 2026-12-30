import { expect, test } from 'vitest';
import { gameAccuracy } from '../engine/accuracy.ts';
import type { MoveReview } from '../engine/review.ts';
import { matchAccuracy } from './matchAccuracy.ts';

const move = (credit: number) => ({ credit }) as MoveReview;

test('has no accuracy without guesses', () => {
  expect(matchAccuracy([])).toBeNull();
  expect(matchAccuracy([[], []])).toBeNull();
});

test('equals the accuracy of a single game', () => {
  const credits = [1, 0.8, 0.35];
  expect(matchAccuracy([credits.map(move)])).toBe(gameAccuracy(credits));
});

test('counts each guess the same, in short and long rounds', () => {
  expect(matchAccuracy([[move(1)], [move(0), move(0), move(0)]])).toBe(25);
});

test('waits for every guess, and says when one could not be analyzed', () => {
  expect(matchAccuracy([[move(1)], ['pending']])).toBe('pending');
  expect(matchAccuracy([[move(1), 'failed'], ['pending']])).toBe('pending');
  expect(matchAccuracy([[move(1), 'failed']])).toBe('failed');
});
