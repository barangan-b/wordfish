import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { ChangeMessage, DuelReply, GroupView } from '../../src/duel/types.ts';
import { createDuelDatabase, type DuelDatabase } from '../local/database.ts';
import {
  createGroup,
  fillGroup,
  type Group,
  getReady,
  groupOf,
  guest,
  heartbeat,
  joinGroup,
  matchOf,
  missesFor,
  pass,
  passGroup,
  play,
  playGroup,
  ready,
  startGroup,
  startIt,
  startRound,
} from './helpers.ts';

let db: DuelDatabase;
beforeAll(async () => {
  db = await createDuelDatabase();
}, 30_000);
afterAll(() => db.close());

const get = async (player: string, id: string) =>
  groupOf(await db.call(player, 'duel_get_match', { match_id: id }));
const current = (player: string) => db.call(player, 'duel_current');
const leave = (player: string, id: string) => db.call(player, 'duel_leave', { match_id: id });
const again = (player: string, id: string) => db.call(player, 'duel_play_again', { match_id: id });
const solve = async (player: string, id: string) =>
  playGroup(db, player, id, await db.currentWord(id));
async function runOut(player: string, id: string) {
  let reply: DuelReply = { match: null };
  for (const word of missesFor(await db.currentWord(id))) {
    reply = await playGroup(db, player, id, word);
  }
  return reply;
}
/** Makes the open round's word a known one. */
const setWord = (id: string, word: string) =>
  db.sql.query('update duel.rounds set answer = $2 where match_id = $1 and ended_at is null', [
    id,
    word,
  ]);
/** From the end of one round to the start of the next. */
const toNextRound = (group: Group) => passGroup(db, group, 11_100);
/** Lets the open round run out of time. */
async function timeUp(group: Group) {
  const open = (await get(group.guests[0], group.id)).rounds.length;
  const isOpen = async () => {
    const { rounds } = await get(group.guests[0], group.id);
    return rounds.length === open && rounds[open - 1].endedAt === null;
  };
  while (await isOpen()) await passGroup(db, group, 10_000);
}
async function finishMatch(group: Group) {
  while ((await get(group.guests[0], group.id)).status === 'playing') {
    await timeUp(group);
    await toNextRound(group);
  }
}
const scores = async (player: string, id: string) =>
  (await get(player, id)).players.map(({ score }) => score);
const places = async (player: string, id: string) =>
  (await get(player, id)).players.map(({ place }) => place);

