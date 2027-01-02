import { expect, test } from 'vitest';
import { groupRound, groupView } from '../testViews.ts';
import type { ChangeMessage } from '../types.ts';
import { applyGuess } from './applyGuess.ts';

// This player sits in seat 1, with others in 2 and 3.
const view = groupView({ version: 5 });
const guess = {
  round: 1,
  seat: 2,
  turn: 1,
  colors: '01200',
  points: null,
  place: null,
  endsAt: 180_000,
};
const message = (changes: Partial<ChangeMessage> = {}): ChangeMessage => ({
  version: 6,
  guess,
  ...changes,
});

test("adds another player's guess", () => {
  const first = applyGuess(view, message());
  expect(first).toMatchObject({ version: 6, players: view.players });
  expect(first?.rounds[0].boards).toEqual([
    { seat: 2, colors: ['01200'], points: null, place: null },
    { seat: 3, colors: [], points: null, place: null },
  ]);
  const solved =
    first &&
    applyGuess(first, {
      version: 7,
      guess: { ...guess, turn: 2, colors: '22222', points: 110, place: 1, endsAt: 40_000 },
    });
  expect(first?.rounds[0].endsAt).toBe(180_000);
  expect(solved?.rounds[0].endsAt).toBe(40_000);
  expect(solved?.rounds[0].boards[0]).toEqual({
    seat: 2,
    colors: ['01200', '22222'],
    points: 110,
    place: 1,
  });
  // The view on screen stays as it was.
  expect(view.rounds[0].boards[0].colors).toEqual([]);
});

test("leaves this player's own guess to the reply, which has the word", () => {
  expect(applyGuess(view, message({ guess: { ...guess, seat: 1 } }))).toBe(view);
});

test('changes nothing for a message that is not new', () => {
  expect(applyGuess(view, message({ version: 5 }))).toBe(view);
});

test.each([
  ['that skips a version', message({ version: 7 })],
  ['without a guess', message({ guess: undefined })],
  ['about another round', message({ guess: { ...guess, round: 2 } })],
  ['about a later turn', message({ guess: { ...guess, turn: 2 } })],
  ['about an unknown player', message({ guess: { ...guess, seat: 9 } })],
])('asks the server about a message %s', (_, unclear) => {
  expect(applyGuess(view, unclear)).toBeNull();
});

test('asks the server about its own guess after a gap', () => {
  expect(applyGuess(view, message({ version: 8, guess: { ...guess, seat: 1 } }))).toBeNull();
});

test('works in the newest round only', () => {
  const later = groupView({
    version: 5,
    rounds: [groupRound({ endedAt: 9_000, word: 'light' }), groupRound({ number: 2 })],
  });
  const next = applyGuess(later, message({ guess: { ...guess, round: 2 } }));
  expect(next?.rounds.map(({ boards }) => boards[0].colors)).toEqual([[], ['01200']]);
});
