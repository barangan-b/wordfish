import { WORD_LENGTH } from '../game/gameReducer.ts';
import { problemText } from './problems.ts';
import type { DuelReply, DuelView } from './types.ts';

export interface DuelState {
  /** The match as the server last sent it. */
  view: DuelView;
  /** Letters typed so far for the next guess. */
  draft: string;
  /** A guess is on its way, so the typed word must stay as it is. */
  isSending: boolean;
  /** Why the typed word was refused, until the player types again. */
  refusal: string;
  /** Counts refused words, so each refusal can replay the shake. */
  rejections: number;
  isConnected: boolean;
}

export type DuelAction =
  | { type: 'view'; view: DuelView }
  | { type: 'letter'; letter: string }
  | { type: 'delete' }
  | { type: 'refuse'; reason: string }
  /** The reason has been up long enough. */
  | { type: 'forgive' }
  | { type: 'send' }
  /** What the server said about the guess that was sent. */
  | { type: 'answer'; reply: DuelReply }
  | { type: 'connection'; isUp: boolean };

export const startDuel = (view: DuelView): DuelState => ({
  view,
  draft: '',
  isSending: false,
  refusal: '',
  rejections: 0,
  isConnected: true,
});

export function duelReducer(state: DuelState, action: DuelAction): DuelState {
  switch (action.type) {
    case 'view':
      return withView(state, action.view);
    case 'letter':
      if (state.isSending || state.draft.length === WORD_LENGTH) return state;
      return { ...state, draft: state.draft + action.letter, refusal: '' };
    case 'delete':
      if (state.isSending) return state;
      return { ...state, draft: state.draft.slice(0, -1), refusal: '' };
    case 'refuse':
      return { ...state, refusal: action.reason, rejections: state.rejections + 1 };
    case 'forgive':
      return { ...state, refusal: '' };
    case 'send':
      return state.isSending ? state : { ...state, isSending: true, refusal: '' };
    case 'answer': {
      const { match, problem } = action.reply;
      const next = { ...(match ? withView(state, match) : state), isSending: false };
      if (!problem) return { ...next, draft: '' };
      const reason = problemText(problem);
      return reason ? duelReducer(next, { type: 'refuse', reason }) : next;
    }
    case 'connection':
      return state.isConnected === action.isUp ? state : { ...state, isConnected: action.isUp };
  }
}

function withView(state: DuelState, view: DuelView): DuelState {
  if (view.version < state.view.version) return state;
  const before = state.view.rounds.at(-1);
  const after = view.rounds.at(-1);
  const isRoundOver = before?.number !== after?.number || before?.endedAt !== after?.endedAt;
  if (isRoundOver) return { ...state, view, draft: '', refusal: '' };
  // A live update can show the guess before the server's answer to it arrives.
  const isTaken = state.isSending && (after?.mine.length ?? 0) > (before?.mine.length ?? 0);
  return { ...state, view, draft: isTaken ? '' : state.draft };
}
