import { describe, expect, test } from 'vitest';
import { addSample, phaseOf, serverTime } from './clock.ts';
import { matchView, roundView } from './testViews.ts';

describe('the server clock', () => {
  test.each([0, 7 * 60_000, -7 * 60_000])('is found when the device is off by %i ms', (wrongBy) => {
    // The request left at 1,000 and came back at 1,200 by a correct clock.
    const clock = addSample(null, 1_000 + wrongBy, 1_200 + wrongBy, 1_100);
    expect(serverTime(clock, 5_000 + wrongBy)).toBe(5_000);
  });

  test('trusts the quickest reply', () => {
    // The slow reply suggests an offset of 300, the quick one 0.
    const slow = addSample(null, 0, 1_000, 800);
    const quick = addSample(slow, 2_000, 2_020, 2_010);
    expect(serverTime(quick, 3_000)).toBe(3_000);
    const slowAgain = addSample(quick, 4_000, 5_000, 4_800);
    expect(serverTime(slowAgain, 6_000)).toBe(6_000);
  });

  test('starts over when the device clock is changed during a match', () => {
    const before = addSample(null, 1_000, 1_020, 1_010);
    // The device jumped ahead by a minute, and this reply is slower than the first.
    const after = addSample(before, 62_000, 62_100, 2_050);
    expect(serverTime(after, 63_000)).toBe(3_000);
  });
});

describe('phaseOf', () => {
  const first = roundView({ number: 1, startsAt: 3_000, endsAt: 183_000 });
  const playing = matchView({ rounds: [first] });

  test('waits until the room fills', () => {
    const waiting = matchView({ status: 'waiting', them: null, rounds: [], expiresAt: 600_000 });
    expect(phaseOf(waiting, 599_999)).toEqual({
      kind: 'waiting',
      isExpired: false,
      secondsLeft: null,
    });
    expect(phaseOf(waiting, 600_000)).toEqual({
      kind: 'waiting',
      isExpired: true,
      secondsLeft: null,
    });
    // Once a friend has joined, the code no longer matters.
    const joined = matchView({ status: 'waiting', rounds: [] });
    expect(phaseOf(joined, 600_000)).toEqual({
      kind: 'waiting',
      isExpired: false,
      secondsLeft: null,
    });
  });

  test('shows strangers how long they have to get ready', () => {
    const paired = matchView({ status: 'waiting', rounds: [], isPublic: true, readyBy: 20_000 });
    const secondsLeft = (now: number) => phaseOf(paired, now);
    expect(secondsLeft(0)).toEqual({ kind: 'waiting', isExpired: false, secondsLeft: 20 });
    expect(secondsLeft(19_001)).toMatchObject({ secondsLeft: 1 });
    expect(secondsLeft(25_000)).toMatchObject({ secondsLeft: 0 });
  });

  test('counts down to the start, then plays', () => {
    expect(phaseOf(playing, 0)).toEqual({ kind: 'countdown', seconds: 3 });
    expect(phaseOf(playing, 2_001)).toEqual({ kind: 'countdown', seconds: 1 });
    expect(phaseOf(playing, 2_999)).toEqual({ kind: 'countdown', seconds: 1 });
    expect(phaseOf(playing, 3_000)).toEqual({ kind: 'playing', secondsLeft: 180 });
  });

  test('shows no time left, never less, until the server ends the round', () => {
    expect(phaseOf(playing, 182_999)).toEqual({ kind: 'playing', secondsLeft: 1 });
    expect(phaseOf(playing, 183_000)).toEqual({ kind: 'playing', secondsLeft: 0 });
    expect(phaseOf(playing, 190_000)).toEqual({ kind: 'playing', secondsLeft: 0 });
  });

  test('reveals a finished round for five seconds, then counts down to the next', () => {
    const ended = roundView({ ...first, endedAt: 20_000, winner: 'me', word: 'light' });
    const next = roundView({ number: 2, startsAt: 28_000, endsAt: 208_000 });
    const view = matchView({ rounds: [ended, next] });
    expect(phaseOf(view, 20_000)).toEqual({ kind: 'reveal', round: ended, secondsLeft: 5 });
    expect(phaseOf(view, 24_999)).toEqual({ kind: 'reveal', round: ended, secondsLeft: 1 });
    expect(phaseOf(view, 25_000)).toEqual({ kind: 'countdown', seconds: 3 });
    expect(phaseOf(view, 28_000)).toEqual({ kind: 'playing', secondsLeft: 180 });
  });

  test('reveals the last round before the result, unless the match just stopped', () => {
    const ended = roundView({ ...first, endedAt: 20_000, winner: 'me', word: 'light' });
    const over = (reason: 'points' | 'rounds' | 'left' | 'disconnected') =>
      matchView({ status: 'finished', rounds: [ended], result: { winner: 'me', reason } });
    for (const reason of ['points', 'rounds'] as const) {
      expect(phaseOf(over(reason), 24_999).kind).toBe('reveal');
      expect(phaseOf(over(reason), 25_000)).toEqual({ kind: 'result' });
    }
    expect(phaseOf(over('left'), 20_000)).toEqual({ kind: 'result' });
    expect(phaseOf(over('disconnected'), 20_000)).toEqual({ kind: 'result' });
  });
});
