import { afterAll, beforeEach, describe, expect, test } from 'vitest';
import { createDuelDatabase, type DuelDatabase } from '../local/database.ts';
import {
  create,
  find,
  guest,
  heartbeat,
  join,
  matchOf,
  ready,
  startMatch,
  startPublicMatch,
} from './helpers.ts';

let db: DuelDatabase;
// Searches left over from one test would be found in the next.
beforeEach(async () => {
  db ??= await createDuelDatabase();
  await db.sql.query('delete from duel.matches');
}, 30_000);
afterAll(() => db.close());

const see = async (player: string, id: string) =>
  matchOf(await db.call(player, 'duel_get_match', { match_id: id }));
const search = async (player: string, isHard = false) => matchOf(await find(db, player, isHard));
const current = (player: string) => db.call(player, 'duel_current');
const leave = (player: string, id: string) => db.call(player, 'duel_leave', { match_id: id });

/** Two strangers who just found each other. */
async function pair() {
  const [alex, maya] = [guest(), guest()];
  await search(alex);
  const { id } = await search(maya);
  return { alex, maya, id };
}

describe('finding a match', () => {
  test('waits for a player, and joins one who waits', async () => {
    const [alex, maya] = [guest(), guest()];
    const mine = await search(alex);
    expect(mine).toMatchObject({ status: 'waiting', isPublic: true, code: null, them: null });

    const heard: string[] = [];
    const stop = db.onChange((id) => heard.push(id));
    const theirs = await search(maya);
    stop();
    expect(theirs.id).toBe(mine.id);
    expect(theirs.them).not.toBeNull();
    expect(heard).toEqual([mine.id]);
    expect((await see(alex, mine.id)).them?.name).toBe(theirs.me.name);
  });

  test('joins whoever has waited longest in the same mode', async () => {
    const hard = await search(guest(), true);
    await db.moveClock(1_000);
    const first = await search(guest());
    await db.moveClock(1_000);
    // Two searches in one mode, as when one app was quiet for a while.
    await db.sql.query("update duel.players set seen_at = 'epoch' where match_id = $1", [first.id]);
    const second = await search(guest());
    await db.sql.query('update duel.players set seen_at = duel.clock()');
    expect(second.id).not.toBe(first.id);

    expect((await search(guest())).id).toBe(first.id);
    expect((await search(guest())).id).toBe(second.id);
    expect((await search(guest(), true)).id).toBe(hard.id);
  });

  test('keeps the same search when asked again, until someone joins', async () => {
    const [alex, maya] = [guest(), guest()];
    const { id } = await search(alex);
    for (let i = 0; i < 4; i++) {
      await db.moveClock(10_000);
      expect(await search(alex)).toMatchObject({ id, them: null });
    }
    expect((await search(maya)).id).toBe(id);
    expect((await search(alex)).them).not.toBeNull();
  });

  test('skips a player whose app went quiet', async () => {
    const { id } = await search(guest());
    await db.moveClock(21_000);
    expect(await search(guest())).toMatchObject({ them: null, id: expect.not.stringMatching(id) });
  });

  test('brings two waiting searches together when one asks again', async () => {
    const [alex, maya] = [guest(), guest()];
    const quiet = await search(alex);
    await db.moveClock(21_000);
    const { id } = await search(maya);
    const back = await search(alex);
    expect(back.id).toBe(id);
    expect(back.them).not.toBeNull();
    expect((await see(alex, quiet.id)).result?.reason).toBe('cancelled');
  });

  test('in another mode replaces the search', async () => {
    const alex = guest();
    const normal = await search(alex);
    const hard = await search(alex, true);
    expect(hard).toMatchObject({ isHard: true, them: null });
    expect((await see(alex, normal.id)).status).toBe('finished');
    expect((await search(guest())).them).toBeNull();
  });

  test('takes the place of an open private room, and the other way round', async () => {
    const [alex, maya] = [guest(), guest()];
    const room = matchOf(await create(db, alex));
    const first = await search(alex);
    expect((await see(alex, room.id)).result?.reason).toBe('cancelled');
    await create(db, alex);
    expect((await see(alex, first.id)).result?.reason).toBe('cancelled');

    const second = await search(alex);
    await join(db, alex, matchOf(await create(db, maya)).code);
    expect((await see(alex, second.id)).result?.reason).toBe('cancelled');
  });

  test('is refused during a match, which it returns', async () => {
    const { alex, id } = await startMatch(db);
    const reply = await find(db, alex);
    expect([reply.problem, reply.match?.id]).toEqual(['already-playing', id]);
  });

  test('is refused to an app with other word lists', async () => {
    const reply = await db.call(guest(), 'duel_find_match', { is_hard: false, list_version: 'x' });
    expect(reply).toEqual({ match: null, problem: 'old-version' });
  });

  test('cannot be joined with a code', async () => {
    const { id } = await search(guest());
    const { rows } = await db.sql.query<{ code: string }>(
      'select code from duel.matches where id = $1',
      [id],
    );
    expect((await join(db, guest(), rows[0].code)).problem).toBe('not-found');
  });

  test('is found again after a reload, and forgotten after a minute', async () => {
    const alex = guest();
    const { id } = await search(alex);
    await db.moveClock(59_000);
    expect((await current(alex)).match?.id).toBe(id);
    await db.moveClock(2_000);
    expect((await current(alex)).match).toBeNull();
  });

  test('is closed by the clean-up when nobody came back to it', async () => {
    const alex = guest();
    const { id } = await search(alex);
    await db.moveClock(61_000);
    await db.sql.query('select duel.sweep()');
    expect((await see(alex, id)).result?.reason).toBe('cancelled');
  });
});

