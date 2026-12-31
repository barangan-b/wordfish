import listVersion from '../../src/data/version.json' with { type: 'json' };
import type { DuelReply, DuelView, GroupView } from '../../src/duel/types.ts';
import type { DuelDatabase } from '../local/database.ts';

export const guest = () => crypto.randomUUID();

export const create = (db: DuelDatabase, id: string, name = 'Alex', isHard = false) =>
  db.call(id, 'duel_create_room', {
    player_name: name,
    is_hard: isHard,
    list_version: listVersion,
  });

export const join = (db: DuelDatabase, id: string, code: string | null, name = 'Maya') =>
  db.call(id, 'duel_join_room', {
    room_code: code,
    player_name: name,
    list_version: listVersion,
  });

/** Looks for a match against a stranger. */
export const find = (db: DuelDatabase, id: string, isHard = false) =>
  db.call(id, 'duel_find_match', { is_hard: isHard, list_version: listVersion });

/** The match in a reply that should have worked. */
export function matchOf(reply: DuelReply): DuelView {
  if (!reply.match || reply.problem) throw new Error(`Problem: ${reply.problem}`);
  return reply.match;
}

/** Two guests in a new match, which starts once both have typed READY. */
export async function startMatch(db: DuelDatabase, isHard = false) {
  const [alex, maya] = [guest(), guest()];
  const room = matchOf(await create(db, alex, 'Alex', isHard));
  await join(db, maya, room.code);
  await ready(db, maya, room.id);
  const match = matchOf(await ready(db, alex, room.id));
  return { alex, maya, id: match.id, code: room.code };
}

/** Two strangers in a new match, both ready. */
export async function startPublicMatch(db: DuelDatabase, isHard = false): Promise<Match> {
  const [alex, maya] = [guest(), guest()];
  await find(db, alex, isHard);
  const { id } = matchOf(await find(db, maya, isHard));
  await ready(db, alex, id);
  matchOf(await ready(db, maya, id));
  return { alex, maya, id };
}

export interface Match {
  alex: string;
  maya: string;
  id: string;
}

export const heartbeat = (db: DuelDatabase, id: string, matchId: string) =>
  db.call(id, 'duel_heartbeat', { match_id: matchId });

export const ready = (db: DuelDatabase, id: string, matchId: string, word = 'ready') =>
  db.call(id, 'duel_ready', { match_id: matchId, word });

/** Lets time go by while both players keep the app open. */
export async function pass(db: DuelDatabase, match: Match, ms: number) {
  for (let left = ms; left > 0; left -= 10_000) {
    await db.moveClock(Math.min(left, 10_000));
    await heartbeat(db, match.alex, match.id);
    await heartbeat(db, match.maya, match.id);
  }
}

/** Sends a guess in the newest round, on the player's next turn. */
export async function play(db: DuelDatabase, player: string, matchId: string, word: string) {
  const round = matchOf(await db.call(player, 'duel_get_match', { match_id: matchId })).rounds.at(
    -1,
  );
  return submit(db, player, matchId, round?.number ?? 1, (round?.mine.length ?? 0) + 1, word);
}

export const submit = (
  db: DuelDatabase,
  player: string,
  matchId: string,
  round: number,
  turn: number,
  word: string,
) =>
  db.call(player, 'duel_submit_guess', {
    match_id: matchId,
    round_number: round,
    turn_number: turn,
    guess: word,
  });

/** Six words that are allowed and don't include the answer. */
export function missesFor(answer: string): string[] {
  return ['moist', 'crane', 'fuzzy', 'black', 'ghost', 'pupil', 'wedge']
    .filter((word) => word !== answer)
    .slice(0, 6);
}

/** A match whose first round has begun. */
export async function startRound(db: DuelDatabase, isHard = false): Promise<Match> {
  const match = await startMatch(db, isHard);
  await pass(db, match, 3_000);
  return match;
}

export const createGroup = (db: DuelDatabase, id: string, name = 'Alex', isHard = false) =>
  db.call(id, 'duel_create_group', {
    player_name: name,
    is_hard: isHard,
    list_version: listVersion,
  });

export const joinGroup = (db: DuelDatabase, id: string, code: string | null, name = 'Maya') =>
  db.call(id, 'duel_join_group', {
    room_code: code,
    player_name: name,
    list_version: listVersion,
  });

/** The group in a reply that should have worked. */
export function groupOf(reply: DuelReply): GroupView {
  if (!reply.group || reply.problem) throw new Error(`Problem: ${reply.problem}`);
  return reply.group;
}

export interface Group {
  id: string;
  /** In the order they joined, so the first is the host and sits in seat 1. */
  guests: string[];
}

/** A room with this many players in it, called Player1, Player2 and so on. */
export async function fillGroup(db: DuelDatabase, size: number): Promise<Group & { code: string }> {
  const guests = Array.from({ length: size }, guest);
  const { id, code } = groupOf(await createGroup(db, guests[0], 'Player1'));
  if (!code) throw new Error('A new room has a code');
  for (const [i, player] of guests.entries()) {
    if (i > 0) groupOf(await joinGroup(db, player, code, `Player${i + 1}`));
  }
  return { id, code, guests };
}

/** Lets time go by while these guests keep the app open. */
export async function passGroup(db: DuelDatabase, { id, guests }: Group, ms: number) {
  for (let left = ms; left > 0; left -= 10_000) {
    await db.moveClock(Math.min(left, 10_000));
    for (const player of guests) await heartbeat(db, player, id);
  }
}

export const startIt = (db: DuelDatabase, host: string, id: string) =>
  db.call(host, 'duel_start', { match_id: id });

/** Everyone in a room types READY. */
export async function getReady(db: DuelDatabase, { id, guests }: Group): Promise<void> {
  for (const player of guests) await ready(db, player, id);
}

/** A group whose first round has begun. */
export async function startGroup(db: DuelDatabase, size: number): Promise<Group> {
  const { id, guests } = await fillGroup(db, size);
  await getReady(db, { id, guests });
  groupOf(await startIt(db, guests[0], id));
  await passGroup(db, { id, guests }, 3_000);
  return { id, guests };
}

/** Sends a guess in a group's newest round, on the player's next turn. */
export async function playGroup(db: DuelDatabase, player: string, id: string, word: string) {
  const round = groupOf(await db.call(player, 'duel_get_match', { match_id: id })).rounds.at(-1);
  return submit(db, player, id, round?.number ?? 1, (round?.mine.length ?? 0) + 1, word);
}
