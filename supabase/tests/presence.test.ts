import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createDuelDatabase, type DuelDatabase } from '../local/database.ts';
import {
  create,
  guest,
  heartbeat,
  join,
  type Match,
  matchOf,
  missesFor,
  pass,
  play,
  ready,
  startMatch,
  startRound,
} from './helpers.ts';

let db: DuelDatabase;
beforeAll(async () => {
  db = await createDuelDatabase();
}, 30_000);
afterAll(() => db.close());

const see = async (player: string, id: string) =>
  matchOf(await db.call(player, 'duel_get_match', { match_id: id }));
const leave = (player: string, id: string) => db.call(player, 'duel_leave', { match_id: id });
const rematch = (player: string, id: string) => db.call(player, 'duel_rematch', { match_id: id });

/** Lets time go by while only one player keeps the app open. */
async function passAlone(player: string, id: string, ms: number) {
  for (let left = ms; left > 0; left -= 10_000) {
    await db.moveClock(Math.min(left, 10_000));
    await heartbeat(db, player, id);
  }
}

describe('typing READY', () => {
  async function bothInRoom() {
    const [alex, maya] = [guest(), guest()];
    const room = matchOf(await create(db, alex));
    await join(db, maya, room.code);
    return { alex, maya, id: room.id };
  }

  test('is needed from both, however long their apps stay open', async () => {
    const match = await bothInRoom();
    const { alex, maya, id } = match;
    await pass(db, match, 30_000);
    expect(await see(alex, id)).toMatchObject({
      status: 'waiting',
      me: { isReady: false },
      them: { isReady: false },
    });

    expect(matchOf(await ready(db, maya, id))).toMatchObject({
      status: 'waiting',
      me: { isReady: true },
    });
    await pass(db, match, 30_000);
    expect(await see(alex, id)).toMatchObject({
      status: 'waiting',
      me: { isReady: false },
      them: { isReady: true },
    });

    const started = matchOf(await ready(db, alex, id));
    expect(started.status).toBe('playing');
    expect(started.rounds[0].startsAt - started.serverNow).toBeGreaterThan(2_500);
  });

  test('tells the other player, once', async () => {
    const { alex, maya, id } = await bothInRoom();
    await heartbeat(db, alex, id);
    const before = (await see(alex, id)).version;
    await ready(db, maya, id);
    const after = (await see(alex, id)).version;
    expect(after).toBeGreaterThan(before);
    // Sent again after a lost reply.
    await ready(db, maya, id);
    expect((await see(alex, id)).version).toBe(after);
  });

  test.each(['READY', 'reads', '', null])('does not take %j', async (word) => {
    const { alex, id } = await bothInRoom();
    const reply = await db.call(alex, 'duel_ready', { match_id: id, word });
    expect(matchOf(reply).me.isReady).toBe(false);
  });

  test('does nothing before a friend has joined, or once the match is on', async () => {
    const alex = guest();
    const room = matchOf(await create(db, alex));
    expect(matchOf(await ready(db, alex, room.id)).me.isReady).toBe(false);

    const match = await startMatch(db);
    const { version } = await see(match.alex, match.id);
    expect(matchOf(await ready(db, match.alex, match.id)).version).toBe(version);
  });

  test('is remembered while away, but the match waits for the return', async () => {
    const { alex, maya, id } = await bothInRoom();
    await ready(db, maya, id);
    await passAlone(alex, id, 25_000);
    const alone = matchOf(await ready(db, alex, id));
    expect(alone).toMatchObject({ status: 'waiting', them: { isReady: true, isAway: true } });
    expect(matchOf(await heartbeat(db, maya, id)).status).toBe('playing');
  });
});

