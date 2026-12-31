import listVersion from '../../src/data/version.json' with { type: 'json' };
import type { DuelReply, DuelView } from '../../src/duel/types.ts';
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
