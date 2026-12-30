import { expect, test } from 'vitest';
import { duelGames } from './duelGames.ts';
import { matchView, roundView } from './testViews.ts';

const colors = 'aaaaa';

test('takes both players of each ended round, and leaves out the open one', () => {
  const view = matchView({
    isHard: true,
    rounds: [
      roundView({
        endedAt: 9_000,
        word: 'crane',
        mine: [{ word: 'moist', colors }],
        theirs: [],
      }),
      roundView({ number: 2, mine: [{ word: 'black', colors }], theirs: [{ word: null, colors }] }),
    ],
  });
  expect(duelGames(view)).toEqual([
    { id: 'match/1/me', answer: 'crane', guesses: ['moist'], isHard: true },
    { id: 'match/1/them', answer: 'crane', guesses: [], isHard: true },
  ]);
});
