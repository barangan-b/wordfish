import { readFileSync } from 'node:fs';
import { PGlite, type Transaction } from '@electric-sql/pglite';
import allowed from '../../src/data/allowed_guesses.json' with { type: 'json' };
import answers from '../../src/data/answers.json' with { type: 'json' };
import listVersion from '../../src/data/version.json' with { type: 'json' };
import type { ChangeMessage, DuelReply } from '../../src/duel/types.ts';

/** Columns of `duel.settings`. Lengths of time are Postgres intervals, such as '3s'. */
export type DuelSettings = Record<
  | 'countdown'
  | 'round_length'
  | 'reveal'
  | 'heartbeat'
  | 'away_after'
  | 'gone_after'
  | 'ready_for'
  | 'ready_within'
  | 'code_expires'
  | 'keep_for'
  | 'guests_for'
  | 'result_for'
  | 'group_reveal'
  | 'last_call'
  | 'seat_for',
  string
> &
  Record<'target_points' | 'max_rounds' | 'max_players' | 'group_rounds', number>;

export interface DuelDatabase {
  /** Calls a function the way a signed-in guest would, or a stranger when `guest` is null. */
  call(guest: string | null, name: string, args?: Record<string, unknown>): Promise<DuelReply>;
  /** Hears every live message. Returns a function that stops listening. */
  onChange(listener: ChangeListener): () => void;
  /** Moves the server's clock forward. */
  moveClock(ms: number): Promise<void>;
  /** The secret word of the newest round, for tests. */
  currentWord(matchId: string): Promise<string>;
  /** Runs SQL as the given role, for tests of what each role may do. */
  as<T>(role: Role, guest: string | null, run: (tx: Transaction) => Promise<T>): Promise<T>;
  sql: PGlite;
  close(): Promise<void>;
}

type ChangeListener = (matchId: string, version: number, message: ChangeMessage) => void;

type Role = 'anon' | 'authenticated';

const readSql = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const IDENTIFIER = /^[a-z_]+$/;

/** Lets tests move time. The real schema reads the server's own clock. */
const MOVABLE_CLOCK = `
  create table duel.clock_offset (ms bigint not null);
  insert into duel.clock_offset values (0);
  create or replace function duel.clock() returns timestamptz
  language sql volatile set search_path = ''
  as $$ select clock_timestamp() + (select ms from duel.clock_offset) * interval '1 ms' $$;
`;

/** Runs SQL files, given from the `supabase` folder, on top of the stand-ins for Supabase itself. */
export async function loadSchema(sql: PGlite, paths: string[]): Promise<void> {
  for (const path of ['local/stand-ins.sql', ...paths]) await sql.exec(readSql(path));
}

/** Starts a private Postgres in memory with the duel rules and word lists loaded. */
export async function createDuelDatabase(
  options: { settings?: Partial<DuelSettings> } = {},
): Promise<DuelDatabase> {
  const sql = new PGlite();
  await loadSchema(sql, ['schemas/duels.sql']);
  await sql.exec(MOVABLE_CLOCK);
  await sql.query(
    'insert into duel.words select word, word = any($2) from unnest($1::text[]) as word',
    [allowed, answers],
  );
  await sql.query('update duel.settings set list_version = $1', [listVersion]);
  for (const [column, value] of Object.entries(options.settings ?? {})) {
    if (!IDENTIFIER.test(column)) throw new Error(`Bad setting ${column}`);
    await sql.query(`update duel.settings set ${column} = $1`, [value]);
  }

  const listeners = new Set<ChangeListener>();
  await sql.listen('realtime', (message) => {
    const { topic, payload } = JSON.parse(message);
    for (const listener of listeners) {
      listener(topic.replace('duel:', ''), payload.version, payload);
    }
  });

  const as: DuelDatabase['as'] = (role, guest, run) =>
    sql.transaction(async (tx) => {
      await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [guest ?? '']);
      await tx.exec(`set local role ${role}`);
      return run(tx);
    });

  return {
    sql,
    as,
    async call(guest, name, args = {}) {
      const names = Object.keys(args);
      if (![name, ...names].every((part) => IDENTIFIER.test(part))) throw new Error('Bad call');
      const list = names.map((arg, i) => `${arg} => $${i + 1}`).join(', ');
      return as(guest ? 'authenticated' : 'anon', guest, async (tx) => {
        const { rows } = await tx.query<{ reply: DuelReply }>(
          `select public.${name}(${list}) as reply`,
          Object.values(args),
        );
        return rows[0].reply;
      });
    },
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async moveClock(ms) {
      await sql.query('update duel.clock_offset set ms = ms + $1', [ms]);
    },
    async currentWord(matchId) {
      const { rows } = await sql.query<{ answer: string }>(
        'select answer from duel.rounds where match_id = $1 order by number desc limit 1',
        [matchId],
      );
      return rows[0].answer;
    },
    close: () => sql.close(),
  };
}