describe('starting', () => {
  test('only the host can start', async () => {
    const { id, guests } = await fillGroup(db, 3);
    await getReady(db, { id, guests });
    expect(await startIt(db, guests[1], id)).toMatchObject({
      problem: 'not-host',
      group: { status: 'waiting' },
    });
  });

  test('the host has to be ready too', async () => {
    const { id, guests } = await fillGroup(db, 3);
    await getReady(db, { id, guests: guests.slice(1) });
    expect(await startIt(db, guests[0], id)).toMatchObject({
      problem: 'not-ready',
      group: { status: 'waiting' },
    });
  });

  test('a match needs someone else who is ready and here', async () => {
    const { id, guests } = await fillGroup(db, 3);
    const notEnough = { problem: 'not-enough-players', group: { status: 'waiting' } };
    await ready(db, guests[0], id);
    expect(await startIt(db, guests[0], id)).toMatchObject(notEnough);
    await ready(db, guests[1], id);
    await passGroup(db, { id, guests: [guests[0]] }, 21_000);
    expect(await startIt(db, guests[0], id)).toMatchObject(notEnough);
    await heartbeat(db, guests[1], id);
    // The third is away, never got ready, and still counts.
    expect(groupOf(await startIt(db, guests[0], id)).players).toHaveLength(3);
  });

  test('someone who was not ready can still play', async () => {
    const { id, guests } = await fillGroup(db, 3);
    await getReady(db, { id, guests: guests.slice(0, 2) });
    groupOf(await startIt(db, guests[0], id));
    await passGroup(db, { id, guests }, 3_000);
    expect(groupOf(await solve(guests[2], id)).rounds[0].myPoints).toBe(130);
  });

  test('three start at once', async () => {
    const { id, code, guests } = await fillGroup(db, 3);
    await getReady(db, { id, guests });
    const view = groupOf(await startIt(db, guests[0], id));
    expect(view).toMatchObject({ status: 'playing', code: null });
    expect(view.rounds).toHaveLength(1);
    const [round] = view.rounds;
    expect(round.startsAt - view.serverNow).toBeGreaterThan(2_800);
    expect(round.startsAt - view.serverNow).toBeLessThanOrEqual(3_000);
    expect(round.boards).toEqual([
      { seat: 2, colors: [], points: null, place: null },
      { seat: 3, colors: [], points: null, place: null },
    ]);
    // Four more rounds of three minutes, with eight seconds and a countdown before each.
    expect(view.lastsUntil).toBe(round.endsAt + 4 * 191_000);
    expect(await joinGroup(db, guest(), code)).toEqual({ match: null, problem: 'started' });
    expect((await startIt(db, guests[0], id)).problem).toBe('started');
  });

  test.each([0, 1])('two players get a duel at once, after %i others left', async (others) => {
    const room = await fillGroup(db, 2 + others);
    if (others) await leave(room.guests[0], room.id);
    const [host, friend] = room.guests.slice(others);
    await getReady(db, { id: room.id, guests: [host, friend] });
    const duel = matchOf(await startIt(db, host, room.id));
    // Both typed READY in the room, so there is no second check.
    expect(duel).toMatchObject({ id: room.id, status: 'playing', readyBy: null });
    expect(duel.rounds).toHaveLength(1);
    expect(duel.rounds[0].startsAt - duel.serverNow).toBeGreaterThan(2_800);
    expect([duel.me.name, duel.them?.name]).toEqual([`Player${1 + others}`, `Player${2 + others}`]);
    expect(matchOf(await current(friend))).toMatchObject({
      id: room.id,
      status: 'playing',
      me: { name: `Player${2 + others}` },
    });
    expect((await joinGroup(db, guest(), room.code)).problem).toBe('started');
    const match = { id: room.id, alex: host, maya: friend };
    await pass(db, match, 3_000);
    const solved = matchOf(await play(db, host, room.id, await db.currentWord(room.id)));
    expect(solved.me.score).toBe(1);
  });
});

