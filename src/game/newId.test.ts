import { afterEach, expect, test, vi } from 'vitest';
import { newId } from './newId.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

afterEach(() => vi.unstubAllGlobals());

test('makes a new valid ID each time', () => {
  expect(newId()).toMatch(UUID);
  expect(newId()).not.toBe(newId());
});

test('works without crypto.randomUUID, which plain http pages lack', () => {
  const { getRandomValues } = crypto;
  vi.stubGlobal('crypto', { getRandomValues: getRandomValues.bind(crypto) });
  expect(newId()).toMatch(UUID);
  expect(newId()).not.toBe(newId());
});
