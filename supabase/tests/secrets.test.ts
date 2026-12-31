import { afterAll, beforeAll, expect, test } from 'vitest';
import type { DuelReply } from '../../src/duel/types.ts';
import { createDuelDatabase, type DuelDatabase } from '../local/database.ts';
import { heartbeat, missesFor, pass, play, startMatch, startPublicMatch } from './helpers.ts';

let db: DuelDatabase;
beforeAll(async () => {
  db = await createDuelDatabase();
}, 30_000);
afterAll(() => db.close());

/** Every piece of text in a reply that could hold a word. Leaves out field names, and what spells
    words by chance: names, random IDs and fixed problem codes such as "round-over". */
function textsIn(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (typeof value !== 'object' || value === null) return [];
  return Object.entries(value)
    .filter(([name]) => !['id', 'nextMatchId', 'problem', 'name'].includes(name))
    .flatMap(([, inner]) => textsIn(inner));
}

/** Fails if a reply gives away anything about a round that hasn't ended. */
function expectNoSecrets(reply: DuelReply, answer: string) {
  const open = reply.match?.rounds.filter(({ endedAt }) => endedAt === null) ?? [];
  for (const round of open) {
    expect(round.word).toBeNull();
    expect(round.theirs.map(({ word }) => word)).toEqual(round.theirs.map(() => null));
  }
  // Earlier rounds may hold the same word as a guess, which gives nothing away.
  const rest = { ...reply, match: reply.match && { ...reply.match, rounds: open } };
  // Whole words, because "round" is also part of a reason like "rounds".
  for (const text of textsIn(rest))
    expect(text.toLowerCase().split(/[^a-z]+/)).not.toContain(answer);
}

test('nothing sent to a player gives away an open round', async () => {
  const messages: string[] = [];
  const stop = await db.sql.listen('realtime', (message) => messages.push(message));
  let checked = 0;
  for (let game = 0; game < 20; game++) {
    const start = game % 4 < 2 ? startMatch : startPublicMatch;
    const match = await start(db, game % 2 === 1);
    const players = [match.alex, match.maya];
    for (let step = 0; step < 25; step++) {
      const { rows } = await db.sql.query<{ status: string }>(
        'select status from duel.matches where id = $1',
        [match.id],
      );
      if (rows[0].status === 'finished') break;
      const player = players[Math.floor(Math.random() * 2)];
      const answer = await db.currentWord(match.id);
      const roll = Math.random();
      const word = roll < 0.2 ? answer : missesFor(answer)[Math.floor(Math.random() * 6)];
      const reply = await play(db, player, match.id, word);
      const next = await db.currentWord(match.id);
      if (roll > 0.8) await pass(db, match, 9_000);
      const replies = [
        reply,
        ...(await Promise.all(players.map((p) => heartbeat(db, p, match.id)))),
      ];
      for (const each of replies) expectNoSecrets(each, next);
      checked += replies.length;
    }
  }
  await stop();
  expect(checked).toBeGreaterThan(500);
  expect(messages.length).toBeGreaterThan(100);
  for (const message of messages) {
    expect(JSON.parse(message)).toEqual({
      topic: expect.stringMatching(/^duel:[0-9a-f-]{36}$/),
      payload: { version: expect.any(Number) },
    });
  }
}, 60_000);
