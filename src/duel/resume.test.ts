import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { mayStillPlay, rememberDuel, wasInDuel } from './resume.ts';
import { groupView } from './testViews.ts';

const MINUTE = 60_000;

beforeEach(() => {
  vi.useFakeTimers({ now: 1_000_000 });
  const items = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => items.set(key, value),
    removeItem: (key: string) => items.delete(key),
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('a group can be returned to until its last round must be over', () => {
  rememberDuel(groupView({ serverNow: 0, lastsUntil: 12 * MINUTE }));
  vi.advanceTimersByTime(12 * MINUTE - 1);
  expect(mayStillPlay()).toBe(true);
  vi.advanceTimersByTime(1);
  expect(mayStillPlay()).toBe(false);
  // Its result can still be seen.
  expect(wasInDuel()).toBe(true);
  vi.advanceTimersByTime(10 * MINUTE);
  expect(wasInDuel()).toBe(false);
});

test('a room can be returned to while its code works', () => {
  rememberDuel(
    groupView({ status: 'waiting', serverNow: 0, expiresAt: 5 * MINUTE, lastsUntil: 0 }),
  );
  vi.advanceTimersByTime(5 * MINUTE - 1);
  expect(mayStillPlay()).toBe(true);
  vi.advanceTimersByTime(1);
  expect(mayStillPlay()).toBe(false);
});
