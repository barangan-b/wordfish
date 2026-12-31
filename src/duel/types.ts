/** Why the server turned a request down. */
export type ProblemCode =
  | 'bad-name'
  | 'old-version'
  | 'not-found'
  | 'expired'
  | 'room-full'
  | 'own-room'
  | 'already-playing'
  | 'round-over'
  | 'not-started'
  | 'not-a-word'
  | 'breaks-hard-mode'
  | 'no-guesses-left'
  | 'wrong-turn'
  /** A new guest didn't pass as human. */
  | 'captcha-failed'
  /** The server doesn't know the match, or this player isn't in it. */
  | 'no-match';

export interface DuelReply {
  match: DuelView | null;
  problem?: ProblemCode;
}

/** A match as one player may see it. Times are milliseconds since 1970, by the server's clock. */
export interface DuelView {
  id: string;
  /** Goes up with every change, so an older copy can be told apart. */
  version: number;
  serverNow: number;
  status: 'waiting' | 'playing' | 'finished';
  /** Only while the room is waiting. */
  code: string | null;
  expiresAt: number;
  isHard: boolean;
  /** Against a stranger, under made-up names. */
  isPublic: boolean;
  /** By when both strangers must have typed READY. Null in a private room, or once it started. */
  readyBy: number | null;
  timing: { countdown: number; reveal: number; heartbeat: number; goneAfter: number };
  me: DuelPlayer;
  them: DuelPlayer | null;
  rounds: DuelRound[];
  result: { winner: Side | null; reason: EndReason } | null;
  nextMatchId: string | null;
}

export type Side = 'me' | 'them';

export type EndReason = 'points' | 'rounds' | 'left' | 'disconnected' | 'abandoned' | 'cancelled';

export interface DuelPlayer {
  name: string;
  score: number;
  isAway: boolean;
  isReady: boolean;
  wantsRematch: boolean;
  /** Went home or to another duel, so there can't be a rematch. */
  hasLeft: boolean;
}

export interface DuelRound {
  number: number;
  startsAt: number;
  endsAt: number;
  endedAt: number | null;
  winner: Side | null;
  /** Hidden until the round has ended. */
  word: string | null;
  mine: DuelGuess[];
  theirs: DuelGuess[];
}

export interface DuelGuess {
  /** Hidden in the other player's guesses until the round has ended. */
  word: string | null;
  /** One digit per letter: 0 not in the word, 1 wrong spot, 2 right spot. */
  colors: string;
}

/** Whether this is a player who still waits for a stranger. */
export const isSearch = ({ status, isPublic, them }: DuelView): boolean =>
  status === 'waiting' && isPublic && !them;
