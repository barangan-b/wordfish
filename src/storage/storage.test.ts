import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, test } from 'vitest';
import version from '../data/version.json' with { type: 'json' };
import { createGame, type GameState } from '../game/gameReducer.ts';
import { db } from './db.ts';
import { loadLatestGame, saveGame } from './games.ts';
import { loadSettings, saveSettings } from './settings.ts';

beforeEach(async () => {
  await db.delete();
  await db.open();
});

const game = (overrides: Partial<GameState> = {}): GameState => ({
  ...createGame('light', 'game-1', 1000),
  guesses: ['stare', 'night'],
  ...overrides,
});

describe('games', () => {
  test('there is nothing to load at first', async () => {
    expect(await loadLatestGame()).toBeNull();
  });

  test('an unfinished game loads back, without half-typed letters', async () => {
    await saveGame(game({ draft: 'lig', rejections: 2 }));
    expect(await loadLatestGame()).toEqual(game());
  });

  test('saving again updates the same game', async () => {
    await saveGame(game());
    await saveGame(game({ guesses: ['stare', 'night', 'light'], status: 'won', finishedAt: 9 }));
    expect(await db.table('games').count()).toBe(1);
    expect(await loadLatestGame()).toMatchObject({ status: 'won', finishedAt: 9 });
  });

  test('the newest game wins, whatever order they were saved in', async () => {
    await saveGame(game({ id: 'new', startedAt: 3000 }));
    await saveGame(game({ id: 'old', startedAt: 2000 }));
    expect((await loadLatestGame())?.id).toBe('new');
  });

  test('hard mode is saved with the game', async () => {
    await saveGame(game({ isHard: true }));
    expect((await loadLatestGame())?.isHard).toBe(true);
  });

  test('a game saved before hard mode existed loads as normal', async () => {
    await saveGame(game());
    await db.table('games').update('game-1', { isHard: undefined });
    expect(await loadLatestGame()).toEqual(game());
  });

  test('a game whose secret word left the list is not resumed', async () => {
    await saveGame(game({ answer: 'liker' }));
    expect(await loadLatestGame()).toBeNull();
  });

  test('the record holds guesses and the word list version, not analysis', async () => {
    await saveGame(game());
    expect(await db.table('games').get('game-1')).toEqual({
      id: 'game-1',
      answer: 'light',
      guesses: ['stare', 'night'],
      status: 'playing',
      isHard: false,
      startedAt: 1000,
      finishedAt: null,
      wordListVersion: version,
    });
  });
});

describe('settings', () => {
  test('start with classic colors and normal mode', async () => {
    expect(await loadSettings()).toEqual({
      highContrast: false,
      vibration: false,
      enterOnRight: false,
      hardMode: false,
      duelName: '',
    });
  });
  test('are remembered', async () => {
    await saveSettings({
      vibration: true,
      enterOnRight: true,
      highContrast: true,
      hardMode: true,
      duelName: 'Alex',
    });
    expect(await loadSettings()).toEqual({
      highContrast: true,
      vibration: true,
      enterOnRight: true,
      hardMode: true,
      duelName: 'Alex',
    });
  });
  test('saved before hard mode existed keep their colors', async () => {
    await db.table('settings').put({ key: 'preferences', highContrast: true });
    expect(await loadSettings()).toEqual({
      highContrast: true,
      vibration: false,
      enterOnRight: false,
      hardMode: false,
      duelName: '',
    });
  });
});