describe('a round', () => {
  test('gives more points for fewer guesses, and 10 more for being first', async () => {
    const group = await startGroup(db, 8);
    const { id, guests } = group;
    const word = await db.currentWord(id);
    const [first] = groupOf(await solve(guests[0], id)).rounds;
    expect([first.myPlace, first.myPoints]).toEqual([1, 130]);

    const won: number[] = [];
    for (let misses = 0; misses < 6; misses++) {
      const player = guests[misses + 1];
      for (const miss of missesFor(word).slice(0, misses)) await playGroup(db, player, id, miss);
      const [{ myPoints, myPlace }] = groupOf(await solve(player, id)).rounds;
      expect(myPlace).toBe(misses + 2);
      won.push(myPoints ?? 0);
    }
    expect(won).toEqual([120, 100, 80, 65, 50, 35]);
    // Being first never makes up for a guess, and letters alone never for the word.
    for (const [at, points] of won.slice(1).entries()) expect(points + 10).toBeLessThan(won[at]);
    expect(won[5]).toBeGreaterThan(25);
    expect((await get(guests[7], id)).rounds[0]).toMatchObject({ myPoints: null, myPlace: null });
  });

  test('gives points for letters once it ends, to those who did not solve the word', async () => {
    const group = await startGroup(db, 3);
    const { id, guests } = group;
    await setWord(id, 'crane');
    // C and R in the right spot, then E in the wrong one.
    await playGroup(db, guests[0], id, 'crimp');
    await playGroup(db, guests[0], id, 'moist');
    await playGroup(db, guests[0], id, 'weigh');
    const pointsIn = ({ rounds: [round] }: GroupView) => [
      round.myPoints,
      ...round.boards.map(({ points }) => points),
    ];
    // Before that, they could tell which letters someone has.
    expect(pointsIn(await get(guests[0], id))).toEqual([null, null, null]);
    expect(pointsIn(groupOf(await solve(guests[1], id)))).toEqual([130, null, null]);
    await timeUp(group);
    expect(pointsIn(await get(guests[0], id))).toEqual([12, 130, null]);
    expect((await get(guests[0], id)).rounds[0].myPlace).toBeNull();
    expect(await scores(guests[0], id)).toEqual([12, 130, 0]);
    expect(await places(guests[0], id)).toEqual([2, 1, 3]);
  });

  test('shows points at once, and adds them to the scores when it ends', async () => {
    const group = await startGroup(db, 4);
    const { id, guests } = group;
    const first = groupOf(await solve(guests[2], id));
    expect(first.rounds[0]).toMatchObject({ endedAt: null, word: null, myPoints: 130 });
    expect((await playGroup(db, guests[2], id, 'crane')).problem).toBe('no-guesses-left');
    await solve(guests[0], id);
    await solve(guests[3], id);
    const open = await get(guests[1], id);
    expect(open.rounds[0].boards.map(({ points }) => points)).toEqual([120, 130, 120]);
    expect(open.rounds[0].boards.map(({ place }) => place)).toEqual([2, 1, 3]);
    expect(open.rounds[0].boards[0].colors).toEqual(['22222']);
    expect(open.players.map(({ score, place }) => [score, place])).toEqual([
      [0, 0],
      [0, 0],
      [0, 0],
      [0, 0],
    ]);
    await timeUp(group);
    expect(await scores(guests[1], id)).toEqual([120, 0, 130, 120]);
    expect(await places(guests[1], id)).toEqual([2, 4, 1, 3]);
    expect((await get(guests[1], id)).rounds[0].myPoints).toBeNull();
  });

  test('ends when everyone here is done, and the next follows by itself', async () => {
    const group = await startGroup(db, 3);
    const { id, guests } = group;
    await solve(guests[0], id);
    const out = groupOf(await runOut(guests[1], id));
    // They could tell someone in the same room.
    expect(out.rounds[0]).toMatchObject({ endedAt: null, word: null });
    const over = groupOf(await solve(guests[2], id));
    expect(over.rounds).toHaveLength(2);
    const [round, next] = over.rounds;
    expect(round.word).toMatch(/^[a-z]{5}$/);
    expect(next.word).toBeNull();
    expect(next.startsAt - (round.endedAt ?? 0)).toBe(11_000);
    expect(over.timing.reveal).toBe(8_000);
    expect(over.players.map(({ score }) => score)).toEqual([130, expect.any(Number), 120]);
  });

  test('does not wait for someone who is away', async () => {
    const { id, guests } = await startGroup(db, 3);
    const here = { id, guests: guests.slice(0, 2) };
    await runOut(guests[0], id);
    await runOut(guests[1], id);
    await passGroup(db, here, 19_000);
    expect((await get(guests[0], id)).rounds[0].endedAt).toBeNull();
    await passGroup(db, here, 2_000);
    expect((await get(guests[0], id)).rounds[0].endedAt).not.toBeNull();
  });

  test('ends after 3 minutes if nobody solves it', async () => {
    const group = await startGroup(db, 3);
    const [round] = (await get(group.guests[0], group.id)).rounds;
    expect(round.endsAt - round.startsAt).toBe(180_000);
    await passGroup(db, group, 178_000);
    expect((await get(group.guests[0], group.id)).rounds).toHaveLength(1);
    await passGroup(db, group, 3_000);
    expect((await get(group.guests[0], group.id)).rounds).toHaveLength(2);
    expect(await scores(group.guests[0], group.id)).toEqual([0, 0, 0]);
  });

  test('gives the others 15 seconds after the first solves it', async () => {
    const group = await startGroup(db, 3);
    const { id, guests } = group;
    const before = groupOf(await solve(guests[1], id));
    const { endsAt } = before.rounds[0];
    expect((endsAt - before.serverNow) / 1000).toBeCloseTo(15, 0);
    expect(before.lastsUntil - endsAt).toBe(4 * (8_000 + 3_000 + 180_000));

    await passGroup(db, group, 10_000);
    // The second one doesn't give more time.
    expect(groupOf(await solve(guests[0], id)).rounds[0]).toMatchObject({ endsAt, myPoints: 120 });
    expect((await get(guests[2], id)).rounds).toHaveLength(1);
    await passGroup(db, group, 6_000);
    expect((await get(guests[2], id)).rounds).toHaveLength(2);
    expect(await scores(guests[2], id)).toEqual([120, 130, 0]);
  });

  test('never gets longer when someone solves it near the end', async () => {
    const group = await startGroup(db, 3);
    const { id, guests } = group;
    const { endsAt } = (await get(guests[0], id)).rounds[0];
    await passGroup(db, group, 170_000);
    expect(groupOf(await solve(guests[0], id)).rounds[0].endsAt).toBe(endsAt);
  });
});

