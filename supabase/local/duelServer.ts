import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Connect, Plugin } from 'vite';
import { createDuelDatabase, type DuelDatabase, type DuelSettings } from './database.ts';

const ROOT = '/duel-api/';
const MAX_BODY = 10_000;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const SWEEP_EVERY = 60_000;

/** Short times, so browser tests don't wait for a real countdown. */
const TEST_SETTINGS: Partial<DuelSettings> = {
  countdown: '300 ms',
  reveal: '1500 ms',
  heartbeat: '500 ms',
  away_after: '1500 ms',
  gone_after: '4 seconds',
  ready_for: '1 second',
  ready_within: '6 seconds',
  group_reveal: '3 seconds',
  // Longer than in a real match, because a slow computer plays several boards in it.
  last_call: '45 seconds',
  seat_for: '4 seconds',
};

/** Runs duels inside the Vite server, so two windows on this computer can play. */
export function duelServer({ isTest }: { isTest: boolean }): Plugin {
  async function start(server: {
    middlewares: Connect.Server;
    httpServer: { on(event: 'close', listener: () => void): unknown } | null;
  }) {
    const db = await createDuelDatabase({ settings: isTest ? TEST_SETTINGS : {} });
    // A hosted database would run this on a schedule.
    const sweep = setInterval(() => db.sql.query('select duel.sweep()'), SWEEP_EVERY);
    server.httpServer?.on('close', () => {
      clearInterval(sweep);
      db.close();
    });
    server.middlewares.use(createDuelHandler(db, { isTest }));
  }
  return { name: 'wordfish-duel-server', configureServer: start, configurePreviewServer: start };
}

/** Why a request was turned away, as an HTTP status. */
class Refusal extends Error {
  constructor(readonly status: number) {
    super(`Refused with ${status}`);
  }
}

/** Answers requests under /duel-api and passes on the rest. */
export function createDuelHandler(
  db: DuelDatabase,
  { isTest }: { isTest: boolean },
): Connect.NextHandleFunction {
  /** Open live connections of each match. */
  const listeners = new Map<string, Set<ServerResponse>>();
  db.onChange((matchId, _, message) => {
    const data = `data: ${JSON.stringify(message)}\n\n`;
    for (const listener of listeners.get(matchId) ?? []) listener.write(data);
  });

  const functions = db.sql
    .query<{ name: string }>(
      `select proname as name from pg_proc
       where pronamespace = 'public'::regnamespace and proname like 'duel\\_%'`,
    )
    .then(({ rows }) => new Set(rows.map(({ name }) => name)));

  async function call(name: string, request: IncomingMessage, response: ServerResponse) {
    if (request.method !== 'POST' || !(await functions).has(name)) throw new Refusal(404);
    const args = parseArgs(await readBody(request));
    const guest = guestFrom(request.headers['x-guest']);
    const reply = await db.call(guest, name, args).catch((error) => {
      throw new Refusal(error.code === NO_PERMISSION ? 403 : 400);
    });
    response.setHeader('content-type', 'application/json');
    response.end(JSON.stringify(reply));
  }

  async function listen(matchId: string, guest: string, response: ServerResponse) {
    if (!UUID.test(matchId)) throw new Refusal(404);
    const isMember = await db.as('authenticated', guest, async (tx) => {
      const { rows } = await tx.query<{ yes: boolean }>('select duel.is_member($1) as yes', [
        matchId,
      ]);
      return rows[0].yes;
    });
    if (!isMember) throw new Refusal(403);

    const others = listeners.get(matchId) ?? new Set();
    listeners.set(matchId, others.add(response));
    response.on('close', () => {
      others.delete(response);
      if (others.size === 0 && listeners.get(matchId) === others) listeners.delete(matchId);
    });
    response.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
    response.write('retry: 1000\n\n');
  }

  async function answer(url: URL, request: IncomingMessage, response: ServerResponse) {
    const [kind, ...rest] = url.pathname.slice(ROOT.length).split('/');
    const target = rest.join('/');
    if (kind === 'call') return call(target, request, response);
    if (kind === 'live') return listen(target, guestFrom(url.searchParams.get('guest')), response);
    if (kind === 'test' && isTest && rest[0] === 'word' && UUID.test(rest[1])) {
      response.end(await db.currentWord(rest[1]));
      return;
    }
    if (kind === 'test' && isTest && rest[0] === 'score' && UUID.test(rest[1])) {
      // Skips ahead in a match, as /test/score/<match>/<host's points>/<friend's points>.
      await db.sql.query(
        'update duel.players set score = case seat when 1 then $2::int else $3::int end where match_id = $1',
        [rest[1], rest[2], rest[3]],
      );
      response.end();
      return;
    }
    if (kind === 'test' && isTest && rest[0] === 'hurry' && UUID.test(rest[1])) {
      // Leaves one second in the round that is being played.
      await db.sql.query(
        "update duel.rounds set ends_at = duel.clock() + interval '1 second' where match_id = $1 and ended_at is null",
        [rest[1]],
      );
      await db.sql.query('select duel.changed($1)', [rest[1]]);
      response.end();
      return;
    }
    if (kind === 'test' && isTest && rest[0] === 'last' && UUID.test(rest[1])) {
      // Ends round 1 of a group and skips to round 5. Nobody guessed in between.
      await db.sql.query('select duel.add_points($1)', [rest[1]]);
      for (const round of [2, 3, 4, 5]) {
        await db.sql.query(
          'update duel.rounds set ended_at = duel.clock() where match_id = $1 and ended_at is null',
          [rest[1]],
        );
        await db.sql.query('select duel.add_round($1, $2, duel.clock())', [rest[1], round]);
      }
      await db.sql.query('select duel.rank_players($1)', [rest[1]]);
      await db.sql.query('select duel.changed($1)', [rest[1]]);
      response.end();
      return;
    }
    if (kind === 'test' && isTest && rest[0] === 'clear') {
      // Ends every search and unstarted public match.
      await db.sql.query(
        "select duel.finish(id, null, 'cancelled') from duel.matches where is_public and status = 'waiting'",
      );
      response.end();
      return;
    }
    throw new Refusal(404);
  }

  return (request, response, next) => {
    if (!request.url?.startsWith(ROOT)) return next();
    answer(new URL(request.url, 'http://localhost'), request, response).catch((error) => {
      const isExpected = error instanceof Refusal;
      if (!isExpected) console.error(error);
      response.writeHead(isExpected ? error.status : 500).end();
    });
  };
}

/** Postgres' code for "permission denied", which the duel functions also use. */
const NO_PERMISSION = '42501';

function guestFrom(value: unknown): string {
  if (typeof value !== 'string' || !UUID.test(value)) throw new Refusal(403);
  return value;
}

async function readBody(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size <= MAX_BODY) chunks.push(chunk);
  }
  if (size > MAX_BODY) throw new Refusal(413);
  return Buffer.concat(chunks).toString('utf8');
}

function parseArgs(body: string): Record<string, unknown> {
  let args: unknown;
  try {
    args = JSON.parse(body);
  } catch {
    throw new Refusal(400);
  }
  if (typeof args !== 'object' || args === null || Array.isArray(args)) throw new Refusal(400);
  return args as Record<string, unknown>;
}