describe('a friend who joins while the host is in another app', () => {
  async function joinSleepingHost(asleepFor = 25_000) {
    const [alex, maya] = [guest(), guest()];
    const room = matchOf(await create(db, alex));
    await db.moveClock(asleepFor);
    const joined = matchOf(await join(db, maya, room.code));
    return { alex, maya, id: room.id, code: room.code, joined };
  }

  test.each([0, 1_000, 19_000])(
    'never starts without them, even %i ms after they left',
    async (ms) => {
      const { alex, maya, id, joined } = await joinSleepingHost(ms);
      expect(joined).toMatchObject({ status: 'waiting', rounds: [] });
      await ready(db, maya, id);
      await passAlone(maya, id, 70_000);
      expect((await see(maya, id)).status).toBe('waiting');
      expect(matchOf(await heartbeat(db, alex, id)).status).toBe('waiting');
      expect(matchOf(await ready(db, alex, id)).status).toBe('playing');
    },
  );

  test('waits until the host is back', async () => {
    const { alex, maya, id, joined } = await joinSleepingHost();
    expect(joined).toMatchObject({
      status: 'waiting',
      them: { name: 'Alex', isAway: true },
      rounds: [],
    });
    await ready(db, maya, id);
    const back = matchOf(await ready(db, alex, id));
    expect(back).toMatchObject({ status: 'playing', them: { name: 'Maya' } });
    expect(back.rounds[0].startsAt - back.serverNow).toBeGreaterThan(2_500);
    expect((await see(maya, id)).status).toBe('playing');
  });

  test('does not start for the host alone if the friend is away by then', async () => {
    const { alex, maya, id } = await joinSleepingHost();
    await ready(db, maya, id);
    // The friend was here moments ago, but may have switched to the chat as well.
    await db.moveClock(7_000);
    const heard: number[] = [];
    const stop = db.onChange((matchId, version) => matchId === id && heard.push(version));
    expect(matchOf(await heartbeat(db, alex, id)).status).toBe('waiting');
    // Asks the friend's app to answer, but only once, so two apps can't call each other forever.
    expect(heard).toHaveLength(1);
    await heartbeat(db, alex, id);
    expect(heard).toHaveLength(1);
    stop();
    expect(matchOf(await ready(db, alex, id)).status).toBe('waiting');
    expect(matchOf(await heartbeat(db, maya, id)).status).toBe('playing');
  });

  test('keeps the room to those two, and finds it again after a reload', async () => {
    const { maya, id, code } = await joinSleepingHost();
    expect((await join(db, guest(), code)).problem).toBe('room-full');
    expect((await db.call(maya, 'duel_current')).match?.id).toBe(id);
  });

  test('can give up', async () => {
    const { alex, maya, id } = await joinSleepingHost();
    expect(matchOf(await leave(maya, id)).result).toEqual({ winner: null, reason: 'cancelled' });
    expect(matchOf(await heartbeat(db, alex, id)).status).toBe('finished');
  });
});

describe('losing the connection', () => {
  test('shows as away after 20 seconds, and clears on return', async () => {
    const { alex, maya, id } = await startRound(db);
    await passAlone(alex, id, 21_000);
    expect((await see(alex, id)).them?.isAway).toBe(true);

    const heard: number[] = [];
    const stop = db.onChange((matchId, version) => matchId === id && heard.push(version));
    await heartbeat(db, maya, id);
    stop();
    expect(heard).toHaveLength(1);
    expect((await see(alex, id)).them?.isAway).toBe(false);
  });

  test('costs the match after 60 seconds', async () => {
    const { alex, maya, id } = await startRound(db);
    await passAlone(alex, id, 61_000);
    const won = await see(alex, id);
    expect(won).toMatchObject({
      status: 'finished',
      result: { winner: 'me', reason: 'disconnected' },
    });
    expect(won.rounds[0].word).toEqual(expect.any(String));
    // Coming back doesn't undo it.
    expect(matchOf(await heartbeat(db, maya, id)).result).toEqual({
      winner: 'them',
      reason: 'disconnected',
    });
  });

  test('changes nothing for a player who is back in time', async () => {
    const { alex, maya, id } = await startRound(db);
    const [miss, next] = missesFor(await db.currentWord(id));
    await play(db, maya, id, miss);
    await passAlone(alex, id, 59_000);
    const back = matchOf(await heartbeat(db, maya, id));
    expect(back.status).toBe('playing');
    expect(back.rounds).toHaveLength(1);
    expect(back.rounds[0].mine.map(({ word }) => word)).toEqual([miss]);
    expect((await play(db, maya, id, next)).problem).toBeUndefined();
  });

  test('has no winner when both are gone, whoever returns first', async () => {
    const { alex, id } = await startRound(db);
    await db.moveClock(61_000);
    expect(matchOf(await heartbeat(db, alex, id)).result).toEqual({
      winner: null,
      reason: 'abandoned',
    });
  });

  test('does not block a new duel afterwards', async () => {
    const first = await startRound(db);
    await db.moveClock(61_000);
    expect((await db.call(first.alex, 'duel_current')).match?.status).toBe('finished');
    expect((await create(db, first.alex)).problem).toBeUndefined();
    const second = await startRound(db);
    await db.moveClock(61_000);
    expect((await create(db, second.alex)).problem).toBeUndefined();
    const third = await startRound(db);
    await db.moveClock(61_000);
    const room = matchOf(await create(db, guest()));
    expect((await join(db, third.alex, room.code)).problem).toBeUndefined();
  });
});

