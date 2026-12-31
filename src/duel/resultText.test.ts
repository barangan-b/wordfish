import { expect, test } from 'vitest';
import { resultText, roundWinnerText } from './resultText.ts';
import { roundView } from './testViews.ts';
import type { EndReason } from './types.ts';

test.each<['me' | 'them' | null, EndReason, string, string]>([
  ['me', 'points', 'You win', 'First to 5 points'],
  ['them', 'points', 'Maya wins', 'First to 5 points'],
  ['me', 'rounds', 'You win', 'Most points after the last round'],
  ['them', 'rounds', 'Maya wins', 'Most points after the last round'],
  [null, 'rounds', 'Draw', 'Same points after the last round'],
  ['me', 'left', 'You win', 'Maya left'],
  ['them', 'left', 'Maya wins', 'You left'],
  ['me', 'disconnected', 'You win', 'Maya lost connection'],
  ['them', 'disconnected', 'Maya wins', 'You lost connection'],
  [null, 'abandoned', 'No winner', 'Both players lost connection'],
])('winner %s by %s', (winner, reason, title, detail) => {
  expect(resultText({ winner, reason }, 'Maya')).toEqual({ title, detail });
});

test('a round names the winner, and why they got the point', () => {
  const solve = [{ word: 'light', colors: '22222' }];
  const misses = Array(6).fill({ word: 'crane', colors: '00000' });
  const text = (changes: Parameters<typeof roundView>[0]) =>
    roundWinnerText(roundView(changes), 'Maya');
  expect(text({ winner: 'me', mine: solve })).toBe('You got it first');
  expect(text({ winner: 'them', theirs: solve })).toBe('Maya got it first');
  expect(text({ winner: 'me', theirs: misses })).toBe(
    'Maya is out of guesses, so you get the point',
  );
  expect(text({ winner: 'them', mine: misses })).toBe(
    'You are out of guesses, so Maya gets the point',
  );
  expect(text({ winner: null })).toBe('Nobody got it');
});
