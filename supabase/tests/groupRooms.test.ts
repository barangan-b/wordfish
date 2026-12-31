import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createDuelDatabase, type DuelDatabase } from '../local/database.ts';
import {
  create,
  createGroup,
  fillGroup,
  find,
  groupOf,
  guest,
  heartbeat,
  join,
  joinGroup,
  matchOf,
  passGroup,
  ready,
} from './helpers.ts';

let db: DuelDatabase;
beforeAll(async () => {
  db = await createDuelDatabase();
}, 30_000);
afterAll(() => db.close());

const get = (player: string, id: string) => db.call(player, 'duel_get_match', { match_id: id });
const current = (player: string) => db.call(player, 'duel_current');
const leave = (player: string, id: string) => db.call(player, 'duel_leave', { match_id: id });
const newCode = (player: string, id: string) => db.call(player, 'duel_new_code', { match_id: id });
const remove = (player: string, id: string, seat: number, name = `Player${seat}`) =>
  db.call(player, 'duel_remove_player', { match_id: id, seat, player_name: name });
const sweep = () => db.sql.query('select duel.sweep()');
const statusOf = async (id: string) => {
  const { rows } = await db.sql.query<{ status: string }>(
    'select status from duel.matches where id = $1',
    [id],
  );
  return rows[0].status;
};
const namesIn = async (player: string, id: string) =>
  groupOf(await get(player, id)).players.map(({ name }) => name);

describe('joining', () => {
  test('a room takes ten players, and refuses the eleventh', async () => {
    const room = await fillGroup(db, 10);
    expect(await joinGroup(db, guest(), room.code)).toEqual({ match: null, problem: 'room-full' });
    expect(groupOf(await get(room.guests[9], room.id))).toMatchObject({
      status: 'waiting',
      maxPlayers: 10,
      roundCount: 5,
      rounds: [],
      result: null,
    });
    expect(await namesIn(room.guests[0], room.id)).toHaveLength(10);
  });

  test('everyone sees the same players in the order they joined', async () => {
    const { id, guests } = await fillGroup(db, 3);
    // The free seat goes to the next one to join, who still comes last.
    await leave(guests[1], id);
    const late = guest();
    await joinGroup(db, late, groupOf(await get(guests[0], id)).code, 'Late');
    const views = [];
    for (const player of [guests[0], guests[2], late]) views.push(groupOf(await get(player, id)));
    for (const view of views) {
      expect(view.players.map(({ name }) => name)).toEqual(['Player1', 'Player3', 'Late']);
      expect(view.hostSeat).toBe(1);
      expect(view.players[0]).toEqual({
        seat: 1,
        name: 'Player1',
        score: 0,
        place: 0,
        isReady: false,
        isAway: false,
        hasLeft: false,
      });
    }
    expect(views.map(({ mySeat }) => mySeat)).toEqual([1, 3, 2]);
  });

  test('two players with one name are told apart', async () => {
    const alex = guest();
    const { id, code } = groupOf(await createGroup(db, alex, 'Alex'));
    await joinGroup(db, guest(), code, 'alex');
    await joinGroup(db, guest(), code, 'ALEX');
    expect(await namesIn(alex, id)).toEqual(['Alex', 'alex 2', 'ALEX 3']);
  });

  test('joining twice changes nothing', async () => {
    const { id, code, guests } = await fillGroup(db, 2);
    expect(groupOf(await joinGroup(db, guests[1], code, 'Again')).mySeat).toBe(2);
    expect(await namesIn(guests[0], id)).toEqual(['Player1', 'Player2']);
  });

  test.each(['A', 'ThirteenChars', 'a b', ''])('refuses the name %j', async (name) => {
    expect((await createGroup(db, guest(), name)).problem).toBe('bad-name');
  });

  test('an old app is told to update', async () => {
    const { code } = await fillGroup(db, 1);
    expect(await join(db, guest(), code)).toEqual({ match: null, problem: 'old-version' });
  });

  test('a new app can join a room made by an old one', async () => {
    const alex = guest();
    const maya = guest();
    const room = matchOf(await create(db, alex));
    const joined = matchOf(await joinGroup(db, maya, room.code));
    expect(joined).toMatchObject({ id: room.id, them: { name: 'Alex' } });
    await ready(db, alex, room.id);
    expect(matchOf(await ready(db, maya, room.id)).status).toBe('playing');
  });
});

