import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createDuelDatabase, type DuelDatabase } from '../local/database.ts';
import { create, guest, heartbeat, join, matchOf, startMatch } from './helpers.ts';

let db: DuelDatabase;
beforeAll(async () => {
  db = await createDuelDatabase();
}, 30_000);
afterAll(() => db.close());

describe('a private room', () => {
  test('waits for a friend with a code that is easy to read out', async () => {
    const room = matchOf(await create(db, guest()));
    expect(room).toMatchObject({ status: 'waiting', me: { name: 'Alex', score: 0 }, them: null });
    expect(room.code).toMatch(/^[2-9BCDFGHJKMNPQRSTVWXZ]{5}$/);
    expect(room.expiresAt - room.serverNow).toBeGreaterThan(590_000);
  });

  test('starts the same match for both when the friend types the code in any case', async () => {
    const [alex, maya] = [guest(), guest()];
    const room = matchOf(await create(db, alex));
    expect((await join(db, maya, ` ${room.code?.toLowerCase()} `)).problem).toBeUndefined();
    await heartbeat(db, alex, room.id);
    const joined = matchOf(await heartbeat(db, maya, room.id));
    const seenByAlex = matchOf(await db.call(alex, 'duel_get_match', { match_id: room.id }));
    expect(joined).toMatchObject({ id: room.id, status: 'playing', code: null });
    expect([joined.me.name, joined.them?.name]).toEqual(['Maya', 'Alex']);
    expect([seenByAlex.me.name, seenByAlex.them?.name]).toEqual(['Alex', 'Maya']);
  });

  test('tells the waiting player that someone joined', async () => {
    const room = matchOf(await create(db, guest()));
    const heard: number[] = [];
    const stop = db.onChange((id, version) => id === room.id && heard.push(version));
    const joined = matchOf(await join(db, guest(), room.code));
    stop();
    expect(heard.at(-1)).toBe(joined.version);
    expect(joined.version).toBeGreaterThan(room.version);
  });

  test('remembers the mode', async () => {
    expect(matchOf(await create(db, guest(), 'Alex', true)).isHard).toBe(true);
  });
});

describe('problems', () => {
  test.each(['A', 'ThirteenChars', 'a b', '', '<b>'])('refuses the name %j', async (name) => {
    expect((await create(db, guest(), name)).problem).toBe('bad-name');
    const room = matchOf(await create(db, guest()));
    expect((await join(db, guest(), room.code, name)).problem).toBe('bad-name');
  });

  test('refuses an app with other word lists', async () => {
    const reply = await db.call(guest(), 'duel_create_room', {
      player_name: 'Alex',
      is_hard: false,
      list_version: 'older',
    });
    expect(reply).toEqual({ problem: 'old-version', match: null });
  });

  test('refuses a code that no room has', async () => {
    expect((await join(db, guest(), 'AAAAA')).problem).toBe('not-found');
  });

  test('refuses your own code, and keeps the room open', async () => {
    const alex = guest();
    const room = matchOf(await create(db, alex));
    expect((await join(db, alex, room.code)).problem).toBe('own-room');
    expect((await join(db, guest(), room.code)).problem).toBeUndefined();
  });

  test('refuses a third player', async () => {
    const { code } = await startMatch(db);
    expect((await join(db, guest(), code)).problem).toBe('room-full');
  });

  test('refuses to create or join during a match, and says which match', async () => {
    const { alex, id } = await startMatch(db);
    const other = matchOf(await create(db, guest()));
    expect(await create(db, alex)).toMatchObject({ problem: 'already-playing', match: { id } });
    expect(await join(db, alex, other.code)).toMatchObject({ problem: 'already-playing' });
  });

  test('refuses a code after ten minutes', async () => {
    const room = matchOf(await create(db, guest()));
    await db.moveClock(600_001);
    expect((await join(db, guest(), room.code)).problem).toBe('expired');
  });
});

describe('one room at a time', () => {
  test('a new room cancels the one before', async () => {
    const alex = guest();
    const first = matchOf(await create(db, alex));
    const second = matchOf(await create(db, alex));
    expect(second.id).not.toBe(first.id);
    expect((await join(db, guest(), first.code)).problem).toBe('not-found');
  });

  test('joining a friend cancels your own room', async () => {
    const alex = guest();
    const own = matchOf(await create(db, alex));
    const friends = matchOf(await create(db, guest()));
    expect(matchOf(await join(db, alex, friends.code)).id).toBe(friends.id);
    expect((await join(db, guest(), own.code)).problem).toBe('not-found');
  });

  test('finds the match to return to', async () => {
    const { maya, id } = await startMatch(db);
    expect((await db.call(maya, 'duel_current')).match?.id).toBe(id);
    expect(await db.call(guest(), 'duel_current')).toEqual({ match: null });
  });
});
