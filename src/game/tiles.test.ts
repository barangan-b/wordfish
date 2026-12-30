import { describe, expect, test } from 'vitest';
import { keyStates, tileStates } from './tiles.ts';

describe('tileStates', () => {
  test('colors a repeated letter only as often as the answer has it', () => {
    expect(tileStates('speed', 'abide')).toEqual([
      'absent',
      'absent',
      'present',
      'absent',
      'present',
    ]);
  });

  test('marks every tile correct for the answer', () => {
    expect(new Set(tileStates('light', 'light'))).toEqual(new Set(['correct']));
  });
});

describe('keyStates', () => {
  test('leaves unused letters out', () => {
    expect(keyStates(['stare'], 'light').has('q')).toBe(false);
  });

  test('keeps the best state a letter has earned, in any guess order', () => {
    // T is misplaced in STARE and correct in NIGHT.
    expect(keyStates(['stare', 'night'], 'light').get('t')).toBe('correct');
    expect(keyStates(['night', 'stare'], 'light').get('t')).toBe('correct');
  });

  test('keeps a misplaced letter over a grey copy in the same guess', () => {
    expect(keyStates(['speed'], 'abide').get('e')).toBe('present');
    expect(keyStates(['speed'], 'abide').get('s')).toBe('absent');
  });
});
