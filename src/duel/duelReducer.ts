import { MAX_GUESSES, WORD_LENGTH } from '../game/gameReducer.ts';
import { problemText } from './problems.ts';
import type { DuelView, LiveRound, LiveView, ProblemCode } from './types.ts';

const SOLVED = '2'.repeat(WORD_LENGTH);

/** Where a guess belongs. */
export interface Turn {
  round: number;
  turn: number;
}

export interface DuelState<V extends LiveView = DuelView> {
  /** The match as the server last sent it. */
  view: V;
  /** Letters typed so far for the next guess. */
  draft: string;
  /** The guess on its way to the server. The draft holds its word until the answer is known. */
  sent: Turn | null;
  /** Letters typed while a guess is on its way. They start the next word. */
  next: string;
  /** Why the typed word was refused, until the player types again. */
  refusal: string;
  /** Counts refused words of this turn, so each refusal can replay the shake. */
  rejections: number;
  isConnected: boolean;
}

export type DuelAction<V extends LiveView = DuelView> =
  | { type: 'view'; view: V }
  | { type: 'letter'; letter: string }
  | { type: 'delete' }
  | { type: 'refuse'; reason: string }
  /** The reason has been up long enough. */
  | { type: 'forgive' }
  | ({ type: 'send' } & Turn)
  /** What the server said about the guess that was sent. */
  | ({ type: 'answer'; reply: { match: V | null; problem?: ProblemCode } } & Turn)
  | { type: 'connection'; isUp: boolean };

export const startDuel = <V extends LiveView = DuelView>(view: V): DuelState<V> => ({
  view,
  draft: '',
  sent: null,
  next: '',
  refusal: '',
  rejections: 0,
  isConnected: true,
});

export function duelReducer<V extends LiveView = DuelView>(
  state: DuelState<V>,
  action: DuelAction<V>,
): DuelState<V> {
  switch (action.type) {
    case 'view':
      return withView(state, action.view);
    case 'letter':
      if (state.sent) return { ...state, next: withLetter(state.next, action.letter) };
      return { ...state, draft: withLetter(state.draft, action.letter), refusal: '' };
    case 'delete':
      if (state.sent) return { ...state, next: state.next.slice(0, -1) };
      return { ...state, draft: state.draft.slice(0, -1), refusal: '' };
    case 'refuse':
      return { ...state, refusal: action.reason, rejections: state.rejections + 1 };
    case 'forgive':
      return { ...state, refusal: '' };
    case 'send':
      return { ...state, sent: { round: action.round, turn: action.turn }, next: '', refusal: '' };
    case 'answer': {
      const { match, problem } = action.reply;
      const seen = match ? withView(state, match) : state;
      // The match may have moved on without this answer, which then means nothing any more.
      const isAwaited = seen.sent?.round === action.round && seen.sent.turn === action.turn;
      if (!isAwaited) return seen;
      if (!problem) return startNext(seen);
      const kept = { ...seen, sent: null, next: '' };
      const reason = problemText(problem);
      return reason ? duelReducer(kept, { type: 'refuse', reason }) : kept;
    }
    case 'connection':
      return state.isConnected === action.isUp ? state : { ...state, isConnected: action.isUp };
  }
}

/** Whether a guess with these colors was the word. */
export const isSolved = (colors: string | undefined): boolean => colors === SOLVED;

/** Whether a player has solved the round's word or run out of guesses. */
export const isDone = (round: LiveRound | undefined): boolean =>
  round !== undefined && (round.mine.length >= MAX_GUESSES || isSolved(round.mine.at(-1)?.colors));

const withLetter = (word: string, letter: string) =>
  word.length === WORD_LENGTH ? word : word + letter;

/** Goes on with the next word once a guess was taken. */
const startNext = <V extends LiveView>(state: DuelState<V>): DuelState<V> => ({
  ...state,
  draft: isDone(state.view.rounds.at(-1)) ? '' : state.next,
  next: '',
  sent: null,
  rejections: 0,
});

function withView<V extends LiveView>(state: DuelState<V>, reply: V): DuelState<V> {
  if (reply.version < state.view.version) return state;
  // Replies during a group match leave out the earlier rounds.
  const first = reply.rounds[0]?.number ?? 0;
  const known = state.view.rounds.filter(({ number }) => number < first);
  const view = known.length === 0 ? reply : { ...reply, rounds: [...known, ...reply.rounds] };
  const before = state.view.rounds.at(-1);
  const after = view.rounds.at(-1);
  const isRoundOver = before?.number !== after?.number || before?.endedAt !== after?.endedAt;
  if (isRoundOver) return { ...startNext({ ...state, view, next: '' }), refusal: '' };
  // A live update can show the guess before the server's answer to it arrives.
  const isTaken = state.sent !== null && (after?.mine.length ?? 0) >= state.sent.turn;
  return isTaken ? startNext({ ...state, view }) : { ...state, view };
}