describe('the code', () => {
  test('lasts 10 minutes from the last player who joined', async () => {
    const room = await fillGroup(db, 1);
    await passGroup(db, room, 9 * 60_000);
    const maya = guest();
    groupOf(await joinGroup(db, maya, room.code));
    const both = { id: room.id, guests: [...room.guests, maya] };
    await passGroup(db, both, 9 * 60_000);
    const leo = guest();
    const { expiresAt, serverNow } = groupOf(await joinGroup(db, leo, room.code, 'Leo'));
    expect(expiresAt - serverNow).toBeGreaterThan(590_000);
    await passGroup(db, { id: room.id, guests: [...both.guests, leo] }, 10 * 60_000);
    expect(await joinGroup(db, guest(), room.code)).toEqual({ match: null, problem: 'expired' });
  });

  test('can be replaced by the host, and the old one stops working', async () => {
    const room = await fillGroup(db, 2);
    await passGroup(db, room, 10 * 60_000);
    const { code, players, expiresAt, serverNow } = groupOf(await newCode(room.guests[0], room.id));
    expect(code).toMatch(/^[2-9BCDFGHJKMNPQRSTVWXZ]{5}$/);
    expect(code).not.toBe(room.code);
    expect(expiresAt - serverNow).toBeGreaterThan(590_000);
    expect(players).toHaveLength(2);
    expect((await joinGroup(db, guest(), room.code)).problem).toBe('not-found');
    expect(groupOf(await joinGroup(db, guest(), code)).players).toHaveLength(3);
  });
});

describe('the host', () => {
  test('is the only one who can remove a player or change the code', async () => {
    const { id, code, guests } = await fillGroup(db, 3);
    expect(await newCode(guests[1], id)).toMatchObject({ problem: 'not-host', group: { code } });
    expect((await remove(guests[1], id, 3)).problem).toBe('not-host');
    expect(await namesIn(guests[0], id)).toHaveLength(3);
  });

  test('can remove a player for good, but not themselves', async () => {
    const { id, code, guests } = await fillGroup(db, 3);
    await remove(guests[0], id, 1);
    expect(groupOf(await remove(guests[0], id, 2)).players.map(({ seat }) => seat)).toEqual([1, 3]);
    await expect(get(guests[1], id)).rejects.toThrow('Not in this match');
    await expect(heartbeat(db, guests[1], id)).rejects.toThrow('Not in this match');
    expect(await joinGroup(db, guests[1], code)).toEqual({ match: null, problem: 'not-found' });
    expect(await current(guests[1])).toEqual({ match: null });
  });

  test('removes nobody else when the seat has changed hands', async () => {
    const { id, code, guests } = await fillGroup(db, 3);
    await leave(guests[1], id);
    const late = guest();
    expect(groupOf(await joinGroup(db, late, code, 'Late')).mySeat).toBe(2);
    // The host was asked about Player2.
    await remove(guests[0], id, 2);
    expect(await namesIn(late, id)).toEqual(['Player1', 'Player3', 'Late']);
  });

  test('is followed by whoever waited longest', async () => {
    const { id, code, guests } = await fillGroup(db, 3);
    expect(await leave(guests[1], id)).toEqual({ match: null });
    const late = guest();
    await joinGroup(db, late, code, 'Late');
    await leave(guests[0], id);
    // Seat 2 was filled later than seat 3.
    expect(groupOf(await get(late, id))).toMatchObject({ hostSeat: 3, mySeat: 2 });
    expect(groupOf(await newCode(guests[2], id)).code).not.toBe(code);
  });
});

