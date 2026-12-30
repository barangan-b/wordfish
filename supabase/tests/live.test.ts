import { afterAll, beforeAll, expect, test } from 'vitest';
import { createDuelDatabase, type DuelDatabase } from '../local/database.ts';
import { guest, startMatch } from './helpers.ts';

let db: DuelDatabase;
beforeAll(async () => {
  db = await createDuelDatabase();
  // Supabase tries out whether someone may listen with a message like this one.
  await db.sql.exec(
    "insert into realtime.messages (topic, extension, private) values ('any', 'broadcast', true)",
  );
}, 30_000);
afterAll(() => db.close());

/** How many messages someone may read while joining a topic. None means they can't listen. */
const heard = (role: 'anon' | 'authenticated', player: string | null, topic: string) =>
  db.as(role, player, async (tx) => {
    await tx.query("select set_config('realtime.topic', $1, true)", [topic]);
    const { rows } = await tx.query<{ count: number }>(
      'select count(*)::int as count from realtime.messages',
    );
    return rows[0].count;
  });

test('only the two players can listen to their match', async () => {
  const { alex, maya, id } = await startMatch(db);
  const other = await startMatch(db);
  const topic = `duel:${id}`;
  expect(await heard('authenticated', alex, topic)).toBe(1);
  expect(await heard('authenticated', maya, topic)).toBe(1);
  expect(await heard('authenticated', guest(), topic)).toBe(0);
  expect(await heard('authenticated', other.alex, topic)).toBe(0);
  expect(await heard('anon', null, topic)).toBe(0);
});

test('a topic that is not a match is closed to everyone, without an error', async () => {
  const { alex, id } = await startMatch(db);
  for (const topic of ['', 'duel:', 'duel:x', 'room-1', id, `duel:${id}x`]) {
    expect(await heard('authenticated', alex, topic), topic).toBe(0);
  }
});

test('nobody can send, not even a player', async () => {
  const { alex, id } = await startMatch(db);
  for (const player of [alex, guest()]) {
    const attempt = db.as('authenticated', player, async (tx) => {
      await tx.query("select set_config('realtime.topic', $1, true)", [`duel:${id}`]);
      return tx.query(
        "insert into realtime.messages (topic, extension, private) values ($1, 'broadcast', true)",
        [`duel:${id}`],
      );
    });
    await expect(attempt).rejects.toThrow('row-level security');
  }
});
