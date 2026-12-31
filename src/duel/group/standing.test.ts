import { expect, test } from 'vitest';
import { groupRound, groupView } from '../testViews.ts';
import { firstSolver, gainsIn, ordinal, standings } from './standing.ts';

test('leaving counts for more than solving, and solving for more than being away', () => {
  const view = groupView();
  const [maya, leo] = view.players.filter(({ seat }) => seat !== view.mySeat);
  const states = (isAway: boolean, hasLeft: boolean, isSolved: boolean, guesses: number) => {
    const colors = Array(guesses).fill('00000');
    if (isSolved) colors[guesses - 1] = '22222';
    // After the round, letters are worth points too.
    const points = isSolved ? 100 : 4;
    const round = groupRound({ boards: [{ seat: maya.seat, colors, points }] });
    const players = view.players.map((p) => (p === maya ? { ...p, isAway, hasLeft } : p));
    return standings({ ...view, players }, round)[0];
  };
  expect(states(false, false, false, 3)).toMatchObject({
    state: 'guessing',
    text: '3 of 6 guesses',
  });
  expect(states(true, false, false, 3).state).toBe('away');
  expect(states(true, false, true, 3).state).toBe('solved');
  expect(states(true, false, false, 6).state).toBe('out');
  expect(states(true, true, true, 3).state).toBe('left');
  expect(standings(view, groupRound({ boards: [] })).map(({ player }) => player)).toContain(leo);
});

test('everyone has points for the round, also those who won none', () => {
  const round = groupRound({
    myPoints: 3,
    boards: [
      { seat: 2, colors: [], points: null },
      { seat: 3, colors: [], points: 2 },
    ],
  });
  expect(gainsIn(round, 1)).toEqual(
    new Map([
      [1, 3],
      [2, 0],
      [3, 2],
    ]),
  );
});

test('places read as people say them', () => {
  expect([1, 2, 3, 4, 10].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '10th']);
});

test('the first solver has the most points', () => {
  const view = groupView();
  const boards = [
    { seat: 2, colors: ['22222'], points: 75 },
    { seat: 3, colors: ['22222'], points: 100 },
  ];
  expect(firstSolver(view, groupRound({ boards }))?.seat).toBe(3);
  expect(firstSolver(view, groupRound())).toBeNull();
  // Points for letters are not for solving.
  const letters = [{ seat: 2, colors: ['22220'], points: 20 }];
  expect(firstSolver(view, groupRound({ boards: letters }))).toBeNull();
});
