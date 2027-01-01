import { describe, expect, test } from 'vitest';
import { createGame, type GameState, gameReducer, hasGivenUp } from './gameReducer.ts';

const NOW = 5000;
const start = () => createGame('light', 'game-1', 1000);
const type = (state: GameState, word: string) =>
  [...word].reduce((next, letter) => gameReducer(next, { type: 'letter', letter }), state);
const submit = (state: GameState, isAllowed = true) =>
  gameReducer(state, { type: 'submit', isAllowed, now: NOW });
const play = (state: GameState, ...words: string[]) =>
  words.reduce((next, word) => submit(type(next, word)), state);

test('a new game is empty and in progress', () => {
  expect(start()).toEqual({
    id: 'game-1',
    answer: 'light',
    guesses: [],
    draft: '',
    status: 'playing',
    isHard: false,
    rejections: 0,
    startedAt: 1000,
    finishedAt: null,
  });
});

describe('typing', () => {
  test('stops at five letters', () => {
    expect(type(start(), 'stares').draft).toBe('stare');
  });
  test('delete removes the last letter', () => {
    expect(gameReducer(type(start(), 'sta'), { type: 'delete' }).draft).toBe('st');
  });
});

describe('submitting', () => {
  test('accepts an allowed word and clears the draft', () => {
    expect(play(start(), 'stare')).toMatchObject({
      guesses: ['stare'],
      draft: '',
      status: 'playing',
      finishedAt: null,
    });
  });
  test('refuses an unknown word without using a guess', () => {
    expect(submit(type(start(), 'zzzzz'), false)).toMatchObject({
      guesses: [],
      draft: 'zzzzz',
      rejections: 1,
    });
  });
  test('an accepted word clears earlier refusals', () => {
    const refused = submit(type(start(), 'zzzzz'), false);
    const cleared = [...'zzzzz'].reduce((next) => gameReducer(next, { type: 'delete' }), refused);
    expect(play(cleared, 'stare').rejections).toBe(0);
  });
  test('refuses a short word without using a guess', () => {
    expect(submit(type(start(), 'sta'))).toMatchObject({
      guesses: [],
      draft: 'sta',
      rejections: 1,
    });
  });
});

describe('ending', () => {
  const six = ['stare', 'night', 'fight', 'might', 'right', 'sight'];

  test('the right word wins', () => {
    expect(play(start(), 'stare', 'light')).toMatchObject({ status: 'won', finishedAt: NOW });
  });
  test('the sixth wrong word loses, not the fifth', () => {
    expect(play(start(), ...six.slice(0, 5)).status).toBe('playing');
    expect(play(start(), ...six)).toMatchObject({ status: 'lost', finishedAt: NOW });
  });
  test('the right word on the last guess wins', () => {
    expect(play(start(), ...six.slice(0, 5), 'light').status).toBe('won');
  });
  test('nothing changes afterwards', () => {
    const won = play(start(), 'light');
    expect(type(won, 'a')).toBe(won);
    expect(gameReducer(won, { type: 'delete' })).toBe(won);
    expect(submit(won)).toBe(won);
  });
});

test('loading replaces the whole game', () => {
  const other = play(createGame('might', 'game-2', 2000), 'stare');
  expect(gameReducer(play(start(), 'light'), { type: 'load', game: other })).toEqual(other);
});

describe('changing mode', () => {
  test('works before the first guess and keeps typed letters', () => {
    const state = gameReducer(type(start(), 'sta'), { type: 'mode', isHard: true });
    expect(state).toMatchObject({ isHard: true, draft: 'sta' });
  });
  test('is ignored once a guess was played', () => {
    const state = play(start(), 'stare');
    expect(gameReducer(state, { type: 'mode', isHard: true })).toBe(state);
  });
});

describe('giving up', () => {
  const giveUp = (state: GameState) => gameReducer(state, { type: 'giveUp', now: NOW });
  test('ends the game as a loss and drops the typed letters', () => {
    const over = giveUp(type(play(start(), 'stare'), 'li'));
    expect(over).toMatchObject({
      guesses: ['stare'],
      draft: '',
      status: 'lost',
      finishedAt: NOW,
    });
    expect(hasGivenUp(over)).toBe(true);
    expect(play(over, 'light')).toBe(over);
  });
  test('needs a guess first, and changes nothing in a finished game', () => {
    expect(giveUp(start())).toEqual(start());
    const won = play(start(), 'light');
    expect(giveUp(won)).toBe(won);
    expect(hasGivenUp(won)).toBe(false);
  });
  test('running out of guesses is not giving up', () => {
    const lost = play(start(), 'stare', 'stare', 'stare', 'stare', 'stare', 'stare');
    expect(lost.status).toBe('lost');
    expect(hasGivenUp(lost)).toBe(false);
  });
});
