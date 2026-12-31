import { expect, test } from 'vitest';
import { groupView } from '../testViews.ts';
import type { EndReason } from '../types.ts';
import { groupResult } from './groupResult.ts';

/** The result for Alex, with everyone's places in the order they joined. */
const resultFor = (places: number[], reason: EndReason = 'rounds') => {
  const view = groupView({ status: 'finished', result: { reason } });
  const players = view.players.map((player, i) => ({ ...player, place: places[i] }));
  return groupResult({ ...view, players });
};

test('only the first place without a tie is a win', () => {
  expect(resultFor([1, 2, 3])).toEqual({ title: 'You won', detail: '', isWin: true });
  expect(resultFor([3, 1, 2])).toMatchObject({ title: 'You came 3rd', isWin: false });
  expect(resultFor([1, 1, 3])).toMatchObject({ title: 'You tied for 1st', isWin: false });
  expect(resultFor([2, 1, 2])).toMatchObject({ title: 'You tied for 2nd', isWin: false });
});

test('says why the match ended early', () => {
  expect(resultFor([1, 2, 2], 'left')).toMatchObject({
    title: 'You won',
    detail: 'Everyone else left',
    isWin: true,
  });
  expect(resultFor([1, 2, 2], 'disconnected').detail).toBe('Everyone else lost connection');
  expect(resultFor([1, 2, 3], 'abandoned')).toEqual({
    title: 'No winner',
    detail: 'Everyone lost connection',
    isWin: false,
  });
});