describe('points for letters', () => {
  const pointsFor = async (answer: string, words: string[]) => {
    const { rows } = await db.sql.query<{ points: number }>(
      `select duel.letter_points($1::text[], array(
        select duel.score(w.word, $2) from unnest($1::text[]) with ordinality w(word, turn) order by w.turn
      )) as points`,
      [words, answer],
    );
    return rows[0].points;
  };

  test('are 5 for the right spot and 2 for the wrong one', async () => {
    expect(await pointsFor('crane', ['moist'])).toBe(0);
    expect(await pointsFor('crane', ['crimp'])).toBe(10);
    // A is right. R, E and C are in the word.
    expect(await pointsFor('crane', ['react'])).toBe(11);
  });

  test('count every letter of the word once, at its best', async () => {
    expect(await pointsFor('crane', ['crimp', 'crimp'])).toBe(10);
    expect(await pointsFor('crane', ['react', 'crimp'])).toBe(17);
    expect(await pointsFor('crane', ['crimp', 'react'])).toBe(17);
    // Every letter was right in one guess or the other.
    expect(await pointsFor('crane', ['crank', 'plane'])).toBe(25);
  });

  test('tell a letter that is in the word twice from one that was found twice', async () => {
    // One E and one L in the wrong spot, though the word has two of each.
    expect(await pointsFor('level', ['blaze'])).toBe(4);
    // Both of the Ls, and an E in the right spot.
    expect(await pointsFor('level', ['hello'])).toBe(9);
    expect(await pointsFor('level', ['blaze', 'hello'])).toBe(9);
    // The only E, first in the wrong spot, then in the right one. The A is in the wrong spot.
    expect(await pointsFor('crane', ['weigh', 'eagle'])).toBe(7);
  });
});

describe('the ranking', () => {
  test('is decided by five rounds', async () => {
    const group = await startGroup(db, 3);
    const { id, guests } = group;
    for (let round = 1; round <= 5; round++) {
      const view = await get(guests[0], id);
      expect(view.rounds).toHaveLength(round);
      expect(view.status).toBe('playing');
      for (const player of [guests[1], guests[0], guests[2]]) await solve(player, id);
      if (round < 5) await toNextRound(group);
    }
    const end = await get(guests[0], id);
    expect(end).toMatchObject({ status: 'finished', result: { reason: 'rounds' }, lastsUntil: 0 });
    expect(end.players.map(({ score }) => score)).toEqual([600, 650, 600]);
    expect(end.players.map(({ place }) => place)).toEqual([2, 1, 3]);
    expect(end.rounds).toHaveLength(5);
  });

  test('puts more solved words first when points are equal', async () => {
    const group = await startGroup(db, 3);
    const { id, guests } = group;
    const solveAfter = async (misses: number, player: string) => {
      const words = missesFor(await db.currentWord(id)).slice(0, misses);
      for (const miss of words) await playGroup(db, player, id, miss);
      await solve(player, id);
    };
    await solve(guests[2], id);
    await solveAfter(3, guests[0]);
    await solveAfter(5, guests[1]);
    await toNextRound(group);
    await setWord(id, 'crane');
    await solve(guests[2], id);
    await playGroup(db, guests[0], id, 'comfy');
    await solveAfter(5, guests[1]);
    await timeUp(group);
    // One needed four guesses and has 5 for a letter. The other needed six, twice.
    expect(await scores(guests[0], id)).toEqual([70, 70, 260]);
    expect(await places(guests[0], id)).toEqual([3, 2, 1]);
  });

  test('then puts less time first, then shares the place', async () => {
    const group = await startGroup(db, 4);
    const { id, guests } = group;
    await solve(guests[0], id);
    await passGroup(db, group, 5_000);
    await solve(guests[1], id);
    await timeUp(group);
    await toNextRound(group);
    await solve(guests[1], id);
    await passGroup(db, group, 10_000);
    await solve(guests[0], id);
    await timeUp(group);
    expect(await scores(guests[0], id)).toEqual([250, 250, 0, 0]);
    expect(await places(guests[0], id)).toEqual([2, 1, 3, 3]);
  });
});

