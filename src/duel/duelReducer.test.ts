import { describe, expect, test } from 'vitest';
import { type DuelAction, type DuelState, duelReducer, startDuel } from './duelReducer.ts';
import { matchView, roundView } from './testViews.ts';

const run = (state: DuelState, ...actions: DuelAction[]) => actions.reduce(duelReducer, state);
const type = (word: string): DuelAction[] =>
  Array.from(word, (letter) => ({ type: 'letter', letter }));
const begin = () => startDuel(matchView({ version: 5 }));
const crane = { word: 'crane', colors: '00000' };

describe('typing', () => {
  test('fills five letters and deletes them again', () => {
    const typed = run(begin(), ...type('cranes'));
    expect(typed.draft).toBe('crane');
    expect(run(typed, { type: 'delete' }).draft).toBe('cran');
  });

  test('takes a refusal away, but keeps the word that was refused', () => {
    const refused = run(begin(), ...type('zzzzz'), { type: 'refuse', reason: 'Not in the list' });
    expect(refused).toMatchObject({ draft: 'zzzzz', refusal: 'Not in the list', rejections: 1 });
    expect(run(refused, { type: 'delete' }).refusal).toBe('');
  });

  test('is on hold while a guess is on its way', () => {
    const sending = run(begin(), ...type('crane'), { type: 'send' });
    expect(run(sending, { type: 'delete' }, ...type('s')).draft).toBe('crane');
    expect(run(sending, { type: 'send' })).toBe(sending);
  });
});

describe('an answer to a guess', () => {
  const sending = () => run(begin(), ...type('crane'), { type: 'send' });

  test('clears the word once the server took it', () => {
    const match = matchView({ version: 6, rounds: [roundView({ mine: [crane] })] });
    const state = run(sending(), { type: 'answer', reply: { match } });
    expect(state).toMatchObject({ draft: '', isSending: false, view: { version: 6 } });
  });

  test('keeps the word and says why it was refused', () => {
    const match = matchView({ version: 5 });
    const reply = { match, problem: 'not-a-word' as const };
    expect(run(sending(), { type: 'answer', reply })).toMatchObject({
      draft: 'crane',
      isSending: false,
      refusal: 'Not in the word list',
      rejections: 1,
    });
  });

  test('clears the word if a live update shows the guess first', () => {
    const match = matchView({ version: 6, rounds: [roundView({ mine: [crane] })] });
    const updated = run(sending(), { type: 'view', view: match });
    expect(updated.draft).toBe('');
    expect(run(updated, { type: 'answer', reply: { match } }).draft).toBe('');
  });
});

describe('a new view', () => {
  test('is ignored when it is older than the current one', () => {
    const state = begin();
    expect(run(state, { type: 'view', view: matchView({ version: 4 }) })).toBe(state);
  });

  test('keeps a half-typed word when only the other player did something', () => {
    const typed = run(begin(), ...type('cra'), { type: 'refuse', reason: 'Not enough letters' });
    const view = matchView({ version: 6, rounds: [roundView({ theirs: [crane] })] });
    expect(run(typed, { type: 'view', view })).toMatchObject({
      draft: 'cra',
      refusal: 'Not enough letters',
    });
  });

  test('clears the word and the refusal when the round is over', () => {
    const typed = run(begin(), ...type('cra'), { type: 'refuse', reason: 'Not enough letters' });
    const ended = roundView({ endedAt: 9_000 });
    const nextRound = matchView({ version: 6, rounds: [ended, roundView({ number: 2 })] });
    const lastRound = matchView({ version: 6, status: 'finished', rounds: [ended] });
    for (const view of [nextRound, lastRound]) {
      expect(run(typed, { type: 'view', view })).toMatchObject({ draft: '', refusal: '' });
    }
  });
});

test('remembers whether the server can be reached', () => {
  const lost = run(begin(), { type: 'connection', isUp: false });
  expect(lost.isConnected).toBe(false);
  expect(run(lost, { type: 'connection', isUp: true }).isConnected).toBe(true);
});
