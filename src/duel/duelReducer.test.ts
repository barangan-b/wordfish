import { describe, expect, test } from 'vitest';
import { type DuelAction, type DuelState, duelReducer, startDuel } from './duelReducer.ts';
import { groupRound, groupView, matchView, roundView } from './testViews.ts';
import type { DuelReply, GroupView } from './types.ts';

const run = (state: DuelState, ...actions: DuelAction[]) => actions.reduce(duelReducer, state);
const type = (word: string): DuelAction[] =>
  Array.from(word, (letter) => ({ type: 'letter', letter }));
const begin = () => startDuel(matchView({ version: 5 }));
/** Sends the typed word as the first guess of round 1. */
const send: DuelAction = { type: 'send', round: 1, turn: 1 };
const answer = (reply: DuelReply): DuelAction => ({ type: 'answer', round: 1, turn: 1, reply });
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

  test('goes to the next word while a guess is on its way', () => {
    const typing = run(begin(), ...type('crane'), send, ...type('mox'), { type: 'delete' });
    expect(typing.draft).toBe('crane');
    const match = matchView({ version: 6, rounds: [roundView({ mine: [crane] })] });
    expect(run(typing, answer({ match })).draft).toBe('mo');
    expect(run(typing, { type: 'view', view: match }, answer({ match })).draft).toBe('mo');
    // A refused word stays, so it can be corrected.
    const refused = run(typing, answer({ match: null, problem: 'not-a-word' }));
    expect(refused.draft).toBe('crane');
    expect(run(refused, { type: 'delete' }).draft).toBe('cran');
  });
});

describe('an answer to a guess', () => {
  const sending = () => run(begin(), ...type('crane'), send);

  test('clears the word once the server took it', () => {
    const match = matchView({ version: 6, rounds: [roundView({ mine: [crane] })] });
    const state = run(sending(), answer({ match }));
    expect(state).toMatchObject({ draft: '', sent: null, view: { version: 6 } });
  });

  test('keeps the word and says why it was refused', () => {
    const match = matchView({ version: 5 });
    const reply = { match, problem: 'not-a-word' as const };
    expect(run(sending(), answer(reply))).toMatchObject({
      draft: 'crane',
      sent: null,
      refusal: 'Not in the word list',
      rejections: 1,
    });
  });

  test('clears the word if a live update shows the guess first', () => {
    const match = matchView({ version: 6, rounds: [roundView({ mine: [crane] })] });
    const updated = run(sending(), { type: 'view', view: match });
    expect(updated.draft).toBe('');
    expect(run(updated, answer({ match })).draft).toBe('');
  });

  test('ends the shaking of an earlier refusal, so the next row stays still', () => {
    const refused = run(begin(), { type: 'refuse', reason: 'Not in the list' });
    const match = matchView({ version: 6, rounds: [roundView({ mine: [crane] })] });
    expect(run(refused, ...type('crane'), send, answer({ match })).rejections).toBe(0);
    const rounds = [roundView({ endedAt: 9_000 }), roundView({ number: 2 })];
    const next = matchView({ version: 7, rounds });
    expect(run(refused, { type: 'view', view: next }).rejections).toBe(0);
  });

  test('means nothing any more once a new round has begun', () => {
    const rounds = [roundView({ endedAt: 9_000 }), roundView({ number: 2 })];
    const next = matchView({ version: 7, rounds });
    const typing = run(sending(), { type: 'view', view: next }, ...type('mo'));
    expect(typing.draft).toBe('mo');
    const late = run(typing, answer({ match: next, problem: 'round-over' }));
    expect(late).toMatchObject({ draft: 'mo', refusal: '', rejections: 0 });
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

describe('in a group', () => {
  const solved = { word: 'light', colors: '22222' };
  const numbers = (view: { rounds: { number: number }[] }) =>
    view.rounds.map(({ number }) => number);

  test('keeps earlier rounds that a reply leaves out', () => {
    const ended = [1, 2, 3].map((number) => groupRound({ number, endedAt: 9_000, word: 'light' }));
    const before = startDuel(groupView({ version: 5, rounds: ended }));
    const rounds = [{ ...ended[2], word: 'crane' }, groupRound({ number: 4 })];
    const { view } = duelReducer(before, {
      type: 'view',
      view: groupView({ version: 6, rounds }),
    });
    expect(numbers(view)).toEqual([1, 2, 3, 4]);
    expect(view.rounds[2].word).toBe('crane');
  });

  test('drops letters typed after the guess that solved the word', () => {
    const group = startDuel(groupView({ version: 5 }));
    const sending = [...type('light'), send, ...type('mo')].reduce(
      (state, action) => duelReducer(state, action as DuelAction<GroupView>),
      group,
    );
    expect(sending.next).toBe('mo');
    const match = groupView({ version: 6, rounds: [groupRound({ mine: [solved], myPoints: 3 })] });
    const taken = duelReducer(sending, { type: 'answer', round: 1, turn: 1, reply: { match } });
    expect(taken).toMatchObject({ draft: '', next: '', sent: null });
  });
});
