import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { createDuelDatabase, type DuelDatabase } from '../local/database.ts';
import { guest } from './helpers.ts';

let db: DuelDatabase;
beforeAll(async () => {
  db = await createDuelDatabase();
}, 30_000);
afterAll(() => db.close());
beforeEach(() => db.sql.exec('delete from auth.users'));

interface User {
  /** Days ago. */
  made: number;
  signedIn?: number;
  /** When each session was last renewed, in days ago. */
  renewed?: number[];
  isAnonymous?: boolean;
}

/** Adds a user, and tells whether the clean-up keeps them. */
async function isKept({ made, signedIn = made, renewed = [], isAnonymous = true }: User) {
  const id = guest();
  await db.sql.query(
    `insert into auth.users values
       ($1, $2, now() - $3 * interval '1 day', now() - $4 * interval '1 day')`,
    [id, isAnonymous, made, signedIn],
  );
  for (const days of renewed) {
    await db.sql.query(
      `insert into auth.sessions values
         ($1, now() - $2 * interval '1 day', now() - $2 * interval '1 day',
          (now() - $3 * interval '1 day') at time zone 'utc')`,
      [id, made, days],
    );
  }
  await db.sql.exec('select duel.forget_guests()');
  const { rows } = await db.sql.query('select 1 from auth.users where id = $1', [id]);
  return rows.length === 1;
}

test('guests unused for 30 days are deleted', async () => {
  expect(await isKept({ made: 31 })).toBe(false);
  expect(await isKept({ made: 60, renewed: [31] })).toBe(false);
  expect(await isKept({ made: 60, renewed: [45, 31] })).toBe(false);
});

test('guests who were here lately are kept', async () => {
  expect(await isKept({ made: 29 })).toBe(true);
  expect(await isKept({ made: 60, renewed: [1] })).toBe(true);
  expect(await isKept({ made: 60, renewed: [45, 1] })).toBe(true);
  expect(await isKept({ made: 60, signedIn: 2 })).toBe(true);
});

test('people with a real account are never deleted', async () => {
  expect(await isKept({ made: 400, isAnonymous: false })).toBe(true);
});

test('players cannot run the clean-up', async () => {
  const attempt = db.as('authenticated', guest(), (tx) => tx.exec('select duel.forget_guests()'));
  await expect(attempt).rejects.toThrow('permission denied');
});
