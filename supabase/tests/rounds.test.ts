import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createDuelDatabase, type DuelDatabase } from '../local/database.ts';
import {
  heartbeat,
  type Match,
  matchOf,
  missesFor,
  pass,
  play,
  startMatch,
  startRound,
  submit,
} from './helpers.ts';

let db: DuelDatabase;
beforeAll(async () => {
  db = await createDuelDatabase();
}, 30_000);
afterAll(() => db.close());

const see = async (player: string, id: string) =>
  matchOf(await db.call(player, 'duel_get_match', { match_id: id }));

/** Wins the newest round for a player, then waits for the next one to begin. */
async function winRound(match: Match, player: string) {
  const reply = await play(db, player, match.id, await db.currentWord(match.id));
  if (matchOf(reply).status === 'playing') await pass(db, match, 8_000);
  return matchOf(reply);
}

describe('a round', () => {
  test('starts three seconds after the friend joins and lasts three minutes', async () => {
    const { alex, id } = await startMatch(db);
    const { rounds, serverNow } = await see(alex, id);
    expect(rounds).toHaveLength(1);
    const [round] = rounds;
    expect(round).toMatchObject({ number: 1, endedAt: null, word: null, mine: [], theirs: [] });
    expect(round.startsAt - serverNow).toBeGreaterThan(2_500);
    expect(round.startsAt - serverNow).toBeLessThanOrEqual(3_000);
    expect(round.endsAt - round.startsAt).toBe(180_000);
  });

  test('shows a guess to both, with letters only for the player who made it', async () => {
    const { alex, maya, id } = await startRound(db);
    const [word] = missesFor(await db.currentWord(id));
    const mine = matchOf(await play(db, alex, id, word.toUpperCase())).rounds[0].mine;
    expect(mine).toEqual([{ word, colors: expect.stringMatching(/^[012]{5}$/) }]);
    expect((await see(maya, id)).rounds[0].theirs).toEqual([
      { word: null, colors: mine[0].colors },
    ]);
  });

  test('gives the first solve a point, reveals the word and starts the next round', async () => {
    const { alex, maya, id } = await startRound(db);
    const word = await db.currentWord(id);
    const mine = matchOf(await play(db, alex, id, word));
    const theirs = await see(maya, id);
    expect([mine.me.score, mine.them?.score]).toEqual([1, 0]);
    expect([theirs.me.score, theirs.them?.score]).toEqual([0, 1]);
    expect(mine.rounds[0]).toMatchObject({ winner: 'me', word });
    expect(theirs.rounds[0]).toMatchObject({ winner: 'them', word });
    expect(theirs.rounds[0].theirs).toEqual([{ word, colors: '22222' }]);
    const [first, second] = mine.rounds;
    expect(second).toMatchObject({ number: 2, endedAt: null, word: null });
    expect(second.startsAt - (first.endedAt ?? 0)).toBe(8_000);
  });

  test('gives nothing for a solve that arrives second', async () => {
    const { alex, maya, id } = await startRound(db);
    const word = await db.currentWord(id);
    await submit(db, alex, id, 1, 1, word);
    const late = await submit(db, maya, id, 1, 1, word);
    expect(late.problem).toBe('round-over');
    expect(late.match?.me.score).toBe(0);
    expect(late.match?.rounds[0].mine).toEqual([]);
  });

  test('goes to the other player when one runs out of guesses', async () => {
    const { alex, maya, id } = await startRound(db);
    const misses = missesFor(await db.currentWord(id));
    // Being close to running out changes nothing yet.
    for (const word of misses.slice(0, 5)) {
      await play(db, alex, id, word);
      await play(db, maya, id, word);
    }
    expect((await see(alex, id)).rounds[0]).toMatchObject({ endedAt: null, word: null });

    const last = matchOf(await submit(db, alex, id, 1, 6, misses[5]));
    expect(last.rounds[0]).toMatchObject({ winner: 'them', word: expect.any(String) });
    expect(last.rounds).toHaveLength(2);
    expect([last.me.score, last.them?.score]).toEqual([0, 1]);
    expect((await see(maya, id)).rounds[0].winner).toBe('me');
    expect((await submit(db, maya, id, 1, 6, misses[5])).problem).toBe('round-over');
    // Sent again after a lost reply, it doesn't give a second point.
    const again = await submit(db, alex, id, 1, 6, misses[5]);
    expect([again.problem, again.match?.them?.score]).toEqual([undefined, 1]);
  });

  test('is still won with a solve on the last guess', async () => {
    const { alex, id } = await startRound(db);
    const answer = await db.currentWord(id);
    for (const word of missesFor(answer).slice(0, 5)) await play(db, alex, id, word);
    const solved = matchOf(await play(db, alex, id, answer));
    expect(solved.rounds[0].winner).toBe('me');
    expect([solved.me.score, solved.them?.score]).toEqual([1, 0]);
  });

  test('ends without a winner after three minutes, and not before', async () => {
    const match = await startRound(db);
    await pass(db, match, 178_000);
    expect((await see(match.alex, match.id)).rounds[0].endedAt).toBeNull();
    await pass(db, match, 3_000);
    const { rounds } = await see(match.alex, match.id);
    expect(rounds[0]).toMatchObject({ winner: null, word: expect.any(String) });
    expect(rounds).toHaveLength(2);
  });

  test('refuses a solve sent after time ran out, even if nobody noticed yet', async () => {
    const match = await startRound(db);
    await pass(db, match, 175_000);
    const word = await db.currentWord(match.id);
    await db.moveClock(6_000);
    expect((await submit(db, match.alex, match.id, 1, 1, word)).problem).toBe('round-over');
    expect((await see(match.alex, match.id)).me.score).toBe(0);
  });
});

