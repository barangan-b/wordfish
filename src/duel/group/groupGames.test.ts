import { expect, test } from 'vitest';
import { groupRound, groupView } from '../testViews.ts';
import { groupGames } from './groupGames.ts';

const colors = '00000';

test("takes this player's guesses in each ended round, and leaves out the open one", () => {
  const view = groupView({
    isHard: true,
    rounds: [
      groupRound({ endedAt: 9_000, word: 'crane', mine: [{ word: 'moist', colors }] }),
      groupRound({ number: 2, endedAt: 20_000, word: 'black' }),
      groupRound({ number: 3, mine: [{ word: 'black', colors }] }),
    ],
  });
  expect(groupGames(view)).toEqual([
    { id: 'group/1', answer: 'crane', guesses: ['moist'], isHard: true },
    { id: 'group/2', answer: 'black', guesses: [], isHard: true },
  ]);
});