describe('strangers', () => {
  const MADE_UP = /^[A-Z][a-z]{2,6} [A-Z][a-z]{2,6}$/;

  test('see made-up names, and never a typed one', async () => {
    for (let i = 0; i < 30; i++) {
      const [alex, maya] = [guest(), guest()];
      await create(db, alex, 'Typed1');
      await create(db, maya, 'Typed2');
      await search(alex);
      const theirs = await search(maya);
      const mine = await see(alex, theirs.id);
      expect(theirs.me.name).toMatch(MADE_UP);
      expect(theirs.them?.name).toMatch(MADE_UP);
      expect(theirs.them?.name).not.toBe(theirs.me.name);
      expect(JSON.stringify([mine, theirs])).not.toContain('Typed');
    }
  });

  test('play like friends, and can have a rematch under the same names', async () => {
    const { alex, maya, id } = await startPublicMatch(db);
    const match = await see(alex, id);
    expect(match).toMatchObject({ status: 'playing', isPublic: true });
    await db.sql.query("select duel.finish($1, 1::smallint, 'points')", [id]);
    await db.call(alex, 'duel_rematch', { match_id: id });
    const { nextMatchId } = matchOf(await db.call(maya, 'duel_rematch', { match_id: id }));
    const next = await see(alex, nextMatchId ?? '');
    expect(next).toMatchObject({ isPublic: true, code: null, me: { name: match.me.name } });
    expect(next.them?.name).toBe(match.them?.name);
  });
});

test('a search left open elsewhere does not close the room of a friend', async () => {
  const [alex, maya] = [guest(), guest()];
  const room = matchOf(await create(db, alex));
  await search(maya);
  await join(db, maya, room.code);
  // Her other tab asks again.
  expect((await search(maya)).id).toBe(room.id);
  expect((await see(alex, room.id)).status).toBe('waiting');
});

describe('the ready check', () => {
  test('gives strangers 20 seconds', async () => {
    const { alex, maya, id } = await pair();
    const match = await see(alex, id);
    expect(Math.round(((match.readyBy ?? 0) - match.serverNow) / 1000)).toBe(20);
    await db.moveClock(15_000);
    await ready(db, alex, id);
    expect(matchOf(await ready(db, maya, id))).toMatchObject({ status: 'playing', readyBy: null });
  });

  test('is called off when one of them never gets ready', async () => {
    const { alex, maya, id } = await pair();
    await ready(db, alex, id);
    await db.moveClock(19_000);
    expect(matchOf(await heartbeat(db, alex, id)).status).toBe('waiting');
    await db.moveClock(1_500);
    const mine = matchOf(await heartbeat(db, alex, id));
    expect(mine).toMatchObject({ result: { reason: 'cancelled' }, me: { isReady: true } });
    // Too late.
    const theirs = matchOf(await ready(db, maya, id));
    expect(theirs).toMatchObject({ result: { reason: 'cancelled' }, me: { isReady: false } });
    expect((await current(maya)).match).toBeNull();
  });

  test('still starts when READY comes in the last second', async () => {
    const { alex, maya, id } = await pair();
    await ready(db, alex, id);
    await db.moveClock(19_500);
    expect(matchOf(await ready(db, maya, id)).status).toBe('waiting');
    await db.moveClock(1_000);
    expect(matchOf(await heartbeat(db, alex, id)).status).toBe('playing');
  });

  test('does not wait forever for a ready player whose app went quiet', async () => {
    const { alex, maya, id } = await pair();
    await ready(db, alex, id);
    await db.moveClock(19_500);
    await ready(db, maya, id);
    await db.moveClock(7_000);
    expect(matchOf(await heartbeat(db, maya, id)).result?.reason).toBe('cancelled');
  });

  test('frees the other player when one leaves', async () => {
    const { alex, maya, id } = await pair();
    await leave(maya, id);
    const mine = await see(alex, id);
    expect(mine).toMatchObject({ result: { reason: 'cancelled' }, them: { hasLeft: true } });
    expect(await search(alex)).toMatchObject({ status: 'waiting', them: null });
  });

  test('tells who left when a rematch is called off', async () => {
    const { alex, maya, id } = await startPublicMatch(db);
    await db.sql.query("select duel.finish($1, 1::smallint, 'points')", [id]);
    await db.call(alex, 'duel_rematch', { match_id: id });
    const { nextMatchId } = matchOf(await db.call(maya, 'duel_rematch', { match_id: id }));
    // Alex goes home without having heard of the new match.
    await leave(alex, id);
    const theirs = await see(maya, nextMatchId ?? '');
    expect(theirs).toMatchObject({
      result: { reason: 'cancelled' },
      me: { hasLeft: false },
      them: { hasLeft: true },
    });
  });

  test('is limited in a rematch too', async () => {
    const { alex, maya, id } = await startPublicMatch(db);
    await db.sql.query("select duel.finish($1, 1::smallint, 'points')", [id]);
    await db.call(alex, 'duel_rematch', { match_id: id });
    const { nextMatchId } = matchOf(await db.call(maya, 'duel_rematch', { match_id: id }));
    const next = await see(alex, nextMatchId ?? '');
    expect(next.readyBy).toBeGreaterThan(next.serverNow);
  });
});

test('private rooms are not public, and have no limit to get ready', async () => {
  const [alex, maya] = [guest(), guest()];
  const room = matchOf(await create(db, alex));
  await join(db, maya, room.code);
  await db.moveClock(5 * 60_000);
  await heartbeat(db, alex, room.id);
  expect(matchOf(await heartbeat(db, maya, room.id))).toMatchObject({
    status: 'waiting',
    isPublic: false,
    readyBy: null,
  });
});