describe('coming back to a match that has ended', () => {
  const current = async (player: string) => (await db.call(player, 'duel_current')).match;

  test('shows how it ended, for ten minutes', async () => {
    const { alex, maya, id } = await startRound(db);
    await passAlone(alex, id, 61_000);
    expect(await current(maya)).toMatchObject({
      id,
      result: { winner: 'them', reason: 'disconnected' },
    });
    await db.moveClock(10 * 60_000);
    expect(await current(maya)).toBeNull();
  });

  test('shows nothing after going home, or for a room that was closed', async () => {
    const { alex, maya, id } = await startRound(db);
    await leave(alex, id);
    expect(await current(alex)).toBeNull();
    expect((await current(maya))?.id).toBe(id);
    await leave(maya, id);
    expect(await current(maya)).toBeNull();

    const host = guest();
    const room = matchOf(await create(db, host));
    const friend = guest();
    await join(db, friend, room.code);
    await leave(friend, room.id);
    expect(await current(host)).toBeNull();
  });

  test('shows the rematch instead of the match before it', async () => {
    const { alex, maya, id } = await startRound(db);
    await db.sql.query('select duel.finish($1, 1::smallint, $2)', [id, 'points']);
    await rematch(alex, id);
    const next = matchOf(await rematch(maya, id)).nextMatchId as string;
    expect((await current(alex))?.id).toBe(next);
    await leave(alex, next);
    expect(await current(alex)).toBeNull();
  });
});

describe('leaving', () => {
  test('gives the other player the match and reveals the word', async () => {
    const { alex, maya, id } = await startRound(db);
    const word = await db.currentWord(id);
    expect(matchOf(await leave(alex, id)).result).toEqual({ winner: 'them', reason: 'left' });
    const seen = await see(maya, id);
    expect(seen.result).toEqual({ winner: 'me', reason: 'left' });
    expect(seen.them?.hasLeft).toBe(true);
    expect(seen.rounds[0]).toMatchObject({ word, winner: null, endedAt: expect.any(Number) });
  });

  test('between rounds drops the round that had not started', async () => {
    const { alex, id } = await startRound(db);
    await play(db, alex, id, await db.currentWord(id));
    const { rounds, result } = matchOf(await leave(alex, id));
    expect(rounds.map(({ number }) => number)).toEqual([1]);
    expect(result).toEqual({ winner: 'them', reason: 'left' });
  });

  test('a waiting room cancels it', async () => {
    const alex = guest();
    const room = matchOf(await create(db, alex));
    expect(matchOf(await leave(alex, room.id)).result?.reason).toBe('cancelled');
    expect((await join(db, guest(), room.code)).problem).toBe('not-found');
  });

  test('twice changes nothing', async () => {
    const { alex, maya, id } = await startRound(db);
    await leave(alex, id);
    await leave(maya, id);
    expect((await see(maya, id)).result).toEqual({ winner: 'me', reason: 'left' });
  });
});