describe('leaving a match', () => {
  test('drops the player to the bottom, and the match goes on', async () => {
    const group = await startGroup(db, 4);
    const { id, guests } = group;
    await solve(guests[0], id);
    await solve(guests[1], id);
    await solve(guests[2], id);
    // The last one who was still guessing leaves, which ends the round.
    expect(await leave(guests[3], id)).toEqual({ match: null });
    expect((await get(guests[1], id)).rounds).toHaveLength(2);
    expect(await leave(guests[0], id)).toEqual({ match: null });
    const view = await get(guests[1], id);
    expect(view.status).toBe('playing');
    expect(view.players.map(({ hasLeft }) => hasLeft)).toEqual([true, false, false, true]);
    expect(view.players.map(({ place }) => place)).toEqual([3, 1, 2, 4]);
    const left = { id, guests: guests.slice(1, 3) };
    await toNextRound(left);
    expect(groupOf(await solve(guests[1], id)).rounds[1].myPoints).toBe(130);
  });

  test('is final, and frees the player for another match', async () => {
    const { id, code, guests } = await fillGroup(db, 3);
    await getReady(db, { id, guests });
    groupOf(await startIt(db, guests[0], id));
    await leave(guests[2], id);
    await expect(get(guests[2], id)).rejects.toThrow('Not in this match');
    await expect(solve(guests[2], id)).rejects.toThrow('Not in this match');
    expect(await current(guests[2])).toEqual({ match: null });
    // Not even with the code.
    expect(await joinGroup(db, guests[2], code)).toEqual({ match: null, problem: 'started' });
    const other = await fillGroup(db, 1);
    expect((await joinGroup(db, guests[2], other.code)).problem).toBeUndefined();
  });

  test('by going home after the result changes no ranking', async () => {
    const group = await startGroup(db, 3);
    const { id, guests } = group;
    await solve(guests[0], id);
    await finishMatch(group);
    expect(await places(guests[1], id)).toEqual([1, 2, 2]);
    await leave(guests[0], id);
    const view = await get(guests[1], id);
    expect(view.players.map(({ place }) => place)).toEqual([1, 2, 2]);
    expect(view.players[0].hasLeft).toBe(false);
    expect(await current(guests[0])).toEqual({ match: null });
  });

  test('a player who was gone for two rounds can come back', async () => {
    const group = await startGroup(db, 3);
    const { id, guests } = group;
    await solve(guests[2], id);
    const here = { id, guests: guests.slice(0, 2) };
    await timeUp(here);
    await toNextRound(here);
    await timeUp(here);
    await toNextRound(here);
    expect(groupOf(await current(guests[2])).id).toBe(id);
    const back = groupOf(await heartbeat(db, guests[2], id));
    expect(back.players[2]).toMatchObject({ score: 130, place: 1, isAway: false, hasLeft: false });
    expect(groupOf(await solve(guests[2], id)).rounds.at(-1)?.myPoints).toBe(130);
  });
});

describe('the last player', () => {
  test('wins when the others left, with the points of the open round', async () => {
    const { id, guests } = await startGroup(db, 3);
    await solve(guests[0], id);
    await solve(guests[1], id);
    await leave(guests[0], id);
    await leave(guests[2], id);
    const end = await get(guests[1], id);
    expect(end).toMatchObject({ status: 'finished', result: { reason: 'left' } });
    expect(end.players.map(({ score }) => score)).toEqual([130, 120, 0]);
    expect(end.players.map(({ place }) => place)).toEqual([2, 1, 3]);
    expect(end.rounds[0].word).toMatch(/^[a-z]{5}$/);
  });

  test('wins when the others lost their connection, whatever the points', async () => {
    const { id, guests } = await startGroup(db, 3);
    await solve(guests[0], id);
    await passGroup(db, { id, guests: [guests[1]] }, 61_000);
    const end = await get(guests[1], id);
    expect(end).toMatchObject({ status: 'finished', result: { reason: 'disconnected' } });
    expect(end.players.map(({ place }) => place)).toEqual([2, 1, 3]);
    // The others can still see how it ended.
    expect(groupOf(await current(guests[0])).id).toBe(id);
  });

  test('wins even before the first round', async () => {
    const { id, guests } = await fillGroup(db, 3);
    await getReady(db, { id, guests });
    await startIt(db, guests[0], id);
    await leave(guests[0], id);
    await leave(guests[1], id);
    const end = await get(guests[2], id);
    expect(end).toMatchObject({ status: 'finished', rounds: [], result: { reason: 'left' } });
    expect(end.players[2].place).toBe(1);
  });

  test('is missing when everyone is gone', async () => {
    const { id, guests } = await startGroup(db, 3);
    await db.moveClock(61_000);
    await db.sql.query('select duel.sweep()');
    expect(groupOf(await current(guests[0]))).toMatchObject({
      id,
      status: 'finished',
      result: { reason: 'abandoned' },
    });
  });
});

