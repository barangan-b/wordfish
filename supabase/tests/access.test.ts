import { afterAll, beforeAll, expect, test } from 'vitest';
import { createDuelDatabase, type DuelDatabase } from '../local/database.ts';
import { guest, startMatch } from './helpers.ts';

interface SqlFunction {
  name: string;
  /** Argument types, in order. */
  types: string[];
  isDefiner: boolean;
  config: string[] | null;
}

let db: DuelDatabase;
let publicFunctions: SqlFunction[];
let privateFunctions: SqlFunction[];

async function functionsIn(schema: string): Promise<SqlFunction[]> {
  const { rows } = await db.sql.query<SqlFunction>(
    `select proname as name, prosecdef as "isDefiner", proconfig as config,
       array(select format_type(t, null) from unnest(proargtypes) as t) as types
     from pg_proc where pronamespace = $1::regnamespace order by proname`,
    [schema],
  );
  return rows;
}

beforeAll(async () => {
  db = await createDuelDatabase();
  publicFunctions = (await functionsIn('public')).filter(({ name }) => name.startsWith('duel_'));
  privateFunctions = await functionsIn('duel');
}, 30_000);
afterAll(() => db.close());

/** Calls a function with a null for every argument, except the match. */
const callWith = (schema: string, { name, types }: SqlFunction, matchId: string | null) => {
  const args = types.map((type, i) =>
    type === 'uuid' && i === 0 && matchId ? `'${matchId}'::uuid` : `null::${type}`,
  );
  return `select ${schema}.${name}(${args.join(', ')})`;
};

test('there is something to check', () => {
  expect(publicFunctions.length).toBeGreaterThanOrEqual(4);
});

test('someone not signed in is refused by every function', async () => {
  for (const fn of publicFunctions) {
    const attempt = db.as('anon', null, (tx) => tx.query(callWith('public', fn, null)));
    await expect(attempt, fn.name).rejects.toThrow('permission denied');
  }
});

test('a signed-in request without a guest ID is refused by every function', async () => {
  const { id } = await startMatch(db);
  for (const fn of publicFunctions) {
    const attempt = db.as('authenticated', null, (tx) => tx.query(callWith('public', fn, id)));
    await expect(attempt, fn.name).rejects.toThrow('Not signed in');
  }
});

test('a guest outside the match is refused by every function that takes one', async () => {
  const { id } = await startMatch(db);
  const matchFunctions = publicFunctions.filter(({ types }) => types[0] === 'uuid');
  expect(matchFunctions.length).toBeGreaterThan(0);
  for (const fn of matchFunctions) {
    const attempt = db.as('authenticated', guest(), (tx) => tx.query(callWith('public', fn, id)));
    await expect(attempt, fn.name).rejects.toThrow('Not in this match');
  }
});

test('a guest cannot touch any table', async () => {
  const { rows } = await db.sql.query<{ name: string; rls: boolean }>(
    `select relname as name, relrowsecurity as rls from pg_class
     where relnamespace = 'duel'::regnamespace and relkind = 'r' and relname <> 'clock_offset'`,
  );
  expect(rows.length).toBe(6);
  for (const { name, rls } of rows) {
    expect(rls, `${name} has row level security`).toBe(true);
    const attempt = db.as('authenticated', guest(), (tx) => tx.query(`select * from duel.${name}`));
    await expect(attempt, name).rejects.toThrow('permission denied');
  }
});

test('a guest can only reach the inner functions that the public ones call', async () => {
  const { rows } = await db.sql.query<{ name: string }>(
    `select proname as name from pg_proc where pronamespace = 'duel'::regnamespace
     and has_function_privilege('authenticated', oid, 'execute')`,
  );
  const reachable = rows.map(({ name }) => name).sort();
  const wrapped = publicFunctions.map(({ name }) => name.replace('duel_', ''));
  expect(reachable).toEqual([...wrapped, 'is_member'].sort());
});

test('only the two players count as members, who may hear live messages', async () => {
  const { alex, maya, id } = await startMatch(db);
  const isMember = (player: string) =>
    db.as('authenticated', player, async (tx) => {
      const { rows } = await tx.query<{ yes: boolean }>('select duel.is_member($1) as yes', [id]);
      return rows[0].yes;
    });
  expect([await isMember(alex), await isMember(maya), await isMember(guest())]).toEqual([
    true,
    true,
    false,
  ]);
});

test('every function pins its search path, and public ones run as the caller', () => {
  for (const fn of [...publicFunctions, ...privateFunctions]) {
    expect(fn.config, fn.name).toContain('search_path=""');
  }
  expect(publicFunctions.filter(({ isDefiner }) => isDefiner)).toEqual([]);
});