describe('a rematch', () => {
  async function finished(isHard = false): Promise<Match> {
    const match = await startMatch(db, isHard);
    await db.sql.query(
      `update duel.matches set status = 'finished', end_reason = 'points', winner_seat = 1,
         finished_at = duel.clock() where id = $1`,
      [match.id],
    );
    return match;
  }

  test('starts one new match once both want it', async () => {
    const { alex, maya, id } = await finished(true);
    const asked = matchOf(await rematch(alex, id));
    expect(asked).toMatchObject({ nextMatchId: null, me: { wantsRematch: true } });
    expect((await see(maya, id)).them?.wantsRematch).toBe(true);

    const next = matchOf(await rematch(maya, id)).nextMatchId;
    expect(next).toEqual(expect.any(String));
    expect(matchOf(await rematch(alex, id)).nextMatchId).toBe(next);
    expect(await see(alex, next as string)).toMatchObject({
      me: { isReady: false },
      them: { isReady: false },
    });
    await ready(db, maya, next as string);
    await ready(db, alex, next as string);
    expect(await see(alex, next as string)).toMatchObject({
      status: 'playing',
      isHard: true,
      me: { name: 'Alex', score: 0, wantsRematch: false },
      them: { name: 'Maya', score: 0 },
      rounds: [{ number: 1 }],
    });
  });

  test('waits for a player who fell asleep after asking', async () => {
    const { alex, maya, id } = await finished();
    await rematch(alex, id);
    await passAlone(maya, id, 30_000);
    const next = matchOf(await rematch(maya, id)).nextMatchId as string;
    expect(matchOf(await ready(db, maya, next)).status).toBe('waiting');
    expect(matchOf(await ready(db, alex, next)).status).toBe('playing');
  });

  test('is off once a player goes home or starts another duel', async () => {
    const home = await finished();
    await rematch(home.alex, home.id);
    await leave(home.alex, home.id);
    expect((await see(home.maya, home.id)).them).toMatchObject({
      hasLeft: true,
      wantsRematch: false,
    });
    expect(matchOf(await rematch(home.maya, home.id)).nextMatchId).toBeNull();

    const elsewhere = await finished();
    await rematch(elsewhere.alex, elsewhere.id);
    await create(db, elsewhere.alex);
    expect(matchOf(await rematch(elsewhere.maya, elsewhere.id)).nextMatchId).toBeNull();
    expect((await see(elsewhere.maya, elsewhere.id)).them?.hasLeft).toBe(true);
  });

  test('cannot be asked for during a match', async () => {
    const { alex, id } = await startRound(db);
    expect(matchOf(await rematch(alex, id)).me.wantsRematch).toBe(false);
  });
});

test('clean-up closes what both players left behind and deletes old matches', async () => {
  const abandoned = await startRound(db);
  const unused = matchOf(await create(db, guest()));
  await db.moveClock(11 * 60_000);
  const active = await startRound(db);
  await db.sql.query('select duel.sweep()');
  const statusOf = async (id: string) => {
    const { rows } = await db.sql.query<{ status: string }>(
      'select status from duel.matches where id = $1',
      [id],
    );
    return rows[0]?.status;
  };
  expect(await statusOf(abandoned.id)).toBe('finished');
  expect(await statusOf(unused.id)).toBe('finished');
  expect(await statusOf(active.id)).toBe('playing');

  await db.moveClock(8 * 24 * 60 * 60_000);
  await db.sql.query('select duel.sweep()');
  expect(await statusOf(abandoned.id)).toBeUndefined();
  // Abandoned a week ago, but only closed now, so it stays for another week.
  expect(await statusOf(active.id)).toBe('finished');
});

test('playing a guess also counts as being here', async () => {
  const match = await startRound(db);
  const misses = missesFor(await db.currentWord(match.id));
  for (const word of misses.slice(0, 4)) {
    await db.moveClock(19_000);
    await play(db, match.alex, match.id, word);
    await heartbeat(db, match.maya, match.id);
  }
  await pass(db, match, 1_000);
  expect((await see(match.maya, match.id)).status).toBe('playing');
});
