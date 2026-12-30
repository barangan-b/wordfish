import { describe, expect, test } from 'vitest';
import { keyStates, playedRows, rowFromColors } from './tiles.ts';

describe('playedRows', () => {
  test('colors a repeated letter only as often as the answer has it', () => {
    expect(playedRows(['speed'], 'abide')).toEqual([
      { word: 'speed', states: ['absent', 'absent', 'present', 'absent', 'present'] },
    ]);
  });

  test('marks every tile correct for the answer', () => {
    const [row] = playedRows(['light'], 'light');
    expect(new Set(row.states)).toEqual(new Set(['correct']));
  });
});

test('rowFromColors reads the digits a duel server sends', () => {
  expect(rowFromColors('moist', '00102')).toEqual({
    word: 'moist',
    states: ['absent', 'absent', 'present', 'absent', 'correct'],
  });
});

describe('keyStates', () => {
  test('leaves unused letters out', () => {
    expect(keyStates(playedRows(['stare'], 'light')).has('q')).toBe(false);
  });

  test('keeps the best state a letter has earned, in any guess order', () => {
    // T is misplaced in STARE and correct in NIGHT.
    expect(keyStates(playedRows(['stare', 'night'], 'light')).get('t')).toBe('correct');
    expect(keyStates(playedRows(['night', 'stare'], 'light')).get('t')).toBe('correct');
  });

  test('keeps a misplaced letter over a grey copy in the same guess', () => {
    const states = keyStates(playedRows(['speed'], 'abide'));
    expect(states.get('e')).toBe('present');
    expect(states.get('s')).toBe('absent');
  });
});
