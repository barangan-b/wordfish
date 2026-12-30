import { expect, test } from 'vitest';
import { NOT_PEEKING, type PeekEvent, peekReducer } from './peek.ts';

const run = (...events: PeekEvent[]) => events.reduce(peekReducer, NOT_PEEKING);
const press = (at: number): PeekEvent => ({ type: 'press', at });
const release = (at: number): PeekEvent => ({ type: 'release', at });
const hold = [press(0), release(250)];
const tap = [press(0), release(249)];

test('shows the board while held, and hides it on release', () => {
  expect(run(press(0)).isShown).toBe(true);
  expect(run(...hold).isShown).toBe(false);
});

test('a tap keeps it shown until the next tap', () => {
  expect(run(...tap).isShown).toBe(true);
  expect(run(...tap, ...tap).isShown).toBe(false);
  expect(run(...tap, ...tap, ...tap).isShown).toBe(true);
});

test('holding after a tap ends on your own board', () => {
  expect(run(...tap, press(1_000)).isShown).toBe(true);
  expect(run(...tap, press(1_000), release(2_000)).isShown).toBe(false);
});

test('a click without a press, as screen readers send, switches the board', () => {
  expect(run({ type: 'click' }).isShown).toBe(true);
  expect(run({ type: 'click' }, { type: 'click' }).isShown).toBe(false);
});

test.each(['interrupt', 'type'] as const)('%s always brings your board back', (type) => {
  for (const before of [[press(0)], tap, hold]) {
    expect(run(...before, { type })).toEqual(NOT_PEEKING);
  }
  // The finger that was still down lifts later, which means nothing by then.
  expect(run(press(0), { type }, release(100)).isShown).toBe(false);
});