describe('a refused guess', () => {
  test('before the round starts', async () => {
    const { alex, id } = await startMatch(db);
    expect((await submit(db, alex, id, 1, 1, 'crane')).problem).toBe('not-started');
    expect((await submit(db, alex, id, 2, 1, 'crane')).problem).toBe('not-started');
  });

  test.each(['zzzzz', 'cran', '', 'crane!'])('that is not a word: %j', async (word) => {
    const { alex, id } = await startRound(db);
    const reply = await play(db, alex, id, word);
    expect(reply.problem).toBe('not-a-word');
    expect(reply.match?.rounds[0].mine).toEqual([]);
  });

  test('for the wrong turn', async () => {
    const { alex, id } = await startRound(db);
    const [first, second] = missesFor(await db.currentWord(id));
    expect((await submit(db, alex, id, 1, 2, first)).problem).toBe('wrong-turn');
    await submit(db, alex, id, 1, 1, first);
    expect((await submit(db, alex, id, 1, 1, second)).problem).toBe('wrong-turn');
    expect((await see(alex, id)).rounds[0].mine).toHaveLength(1);
  });

  test('that ignores a clue, in Hard matches only', async () => {
    for (const isHard of [true, false]) {
      const { alex, id } = await startRound(db, isHard);
      const answer = await db.currentWord(id);
      // Shares a first letter with the answer, then drops it.
      const { rows } = await db.sql.query<{ word: string }>(
        `select word from duel.words where left(word, 1) = left($1, 1) and word <> $1 limit 1`,
        [answer],
      );
      const { rows: others } = await db.sql.query<{ word: string }>(
        `select word from duel.words where left(word, 1) <> left($1, 1) limit 1`,
        [answer],
      );
      await play(db, alex, id, rows[0].word);
      const reply = await play(db, alex, id, others[0].word);
      expect(reply.problem).toBe(isHard ? 'breaks-hard-mode' : undefined);
      expect(reply.match?.rounds[0].mine).toHaveLength(isHard ? 1 : 2);
    }
  });
});

test('a guess that is sent twice counts once', async () => {
  const { alex, id } = await startRound(db);
  const word = await db.currentWord(id);
  const [miss] = missesFor(word);
  await submit(db, alex, id, 1, 1, miss);
  const again = await submit(db, alex, id, 1, 1, miss);
  expect(again.problem).toBeUndefined();
  expect(again.match?.rounds[0].mine).toHaveLength(1);

  // The solve ended the round, but sending it again is still not a mistake.
  await submit(db, alex, id, 1, 2, word);
  const solvedAgain = await submit(db, alex, id, 1, 2, word);
  expect(solvedAgain.problem).toBeUndefined();
  expect(solvedAgain.match?.me.score).toBe(1);
});

describe('a match', () => {
  test('goes to the first player with five points', async () => {
    const match = await startRound(db);
    for (const player of [match.maya, match.alex, match.alex, match.alex, match.alex]) {
      expect((await winRound(match, player)).status).toBe('playing');
    }
    const last = await winRound(match, match.alex);
    expect(last).toMatchObject({
      status: 'finished',
      me: { score: 5 },
      them: { score: 1 },
      result: { winner: 'me', reason: 'points' },
    });
    expect(last.rounds).toHaveLength(6);
    expect((await see(match.maya, match.id)).result).toEqual({ winner: 'them', reason: 'points' });
    expect((await play(db, match.maya, match.id, 'crane')).problem).toBe('round-over');
  });

  test('can be decided by the other player running out of guesses', async () => {
    const match = await startRound(db);
    await db.sql.query('update duel.players set score = 4 where match_id = $1', [match.id]);
    for (const word of missesFor(await db.currentWord(match.id))) {
      await play(db, match.alex, match.id, word);
    }
    expect(await see(match.maya, match.id)).toMatchObject({
      status: 'finished',
      me: { score: 5 },
      result: { winner: 'me', reason: 'points' },
    });
  });

  test.each([
    { wins: 1, winner: 'me' },
    { wins: 0, winner: null },
  ])(
    'ends after 15 rounds: $wins points gives $winner',
    async ({ wins, winner }) => {
      const match = await startRound(db);
      for (let round = 1; round <= 15; round++) {
        if (round <= wins) {
          await winRound(match, match.alex);
        } else {
          // Time runs out.
          await db.sql.query(
            'update duel.rounds set ends_at = duel.clock() where match_id = $1 and ended_at is null',
            [match.id],
          );
          await heartbeat(db, match.alex, match.id);
          if (round < 15) await pass(db, match, 8_000);
        }
      }
      const view = await see(match.alex, match.id);
      expect(view.result).toEqual({ winner, reason: 'rounds' });
      const words = view.rounds.map(({ word }) => word);
      expect(words).toHaveLength(15);
      expect(new Set(words).size).toBe(15);
    },
    30_000,
  );

  test('does nothing when a player checks in with time left', async () => {
    const { alex, id } = await startRound(db);
    const before = await see(alex, id);
    const after = matchOf(await heartbeat(db, alex, id));
    expect(after.version).toBe(before.version);
    expect(after.rounds).toEqual(before.rounds);
  });
});
