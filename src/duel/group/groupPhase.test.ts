import { expect, test } from 'vitest';
import { groupRound, groupView } from '../testViews.ts';
import { groupPhase } from './groupPhase.ts';

const first = groupRound({ startsAt: 3_000, endsAt: 183_000 });
const ended = { ...first, endedAt: 20_000, word: 'light' };

test('waits for the host, with or without a working code', () => {
  const room = groupView({ status: 'waiting', rounds: [], expiresAt: 600_000 });
  const waiting = { kind: 'waiting', secondsLeft: null };
  expect(groupPhase(room, 599_999)).toEqual({ ...waiting, isExpired: false });
  expect(groupPhase(room, 600_000)).toEqual({ ...waiting, isExpired: true });
});

test('counts down, plays, and reveals the word for eight seconds', () => {
  const next = groupRound({ number: 2, startsAt: 31_000, endsAt: 211_000 });
  expect(groupPhase(groupView({ rounds: [first] }), 0)).toEqual({ kind: 'countdown', seconds: 3 });
  expect(groupPhase(groupView({ rounds: [first] }), 3_000)).toEqual({
    kind: 'playing',
    secondsLeft: 180,
  });
  const view = groupView({ rounds: [ended, next] });
  expect(groupPhase(view, 27_999)).toEqual({ kind: 'reveal', round: ended, secondsLeft: 1 });
  expect(groupPhase(view, 28_000)).toEqual({ kind: 'countdown', seconds: 3 });
});

test('reveals the last round before the result, unless the match stopped early', () => {
  const over = (reason: 'rounds' | 'left' | 'disconnected' | 'abandoned') =>
    groupView({ status: 'finished', rounds: [ended], result: { reason } });
  expect(groupPhase(over('rounds'), 27_999).kind).toBe('reveal');
  expect(groupPhase(over('rounds'), 28_000)).toEqual({ kind: 'result' });
  for (const reason of ['left', 'disconnected', 'abandoned'] as const) {
    expect(groupPhase(over(reason), 20_000)).toEqual({ kind: 'result' });
  }
});
