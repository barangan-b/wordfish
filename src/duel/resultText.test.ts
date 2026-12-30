import { expect, test } from 'vitest';
import { resultText } from './resultText.ts';
import type { EndReason } from './types.ts';

test.each<['me' | 'them' | null, EndReason, string, string]>([
  ['me', 'points', 'You win', 'First to 5 points'],
  ['them', 'points', 'Maya wins', 'First to 5 points'],
  ['me', 'rounds', 'You win', 'Ahead after the last round'],
  ['them', 'rounds', 'Maya wins', 'Ahead after the last round'],
  [null, 'rounds', 'Draw', 'Level after the last round'],
  ['me', 'left', 'You win', 'Maya left'],
  ['them', 'left', 'Maya wins', 'You left'],
  ['me', 'disconnected', 'You win', 'Maya lost connection'],
  ['them', 'disconnected', 'Maya wins', 'You lost connection'],
  [null, 'abandoned', 'No winner', 'Both players lost connection'],
])('winner %s by %s', (winner, reason, title, detail) => {
  expect(resultText({ winner, reason }, 'Maya')).toEqual({ title, detail });
});
