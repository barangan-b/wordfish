import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, expect, test } from 'vitest';
import type { DuelApi } from '../../src/duel/api.ts';
import { createLocalApi } from '../../src/duel/localApi.ts';
import { createDuelDatabase, type DuelDatabase } from '../local/database.ts';
import { createDuelHandler } from '../local/duelServer.ts';
import { groupOf, guest, matchOf } from './helpers.ts';

let db: DuelDatabase;
let servers: Server[];
/** Addresses of a normal server and one for browser tests, sharing a database. */
let normal: string;
let testing: string;

async function serve(isTest: boolean): Promise<string> {
  const handle = createDuelHandler(db, { isTest });
  const server = createServer((request, response) =>
    handle(request, response, () => response.writeHead(418).end()),
  );
  servers.push(server);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

beforeAll(async () => {
  servers = [];
  db = await createDuelDatabase();
  normal = await serve(false);
  testing = await serve(true);
}, 30_000);
afterAll(async () => {
  for (const server of servers) {
    server.closeAllConnections();
    server.close();
  }
  await db.close();
});

const player = (id = guest()): DuelApi & { guest: string } => ({
  ...createLocalApi({ base: normal, guest: id }),
  guest: id,
});

async function startMatch() {
  const [alex, maya] = [player(), player()];
  const room = groupOf(await alex.createGroup('Alex', false));
  await maya.joinGroup(room.code ?? '', 'Maya');
  await alex.start(room.id);
  await maya.ready(room.id, 'ready');
  const { id } = matchOf(await alex.ready(room.id, 'ready'));
  return { alex, maya, id };
}

/** Listens the way a browser does, and collects what arrives. */
async function listen(matchId: string, guestId: string) {
  const stop = new AbortController();
  const response = await fetch(`${normal}/duel-api/live/${matchId}?guest=${guestId}`, {
    signal: stop.signal,
  });
  const heard: string[] = [];
  const reading = (async () => {
    const decoder = new TextDecoder();
    for await (const chunk of response.body ?? []) heard.push(decoder.decode(chunk));
  })().catch(() => {});
  return {
    status: response.status,
    text: () => heard.join(''),
    async close() {
      stop.abort();
      await reading;
    },
  };
}

test('two guests can play over the network', async () => {
  const { alex, maya, id } = await startMatch();
  await db.moveClock(3_000);
  const word = await db.currentWord(id);
  expect(matchOf(await alex.submitGuess(id, 1, 1, word)).me.score).toBe(1);
  expect(matchOf(await maya.getMatch(id)).them?.score).toBe(1);
  expect(matchOf(await maya.heartbeat(id)).rounds).toHaveLength(2);
  expect((await alex.current()).match?.id).toBe(id);
  expect(matchOf(await alex.leave(id)).result).toEqual({ winner: 'them', reason: 'left' });
  expect(matchOf(await maya.rematch(id)).nextMatchId).toBeNull();
});

test('a refusal comes back as a problem', async () => {
  expect(await player().joinGroup('AAAAA', 'Maya')).toEqual({ match: null, problem: 'not-found' });
});

test('a match the server does not know comes back as a problem, not as lost connection', async () => {
  const gone = { match: null, problem: 'no-match' };
  expect(await player().getMatch(guest())).toEqual(gone);
  expect(await player().heartbeat(guest())).toEqual(gone);
});

test('a change reaches both players', async () => {
  const { alex, maya, id } = await startMatch();
  const both = [await listen(id, alex.guest), await listen(id, maya.guest)];
  const { version } = matchOf(await alex.leave(id));
  for (const each of both) {
    expect(each.status).toBe(200);
    await expect.poll(each.text).toContain(`data: {"version":${version}}\n\n`);
    await each.close();
  }
});

test('nobody else can listen to a match', async () => {
  const { id } = await startMatch();
  expect((await listen(id, guest())).status).toBe(403);
  expect((await listen(id, 'not-a-guest')).status).toBe(403);
});

const post = (path: string, headers: Record<string, string>, body: string) =>
  fetch(`${normal}/duel-api/call/${path}`, { method: 'POST', headers, body });

test('a call without a guest, or into a match of others, is refused', async () => {
  const { id } = await startMatch();
  const body = JSON.stringify({ match_id: id });
  expect((await post('duel_get_match', {}, body)).status).toBe(403);
  expect((await post('duel_get_match', { 'x-guest': guest() }, body)).status).toBe(403);
});

test('nonsense is turned away', async () => {
  const headers = { 'x-guest': guest() };
  expect((await post('duel_sweep', headers, '{}')).status).toBe(404);
  expect((await post('pg_sleep', headers, '{}')).status).toBe(404);
  expect((await post('duel_current', headers, 'not json')).status).toBe(400);
  expect((await post('duel_current', headers, 'null')).status).toBe(400);
  expect((await post('duel_current', headers, '{"a b":1}')).status).toBe(400);
  expect((await post('duel_current', headers, `"${'x'.repeat(11_000)}"`)).status).toBe(413);
  expect((await fetch(`${normal}/duel-api/other`)).status).toBe(404);
  expect((await fetch(`${normal}/index.html`)).status).toBe(418);
});

test('only the server for browser tests tells the secret word and sets scores', async () => {
  const { alex, id } = await startMatch();
  expect((await fetch(`${normal}/duel-api/test/score/${id}/4/2`)).status).toBe(404);
  expect((await fetch(`${normal}/duel-api/test/hurry/${id}`)).status).toBe(404);
  await fetch(`${testing}/duel-api/test/score/${id}/4/2`);
  const { me, them } = matchOf(await alex.getMatch(id));
  expect([me.score, them?.score]).toEqual([4, 2]);
  expect((await fetch(`${normal}/duel-api/test/word/${id}`)).status).toBe(404);
  const reply = await fetch(`${testing}/duel-api/test/word/${id}`);
  expect(await reply.text()).toBe(await db.currentWord(id));
});
