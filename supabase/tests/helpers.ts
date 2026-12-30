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

/** The match in a reply that should have worked. */
export function matchOf(reply: DuelReply): DuelView {
  if (!reply.match || reply.problem) throw new Error(`Problem: ${reply.problem}`);
  return reply.match;
}

/** Two guests in a new match. */
export async function startMatch(db: DuelDatabase, isHard = false) {
  const [alex, maya] = [guest(), guest()];
  const room = matchOf(await create(db, alex, 'Alex', isHard));
  const match = matchOf(await join(db, maya, room.code));
  return { alex, maya, id: match.id, code: room.code };
}
