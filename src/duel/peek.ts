/** Whose board a phone shows: yours, or the other player's while you peek. */
export interface PeekState {
  isShown: boolean;
  /** A tap keeps the other board without holding. */
  isLatched: boolean;
  /** When the button went down, while it is down. */
  pressedAt: number | null;
}

export type PeekEvent =
  | { type: 'press'; at: number }
  | { type: 'release'; at: number }
  /** A click without a press, as screen readers send. */
  | { type: 'click' }
  /** The hold can't go on: a call, a new round, or the finger slid off. */
  | { type: 'interrupt' }
  /** The player typed or sent a word, which belongs on their own board. */
  | { type: 'type' };

/** A press shorter than this is a tap. */
const TAP = 250;

export const NOT_PEEKING: PeekState = { isShown: false, isLatched: false, pressedAt: null };

export function peekReducer(state: PeekState, event: PeekEvent): PeekState {
  switch (event.type) {
    case 'press':
      return { ...state, isShown: true, pressedAt: event.at };
    case 'release': {
      if (state.pressedAt === null) return state;
      const isTap = event.at - state.pressedAt < TAP;
      const isLatched = isTap && !state.isLatched;
      return { isShown: isLatched, isLatched, pressedAt: null };
    }
    case 'click':
      return state.isShown ? NOT_PEEKING : { isShown: true, isLatched: true, pressedAt: null };
    case 'interrupt':
    case 'type':
      return NOT_PEEKING;
  }
}