describe('live messages', () => {
  async function hear(id: string, during: () => Promise<unknown>) {
    const heard: ChangeMessage[] = [];
    const stop = db.onChange((matchId, _, message) => matchId === id && heard.push(message));
    await during();
    stop();
    return heard;
  }

  test("a guess tells the others its colors, and that's all", async () => {
    const { id, guests } = await startGroup(db, 3);
    const { endsAt } = (await get(guests[0], id)).rounds[0];
    const heard = await hear(id, async () => {
      const word = missesFor(await db.currentWord(id))[0];
      await playGroup(db, guests[1], id, word);
      await solve(guests[1], id);
    });
    const [first, second] = heard;
    expect(heard).toHaveLength(2);
    const [round] = (await get(guests[1], id)).rounds;
    const { colors } = round.mine[0];
    expect(round.endsAt).toBeLessThan(endsAt);
    expect(first).toEqual({
      version: expect.any(Number),
      guess: { round: 1, seat: 2, turn: 1, colors, points: null, place: null, endsAt },
    });
    expect(second).toEqual({
      version: first.version + 1,
      // When the last call is over.
      guess: {
        round: 1,
        seat: 2,
        turn: 2,
        colors: '22222',
        points: 110,
        place: 1,
        endsAt: round.endsAt,
      },
    });
  });

  test('a guess that ends the round only says that something changed', async () => {
    const { id, guests } = await startGroup(db, 3);
    await solve(guests[0], id);
    await solve(guests[1], id);
    const heard = await hear(id, () => solve(guests[2], id));
    expect(heard).toEqual([{ version: (await get(guests[0], id)).version }]);
  });

  test('a guess in a duel only says that something changed', async () => {
    const { id, alex } = await startRound(db);
    const heard = await hear(id, () => play(db, alex, id, 'crane'));
    expect(heard).toEqual([{ version: expect.any(Number) }]);
  });

  test('replies during a match hold two rounds, and opening it holds all', async () => {
    const group = await startGroup(db, 3);
    const { id, guests } = group;
    for (let round = 1; round < 5; round++) {
      for (const player of guests) await solve(player, id);
      await toNextRound(group);
    }
    const numbers = (view: GroupView) => view.rounds.map(({ number }) => number);
    expect(numbers(groupOf(await heartbeat(db, guests[0], id)))).toEqual([4, 5]);
    expect(numbers(groupOf(await solve(guests[0], id)))).toEqual([4, 5]);
    expect(numbers(await get(guests[0], id))).toEqual([1, 2, 3, 4, 5]);
    expect(numbers(groupOf(await current(guests[0])))).toEqual([1, 2, 3, 4, 5]);
  });
});