describe('leaving', () => {
  test('the last one to leave closes the room', async () => {
    const { id, code, guests } = await fillGroup(db, 2);
    await leave(guests[0], id);
    expect(await statusOf(id)).toBe('waiting');
    await leave(guests[1], id);
    expect(await statusOf(id)).toBe('finished');
    expect((await joinGroup(db, guest(), code)).problem).toBe('not-found');
  });

  test('someone away for 2 minutes loses their seat', async () => {
    const { id, guests } = await fillGroup(db, 3);
    const here = { id, guests: [guests[0], guests[2]] };
    await passGroup(db, here, 119_000);
    const [, away] = groupOf(await get(guests[0], id)).players;
    expect(away).toMatchObject({ name: 'Player2', isAway: true });
    await passGroup(db, here, 2_000);
    expect(await namesIn(guests[0], id)).toEqual(['Player1', 'Player3']);
    await expect(heartbeat(db, guests[1], id)).rejects.toThrow('Not in this match');
  });

  test('coming back in time keeps the seat, and the others hear of it', async () => {
    const { id, guests } = await fillGroup(db, 2);
    await passGroup(db, { id, guests: [guests[0]] }, 110_000);
    const before = groupOf(await get(guests[0], id)).version;
    const back = groupOf(await heartbeat(db, guests[1], id));
    expect(back.players[1].isAway).toBe(false);
    expect(back.version).toBeGreaterThan(before);
  });

  test('a host who stays away loses the room to a friend', async () => {
    const { id, guests } = await fillGroup(db, 2);
    await passGroup(db, { id, guests: [guests[1]] }, 121_000);
    expect(groupOf(await get(guests[1], id))).toMatchObject({ hostSeat: 2, mySeat: 2 });
    expect(await namesIn(guests[1], id)).toEqual(['Player2']);
  });

  test('a host who took long to share the code has 2 minutes from the first friend', async () => {
    const { id, code, guests } = await fillGroup(db, 1);
    await db.moveClock(3 * 60_000);
    const friend = guest();
    groupOf(await joinGroup(db, friend, code));
    await passGroup(db, { id, guests: [friend] }, 119_000);
    expect(groupOf(await get(friend, id)).hostSeat).toBe(1);
    expect(groupOf(await heartbeat(db, guests[0], id))).toMatchObject({ hostSeat: 1, mySeat: 1 });

    await passGroup(db, { id, guests: [friend] }, 121_000);
    expect(groupOf(await get(friend, id)).hostSeat).toBe(2);
  });

  test('a host alone keeps the room until the code runs out', async () => {
    const { id, guests } = await fillGroup(db, 1);
    await db.moveClock(9 * 60_000);
    await sweep();
    expect(groupOf(await current(guests[0])).id).toBe(id);
    await db.moveClock(61_000);
    await sweep();
    expect(await statusOf(id)).toBe('finished');
    expect(await current(guests[0])).toEqual({ match: null });
  });

  test('a host who is there keeps the room after the code ran out', async () => {
    const room = await fillGroup(db, 1);
    await passGroup(db, room, 11 * 60_000);
    await sweep();
    expect(groupOf(await newCode(room.guests[0], room.id)).code).not.toBe(room.code);
  });

  test('a room everyone walked away from closes', async () => {
    const { id } = await fillGroup(db, 3);
    await db.moveClock(11 * 60_000);
    await sweep();
    expect(await statusOf(id)).toBe('finished');
  });

  test.each([
    ['creating a group', (player: string) => createGroup(db, player)],
    ['creating a room in an old app', (player: string) => create(db, player)],
    ['searching for a stranger', (player: string) => find(db, player)],
    [
      'joining another group',
      async (player: string) => joinGroup(db, player, (await fillGroup(db, 1)).code),
    ],
  ])('%s takes you out of a group without closing it', async (_, go) => {
    const { id, guests } = await fillGroup(db, 3);
    const { match, group, problem } = await go(guests[0]);
    expect(problem).toBeUndefined();
    expect((match ?? group)?.id).not.toBe(id);
    expect(groupOf(await get(guests[1], id))).toMatchObject({ status: 'waiting', hostSeat: 2 });
    expect(await namesIn(guests[1], id)).toEqual(['Player2', 'Player3']);
    await db.sql.query(
      "select duel.finish(id, null, 'cancelled') from duel.matches where is_public",
    );
  });
});

test('duel_current returns to the room after a reload', async () => {
  const { id, guests } = await fillGroup(db, 2);
  const reply = await current(guests[1]);
  expect(reply.match).toBeNull();
  expect(groupOf(reply)).toMatchObject({ id, mySeat: 2 });
});

test('READY shows to everyone, and only the host can start', async () => {
  const { id, guests } = await fillGroup(db, 3);
  const readiness = async (player: string) =>
    groupOf(await heartbeat(db, player, id)).players.map(({ isReady }) => isReady);
  await ready(db, guests[1], id, 'reads');
  expect(await readiness(guests[0])).toEqual([false, false, false]);
  const { version } = groupOf(await heartbeat(db, guests[0], id));
  expect(groupOf(await ready(db, guests[1], id)).version).toBeGreaterThan(version);
  expect(await readiness(guests[0])).toEqual([false, true, false]);
  // Heartbeats and more READYs change nothing.
  await ready(db, guests[1], id);
  await ready(db, guests[0], id);
  expect(groupOf(await ready(db, guests[2], id)).status).toBe('waiting');
  expect(await readiness(guests[2])).toEqual([true, true, true]);
});

test('someone who joins again has to type READY again', async () => {
  const { id, code, guests } = await fillGroup(db, 2);
  await ready(db, guests[1], id);
  await db.call(guests[1], 'duel_leave', { match_id: id });
  const { players } = groupOf(await joinGroup(db, guests[1], code));
  expect(players.map(({ isReady }) => isReady)).toEqual([false, false]);
});
