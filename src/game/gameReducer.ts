export const MAX_GUESSES = 6;
export const WORD_LENGTH = 5;

export type GameStatus = 'playing' | 'won' | 'lost';

export interface GameState {
  id: string;
  answer: string;
  guesses: string[];
  /** Letters typed so far for the next guess. */
  draft: string;
  status: GameStatus;
  /** Hard mode: every clue found must be used. Fixed once the first guess is played. */
  isHard: boolean;
  /** Counts refused words, so each refusal can replay the shake. */
  rejections: number;
  startedAt: number;
  finishedAt: number | null;
}

export type GameAction =
  | { type: 'letter'; letter: string }
  | { type: 'delete' }
  | { type: 'submit'; isAllowed: boolean; now: number }
  | { type: 'mode'; isHard: boolean }
  | { type: 'giveUp'; now: number }
  | { type: 'load'; game: GameState };

export function createGame(answer: string, id: string, now: number, isHard = false): GameState {
  return {
    id,
    answer,
    guesses: [],
    draft: '',
    status: 'playing',
    isHard,
    rejections: 0,
    startedAt: now,
    finishedAt: null,
  };
}

export function gameReducer(state: GameState, action: GameAction): GameState {
  if (action.type === 'load') return action.game;
  if (state.status !== 'playing') return state;

  switch (action.type) {
    case 'letter':
      if (state.draft.length === WORD_LENGTH) return state;
      return { ...state, draft: state.draft + action.letter };
    case 'delete':
      return { ...state, draft: state.draft.slice(0, -1) };
    case 'mode':
      return state.guesses.length > 0 ? state : { ...state, isHard: action.isHard };
    case 'giveUp':
      if (state.guesses.length === 0) return state;
      return { ...state, draft: '', status: 'lost', rejections: 0, finishedAt: action.now };
    case 'submit':
      if (state.draft.length < WORD_LENGTH || !action.isAllowed) {
        return { ...state, rejections: state.rejections + 1 };
      }
      return acceptGuess(state, action.now);
  }
}

/** The player asked for the word with guesses left. */
export const hasGivenUp = ({ status, guesses }: GameState): boolean =>
  status === 'lost' && guesses.length < MAX_GUESSES;

function acceptGuess(state: GameState, now: number): GameState {
  const guesses = [...state.guesses, state.draft];
  let status: GameStatus = 'playing';
  if (state.draft === state.answer) status = 'won';
  else if (guesses.length === MAX_GUESSES) status = 'lost';
  const finishedAt = status === 'playing' ? null : now;
  return { ...state, guesses, draft: '', status, rejections: 0, finishedAt };
}