describe('playing again', () => {
  async function finished(size = 3) {
    const group = await startGroup(db, size);
    await finishMatch(group);
    return group;
  }

  test('the first to press it opens a new room, and the next one joins it', async () => {
    const { id, guests } = await finished();
    const room = groupOf(await again(guests[1], id));
    expect(room).toMatchObject({ status: 'waiting', mySeat: 1, hostSeat: 1 });
    expect(room.id).not.toBe(id);
    expect(room.code).toMatch(/^[2-9BCDFGHJKMNPQRSTVWXZ]{5}$/);
    // Nobody else is moved, and the result stays for them, even after a reload.
    expect(room.players.map(({ name }) => name)).toEqual(['Player2']);
    expect(groupOf(await current(guests[0])).id).toBe(id);
    const joined = groupOf(await again(guests[0], id));
    expect(joined).toMatchObject({ id: room.id, mySeat: 2 });
    expect(groupOf(await again(guests[0], id)).players).toHaveLength(2);
    expect(groupOf(await current(guests[0])).id).toBe(room.id);
  });

  test('the host stays host, even when a friend was faster', async () => {
    const { id, guests } = await finished();
    const [host, maya, leo] = guests;
    const room = groupOf(await again(maya, id));
    // Someone has to look after the room until the host is there, who may have gone home.
    expect(groupOf(await again(leo, id)).hostSeat).toBe(1);
    expect(groupOf(await again(host, id))).toMatchObject({ mySeat: 3, hostSeat: 3 });
    expect(groupOf(await heartbeat(db, maya, room.id)).hostSeat).toBe(3);
    await getReady(db, { id: room.id, guests });
    expect((await startIt(db, maya, room.id)).problem).toBe('not-host');
    // And in the game after that.
    groupOf(await startIt(db, host, room.id));
    await finishMatch({ id: room.id, guests });
    await again(leo, room.id);
    expect(groupOf(await again(host, room.id))).toMatchObject({ mySeat: 2, hostSeat: 2 });
  });

  test('a friend stays host when the host went home', async () => {
    const { id, guests } = await finished();
    await leave(guests[0], id);
    const room = groupOf(await again(guests[1], id));
    expect(groupOf(await again(guests[2], id)).hostSeat).toBe(1);
    await getReady(db, { id: room.id, guests: guests.slice(1) });
    expect((await startIt(db, guests[1], room.id)).problem).toBeUndefined();
  });

  test('makes a new room if the first one has started', async () => {
    const { id, guests } = await finished(4);
    const room = groupOf(await again(guests[0], id));
    await again(guests[1], id);
    const { players } = groupOf(await again(guests[2], id));
    // A new room, a new READY.
    expect(players.map(({ isReady }) => isReady)).toEqual([false, false, false]);
    await getReady(db, { id: room.id, guests: guests.slice(0, 3) });
    await startIt(db, guests[0], room.id);
    const { group: next, problem } = await again(guests[3], id);
    expect(next).toMatchObject({ status: 'waiting', mySeat: 1, players: [{ name: 'Player4' }] });
    expect(next?.id).not.toBe(room.id);
    // Or they would wait there for friends who are playing.
    expect(problem).toBe('started');
  });

  test('says so when the others started a duel or filled the room', async () => {
    const { id, guests } = await finished();
    const room = groupOf(await again(guests[1], id));
    await again(guests[2], id);
    await getReady(db, { id: room.id, guests: guests.slice(1) });
    await startIt(db, guests[1], room.id);
    const late = await again(guests[0], id);
    expect([late.problem, late.group?.players.length]).toEqual(['started', 1]);

    const other = await finished();
    const { code } = groupOf(await again(other.guests[1], other.id));
    for (let i = 2; i <= 10; i++) groupOf(await joinGroup(db, guest(), code, `Extra${i}`));
    const full = await again(other.guests[0], other.id);
    expect([full.problem, full.group?.players.length]).toEqual(['room-full', 1]);
  });

  test('gives someone the host removed a room of their own', async () => {
    const { id, guests } = await finished();
    const room = groupOf(await again(guests[0], id));
    await again(guests[1], id);
    await db.call(guests[0], 'duel_remove_player', {
      match_id: room.id,
      seat: 2,
      player_name: 'Player2',
    });
    expect(groupOf(await again(guests[1], id)).id).not.toBe(room.id);
    // The others still find each other.
    expect(groupOf(await again(guests[2], id)).id).toBe(room.id);
  });

  test('keeps names as they were typed', async () => {
    const [alex, other, third] = [guest(), guest(), guest()];
    const { id, code } = groupOf(await createGroup(db, alex, 'Alex'));
    await joinGroup(db, other, code, 'Alex');
    await joinGroup(db, third, code, 'Leo');
    await getReady(db, { id, guests: [alex, other, third] });
    await startIt(db, alex, id);
    await finishMatch({ id, guests: [alex, other, third] });
    expect(groupOf(await again(other, id)).players[0].name).toBe('Alex');
    expect(groupOf(await again(alex, id)).players[1].name).toBe('Alex 2');
  });

  test('does nothing while the match is being played', async () => {
    const { id, guests } = await startGroup(db, 3);
    expect((await again(guests[0], id)).group).toMatchObject({ id, status: 'playing' });
  });
});
