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
  /** The group has begun, or its room is gone, so nobody can join or change it. */
  | 'started'
  | 'not-ready'
  | 'not-enough-players'
  | 'not-host'
  /** A new guest didn't pass as human. */
  | 'captcha-failed'
  /** The server doesn't know the match, or this player isn't in it. */
  | 'no-match';

export interface DuelReply {
  match: DuelView | null;
  /** Instead of `match`, so an app from before groups never takes one for a duel. */
  group?: GroupView | null;
  problem?: ProblemCode;
}

/** What every live match has in common. Times are milliseconds since 1970, by the server's clock. */
export interface LiveView {
  id: string;
  /** Goes up with every change, so an older copy can be told apart. */
  version: number;
  serverNow: number;
  status: 'waiting' | 'playing' | 'finished';
  isHard: boolean;
  timing: { countdown: number; reveal: number; heartbeat: number; goneAfter: number };
  rounds: LiveRound[];
}

export interface LiveRound {
  number: number;
  startsAt: number;
  endsAt: number;
  endedAt: number | null;
  /** Hidden until the round has ended. */
  word: string | null;
  mine: DuelGuess[];
}

/** A duel as one player may see it. */
export interface DuelView extends LiveView {
  /** Only while the room is waiting. */
  code: string | null;
  expiresAt: number;
  /** Against a stranger, under made-up names. */
  isPublic: boolean;
  /** By when both strangers must have typed READY. Null in a private room, or once it started. */
  readyBy: number | null;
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

export interface DuelRound extends LiveRound {
  winner: Side | null;
  theirs: DuelGuess[];
}

export interface DuelGuess {
  /** Hidden in the other player's guesses until the round has ended. */
  word: string | null;
  /** One digit per letter: 0 not in the word, 1 wrong spot, 2 right spot. */
  colors: string;
}

/** A group of up to ten as one player may see it. */
export interface GroupView extends LiveView {
  /** Only while the room is waiting. */
  code: string | null;
  expiresAt: number;
  /** The latest moment the match can end. Zero unless it is being played. */
  lastsUntil: number;
  maxPlayers: number;
  roundCount: number;
  mySeat: number;
  hostSeat: number;
  /** In the order they joined. */
  players: GroupPlayer[];
  rounds: GroupRound[];
  result: { reason: EndReason } | null;
}

export interface GroupPlayer {
  seat: number;
  name: string;
  score: number;
  /** Shared by equal players. Zero before the first round has ended. */
  place: number;
  /** Typed READY in the room. The host can only start once they have too. */
  isReady: boolean;
  isAway: boolean;
  /** Left before the end, so they can't win. */
  hasLeft: boolean;
}

export interface GroupRound extends LiveRound {
  /** What the round was worth. Before it ends, only solving the word gives points. */
  myPoints: number | null;
  /** 1 for the first to solve the word. Null without solving it. */
  myPlace: number | null;
  /** Everyone else's guesses, by seat. Colors only, even after the round. */
  boards: GroupBoard[];
}

export interface GroupBoard {
  seat: number;
  colors: string[];
  /** What the round was worth. Before it ends, only solving the word gives points. */
  points: number | null;
  /** 1 for the first to solve the word. Null without solving it. */
  place: number | null;
}

/** What everyone in a match hears when something changes. */
export interface ChangeMessage {
  version: number;
  /** In a group, someone's guess. Without it, the app has to ask what changed. */
  guess?: {
    round: number;
    seat: number;
    turn: number;
    colors: string;
    /** Both are set if it solved the word. */
    points: number | null;
    place: number | null;
    /** When the round ends, which the first to solve the word brings closer. */
    endsAt: number;
  };
}

/** Either kind of match, whichever the reply has. */
export const matchIn = ({ match, group }: DuelReply): DuelView | GroupView | null =>
  match ?? group ?? null;

export const isGroup = (view: DuelView | GroupView): view is GroupView => 'mySeat' in view;

/** Whether this is a player who still waits for a stranger. */
export const isSearch = ({ status, isPublic, them }: DuelView): boolean =>
  status === 'waiting' && isPublic && !them;
