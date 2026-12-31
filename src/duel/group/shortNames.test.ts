import { expect, test } from 'vitest';
import { shortNames } from './shortNames.ts';

test('a name becomes its first two letters', () => {
  expect(shortNames(['Maya', 'leo'])).toEqual(['MA', 'LE']);
});

test('two words become the first letter of each', () => {
  expect(shortNames(['Bold Orca', 'Quick Heron', 'Alex 2'])).toEqual(['BO', 'QH', 'A2']);
});

test('a second player with the same letters gets the first and the last one', () => {
  expect(shortNames(['Maya', 'Mateo', 'Max'])).toEqual(['MA', 'MO', 'MX']);
});

test('a number helps when that is taken too', () => {
  expect(shortNames(['Maya', 'Marta', 'Maria'])).toEqual(['MA', 'M2', 'M3']);
  expect(shortNames(['Maya', 'Marta', 'M2', 'Mila'])).toEqual(['MA', 'M2', 'M3', 'MI']);
});

test('ten players with one name can still be told apart', () => {
  const names = ['Alex', ...Array.from({ length: 9 }, (_, i) => `Alex ${i + 2}`)];
  expect(new Set(shortNames(names)).size).toBe(10);
});

test('letters outside the English alphabet stay whole', () => {
  expect(shortNames(['Élodie', 'Šárka'])).toEqual(['ÉL', 'ŠÁ']);
});
