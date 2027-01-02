import type {
  DuelPlayer,
  DuelRound,
  DuelView,
  GroupPlayer,
  GroupRound,
  GroupView,
} from './types.ts';

// Example matches for tests.

const player = (name: string): DuelPlayer => ({
  name,
  score: 0,
  isAway: false,
  isReady: false,
  wantsRematch: false,
  hasLeft: false,
});

export const roundView = (changes: Partial<DuelRound> = {}): DuelRound => ({
  number: 1,
  startsAt: 0,
  endsAt: 180_000,
  endedAt: null,
  winner: null,
  word: null,
  mine: [],
  theirs: [],
  ...changes,
});

export const matchView = (changes: Partial<DuelView> = {}): DuelView => ({
  id: 'match',
  version: 1,
  serverNow: 0,
  status: 'playing',
  code: null,
  expiresAt: 600_000,
  isHard: false,
  isPublic: false,
  readyBy: null,
  timing: { countdown: 3_000, reveal: 5_000, heartbeat: 10_000, goneAfter: 60_000 },
  me: player('Alex'),
  them: player('Maya'),
  rounds: [roundView()],
  result: null,
  nextMatchId: null,
  ...changes,
});

const member = (seat: number, name: string): GroupPlayer => ({
  seat,
  name,
  score: 0,
  place: 0,
  isReady: true,
  isAway: false,
  hasLeft: false,
});

export const groupRound = (changes: Partial<GroupRound> = {}): GroupRound => ({
  number: 1,
  startsAt: 0,
  endsAt: 180_000,
  endedAt: null,
  word: null,
  mine: [],
  myPoints: null,
  myPlace: null,
  boards: [
    { seat: 2, colors: [], points: null, place: null },
    { seat: 3, colors: [], points: null, place: null },
  ],
  ...changes,
});

/** Alex, in seat 1, hosts Maya and Leo. */
export const groupView = (changes: Partial<GroupView> = {}): GroupView => ({
  id: 'group',
  version: 1,
  serverNow: 0,
  status: 'playing',
  code: null,
  expiresAt: 600_000,
  lastsUntil: 180_000,
  isHard: false,
  timing: { countdown: 3_000, reveal: 8_000, heartbeat: 10_000, goneAfter: 60_000 },
  maxPlayers: 10,
  roundCount: 5,
  mySeat: 1,
  hostSeat: 1,
  players: [member(1, 'Alex'), member(2, 'Maya'), member(3, 'Leo')],
  rounds: [groupRound()],
  result: null,
  ...changes,
});
