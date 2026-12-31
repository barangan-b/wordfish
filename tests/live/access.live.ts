import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, expect, inject, test } from 'vitest';
import wordListVersion from '../../src/data/version.json' with { type: 'json' };
import { DUEL_PROJECT } from '../../src/duel/project.ts';
import { type LiveGuest, liveGuest, startMatch, wait } from './guests.ts';

// What strangers can and can't do on the real server.

let alex: LiveGuest;
let maya: LiveGuest;
let noah: LiveGuest;
let id: string;

beforeAll(async () => {
  [alex, maya, noah] = inject('sessions').map(liveGuest);
  id = await startMatch(alex, maya);
});
afterAll(async () => {
  await alex.api.leave(id);
  await Promise.all([alex, maya, noah].map(({ client }) => client.realtime.disconnect()));
});

const aboutMatch = (): [string, object][] => [
  ['duel_get_match', { match_id: id }],
  ['duel_submit_guess', { match_id: id, round_number: 1, turn_number: 1, guess: 'crane' }],
  ['duel_ready', { match_id: id, word: 'ready' }],
  ['duel_heartbeat', { match_id: id }],
  ['duel_leave', { match_id: id }],
  ['duel_rematch', { match_id: id }],
  ['duel_start', { match_id: id }],
  ['duel_remove_player', { match_id: id, seat: 1, player_name: 'Alex' }],
  ['duel_new_code', { match_id: id }],
  ['duel_play_again', { match_id: id }],
];

test('someone not signed in is refused by every function', async () => {
  const visitor = liveGuest().client;
  const list_version = wordListVersion;
  const calls: [string, object][] = [
    ['duel_create_room', { player_name: 'Noah', is_hard: false, list_version }],
    ['duel_join_room', { room_code: 'BCDFG', player_name: 'Noah', list_version }],
    ['duel_create_group', { player_name: 'Noah', is_hard: false, list_version }],
    ['duel_join_group', { room_code: 'BCDFG', player_name: 'Noah', list_version }],
    ['duel_find_match', { is_hard: false, list_version }],
    ['duel_current', {}],
    ...aboutMatch(),
  ];
  for (const [name, args] of calls) {
    const { data, error, status } = await visitor.rpc(name, args);
    expect([data, error?.code, status], name).toEqual([null, '42501', 401]);
  }
});

test('a stranger is refused by every function about a match', async () => {
  for (const [name, args] of aboutMatch()) {
    const { data, error, status } = await noah.client.rpc(name, args);
    expect([data, error?.code, status], name).toEqual([null, '42501', 403]);
  }
  expect(await noah.api.getMatch(id)).toEqual({ match: null, problem: 'no-match' });
});

test('nobody can read the tables or run the inner functions', async () => {
  for (const { client } of [alex, noah, liveGuest()]) {
    for (const [schema, table] of [
      ['duel', 'matches'],
      ['duel', 'rounds'],
      ['duel', 'words'],
      ['realtime', 'messages'],
      ['auth', 'users'],
    ]) {
      const { data, error } = await client.schema(schema).from(table).select('*').limit(1);
      expect([data, error?.code], `${schema}.${table}`).toEqual([null, 'PGRST106']);
    }
    const { data, error } = await client.schema('duel').rpc('sweep');
    expect([data, error?.code]).toEqual([null, 'PGRST106']);
  }
});

interface Listening {
  channel: RealtimeChannel;
  status: string;
  heard: unknown[];
}

/** Tries to listen to the match, and returns how that ended. */
async function listen(client: SupabaseClient, isPrivate: boolean): Promise<Listening> {
  await client.realtime.setAuth();
  const heard: unknown[] = [];
  const channel = client.channel(`duel:${id}`, { config: { private: isPrivate } });
  channel.on('broadcast', { event: '*' }, ({ payload }) => heard.push(payload));
  const status = await new Promise<string>((done) => {
    channel.subscribe(done);
  });
  return { channel, status, heard };
}

test('only the two players can listen', async () => {
  for (const [{ client }, expected] of [
    [alex, 'SUBSCRIBED'],
    [maya, 'SUBSCRIBED'],
    [noah, 'CHANNEL_ERROR'],
    [liveGuest(), 'CHANNEL_ERROR'],
  ] as const) {
    const { channel, status } = await listen(client, true);
    expect(status).toBe(expected);
    await client.removeChannel(channel);
  }
});

test('channels without a lock are closed to everyone', async () => {
  // If this fails, "Allow public access" is on. The owner can turn it off in Supabase, under
  // Realtime, Settings.
  for (const { client } of [alex, noah]) {
    const { channel, status } = await listen(client, false);
    await client.removeChannel(channel);
    expect(status).toBe('CHANNEL_ERROR');
  }
});

/** Sends a live message over the web, which needs no open channel. */
async function sendOverWeb({ client }: LiveGuest, isPrivate: boolean) {
  const { data } = await client.auth.getSession();
  const message = {
    topic: `duel:${id}`,
    event: 'changed',
    payload: { version: 9_999 },
    private: isPrivate,
  };
  await fetch(`${DUEL_PROJECT.url}/realtime/v1/api/broadcast`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      apikey: DUEL_PROJECT.key,
      authorization: `Bearer ${data.session?.access_token}`,
    },
    body: JSON.stringify({ messages: [message] }),
  });
}

test('nobody can send, and real messages say nothing about the match', async () => {
  const [one, two] = [await listen(alex.client, true), await listen(maya.client, true)];
  expect([one.status, two.status]).toEqual(['SUBSCRIBED', 'SUBSCRIBED']);
  // One that comes from the rules, such as a heartbeat after the start, is fine.
  const fakes = () => [...one.heard, ...two.heard].filter((payload) => isFake(payload));

  await two.channel.send({ type: 'broadcast', event: 'changed', payload: { version: 9_999 } });
  for (const guest of [maya, noah]) {
    await sendOverWeb(guest, true);
    await sendOverWeb(guest, false);
  }
  await wait(3_000);
  expect(fakes()).toEqual([]);

  // Both were listening all along.
  await maya.api.leave(id);
  await expect.poll(() => one.heard.length, { timeout: 5_000 }).toBeGreaterThan(0);
  await expect.poll(() => two.heard.length, { timeout: 5_000 }).toBeGreaterThan(0);
  for (const payload of [...one.heard, ...two.heard]) {
    expect(payload).toEqual({ version: expect.any(Number), id: expect.any(String) });
  }
});

const isFake = (payload: unknown) => (payload as { version: number }).version === 9_999;
