import type { SupabaseClient } from '@supabase/supabase-js';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import wordListVersion from '../data/version.json' with { type: 'json' };
import { createSupabaseApi } from './supabaseApi.ts';
import { connect } from './supabaseClient.ts';

const REPLY = { match: null };
const never = new Promise<never>(() => {});
const captcha = vi.fn(async (_: AbortSignal) => 'token');

beforeEach(() => {
  vi.useFakeTimers();
  captcha.mockClear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

interface Answer {
  data?: unknown;
  error?: { code?: string } | null;
  status: number;
}

/** A stand-in for the library. `answers` are given in order, and the last one again and again. */
function fakeClient({
  hasGuest = true,
  answers = [{ data: REPLY, status: 200 }] as Answer[],
} = {}) {
  let isSignedIn = hasGuest;
  const log: string[] = [];
  const channels: FakeChannel[] = [];
  let removal: Promise<unknown> = Promise.resolve();

  const rpc = vi.fn((_name: string, _args: object) => ({
    abortSignal: async () => {
      const answer = answers.length > 1 ? answers.shift() : answers[0];
      return { data: null, error: null, ...answer };
    },
  }));
  const auth = {
    getSession: vi.fn(async () => ({
      data: { session: isSignedIn ? {} : null },
      error: null as { name: string } | null,
    })),
    signInAnonymously: vi.fn(async (_: { options: { captchaToken: string } }) => {
      isSignedIn = true;
      return { error: null as Error | null };
    }),
    refreshSession: vi.fn(async () => ({ error: null as { name: string } | null })),
  };
  const client = {
    rpc,
    auth,
    realtime: {
      setAuth: vi.fn(async () => {
        log.push('setAuth');
      }),
    },
    channel: vi.fn((topic: string, options: unknown) => {
      log.push(`open ${topic}`);
      const channel = new FakeChannel(topic, options);
      channels.push(channel);
      return channel;
    }),
    removeChannel: vi.fn(async () => {
      await removal;
      log.push('removed');
    }),
  };
  return {
    ...client,
    log,
    channels,
    holdRemovalUntil(promise: Promise<unknown>) {
      removal = promise;
    },
    load: async () => client as unknown as SupabaseClient,
  };
}

class FakeChannel {
  report: (status: string) => void = () => {};
  send: (message: { payload: object }) => void = () => {};
  constructor(
    readonly topic: string,
    readonly options: unknown,
  ) {}
  on(type: string, filter: { event: string }, callback: (message: { payload: object }) => void) {
    expect([type, filter]).toEqual(['broadcast', { event: 'changed' }]);
    this.send = callback;
    return this;
  }
  subscribe(callback: (status: string) => void) {
    this.report = callback;
    return this;
  }
}

const listener = () => ({ change: vi.fn(), connection: vi.fn() });
const settle = () => vi.advanceTimersByTimeAsync(0);

describe('calls', () => {
  test('ask the same functions as the local server', async () => {
    const client = fakeClient();
    const api = createSupabaseApi(client.load, captcha);
    await api.createRoom('Ana', true);
    await api.joinRoom('BCDFG', 'Ben');
    await api.findMatch(true);
    await api.current();
    await api.getMatch('m1');
    await api.submitGuess('m1', 2, 3, 'crane');
    await api.heartbeat('m1');
    await api.leave('m1');
    await api.rematch('m1');
    await api.createGroup('Ana', true);
    await api.joinGroup('BCDFG', 'Ben');
    await api.start('m1');
    await api.removePlayer('m1', 3);
    await api.newCode('m1');
    await api.playAgain('m1');
    const list_version = wordListVersion;
    expect(client.rpc.mock.calls).toEqual([
      ['duel_create_room', { player_name: 'Ana', is_hard: true, list_version }],
      ['duel_join_room', { room_code: 'BCDFG', player_name: 'Ben', list_version }],
      ['duel_find_match', { is_hard: true, list_version }],
      ['duel_current', {}],
      ['duel_get_match', { match_id: 'm1' }],
      ['duel_submit_guess', { match_id: 'm1', round_number: 2, turn_number: 3, guess: 'crane' }],
      ['duel_heartbeat', { match_id: 'm1' }],
      ['duel_leave', { match_id: 'm1' }],
      ['duel_rematch', { match_id: 'm1' }],
      ['duel_create_group', { player_name: 'Ana', is_hard: true, list_version }],
      ['duel_join_group', { room_code: 'BCDFG', player_name: 'Ben', list_version }],
      ['duel_start', { match_id: 'm1' }],
      ['duel_remove_player', { match_id: 'm1', seat: 3 }],
      ['duel_new_code', { match_id: 'm1' }],
      ['duel_play_again', { match_id: 'm1' }],
    ]);
  });

  test('return what the server says', async () => {
    const reply = { match: null, problem: 'room-full' };
    const client = fakeClient({ answers: [{ data: reply, status: 200 }] });
    expect(await createSupabaseApi(client.load, captcha).joinRoom('BCDFG', 'Ben')).toEqual(reply);
  });

  /** A captcha that a person takes their time for. */
  function slowCaptcha() {
    let pass = (_token: string) => {};
    captcha.mockImplementationOnce(
      (signal) =>
        new Promise((resolve, reject) => {
          pass = resolve;
          signal.addEventListener('abort', () => reject(signal.reason));
        }),
    );
    return { pass: () => pass('token') };
  }

  test('given up during the captcha end it, and send nothing', async () => {
    const client = fakeClient({ hasGuest: false });
    const api = createSupabaseApi(client.load, captcha);
    slowCaptcha();
    const giveUp = new AbortController();
    const search = api.findMatch(false, giveUp.signal);
    search.catch(() => {});
    await settle();
    expect(captcha).toHaveBeenCalledTimes(1);
    giveUp.abort();
    await expect(search).rejects.toThrow();
    expect(captcha.mock.calls[0][0].aborted).toBe(true);
    expect(client.auth.signInAnonymously).not.toHaveBeenCalled();
    expect(client.rpc).not.toHaveBeenCalled();
    // The next one starts afresh.
    await api.createRoom('Ana', false);
    expect(captcha).toHaveBeenCalledTimes(2);
    expect(client.rpc.mock.calls.map(([name]) => name)).toEqual(['duel_create_room']);
  });

  test('given up leave the captcha to others who wait for it', async () => {
    const client = fakeClient({ hasGuest: false });
    const api = createSupabaseApi(client.load, captcha);
    const { pass } = slowCaptcha();
    const giveUp = new AbortController();
    const search = api.findMatch(false, giveUp.signal);
    search.catch(() => {});
    const room = api.createRoom('Ana', false);
    await settle();
    giveUp.abort();
    pass();
    await room;
    await expect(search).rejects.toThrow();
    expect(captcha).toHaveBeenCalledTimes(1);
    expect(client.rpc.mock.calls.map(([name]) => name)).toEqual(['duel_create_room']);
  });

  test('given up once they were sent still get their answer', async () => {
    const client = fakeClient();
    const giveUp = new AbortController();
    const search = createSupabaseApi(client.load, captcha).findMatch(false, giveUp.signal);
    await vi.waitFor(() => expect(client.rpc).toHaveBeenCalled());
    giveUp.abort();
    expect(await search).toEqual(REPLY);
  });

  test('to create, to join and to search sign a new guest in, together only once', async () => {
    const client = fakeClient({ hasGuest: false });
    const api = createSupabaseApi(client.load, captcha);
    await Promise.all([
      api.createRoom('Ana', false),
      api.joinRoom('BCDFG', 'Ana'),
      api.findMatch(false),
      api.createGroup('Ana', false),
      api.joinGroup('BCDFG', 'Ana'),
    ]);
    expect(client.auth.signInAnonymously).toHaveBeenCalledTimes(1);
    expect(client.rpc).toHaveBeenCalledTimes(5);
  });

  test('reject when signing in is refused, and try again next time', async () => {
    const client = fakeClient({ hasGuest: false });
    client.auth.signInAnonymously.mockResolvedValueOnce({ error: new Error('Too many') });
    const api = createSupabaseApi(client.load, captcha);
    await expect(api.createRoom('Ana', false)).rejects.toThrow('Too many');
    expect(client.rpc).not.toHaveBeenCalled();
    expect(await api.createRoom('Ana', false)).toEqual(REPLY);
  });

  test('without a guest find no match, and make no guest', async () => {
    const client = fakeClient({ hasGuest: false });
    const api = createSupabaseApi(client.load, captcha);
    expect(await api.current()).toEqual({ match: null });
    const gone = { match: null, problem: 'no-match' };
    expect(await api.getMatch('m1')).toEqual(gone);
    expect(await api.submitGuess('m1', 1, 1, 'crane')).toEqual(gone);
    expect(await api.heartbeat('m1')).toEqual(gone);
    expect(await api.leave('m1')).toEqual(gone);
    expect(await api.rematch('m1')).toEqual(gone);
    expect(await api.start('m1')).toEqual(gone);
    expect(await api.removePlayer('m1', 3)).toEqual(gone);
    expect(await api.newCode('m1')).toEqual(gone);
    expect(await api.playAgain('m1')).toEqual(gone);
    expect(client.auth.signInAnonymously).not.toHaveBeenCalled();
    expect(client.rpc).not.toHaveBeenCalled();
  });

  test('about a match of other people find no match', async () => {
    const client = fakeClient({ answers: [{ error: { code: '42501' }, status: 403 }] });
    const api = createSupabaseApi(client.load, captcha);
    expect(await api.heartbeat('m1')).toEqual({ match: null, problem: 'no-match' });
    await expect(api.current()).rejects.toThrow();
  });

  test('renew the sign-in once when it has expired', async () => {
    const expired = { error: { code: 'PGRST303' }, status: 401 };
    const client = fakeClient({ answers: [expired, { data: REPLY, status: 200 }] });
    expect(await createSupabaseApi(client.load, captcha).heartbeat('m1')).toEqual(REPLY);
    expect(client.auth.refreshSession).toHaveBeenCalledTimes(1);
  });

  test('reject when the renewed sign-in is refused too', async () => {
    const client = fakeClient({ answers: [{ error: { code: '42501' }, status: 401 }] });
    await expect(createSupabaseApi(client.load, captcha).heartbeat('m1')).rejects.toThrow();
    expect(client.auth.refreshSession).toHaveBeenCalledTimes(1);
    expect(client.rpc).toHaveBeenCalledTimes(2);
  });

  test('find no match when the guest can no longer be renewed', async () => {
    const client = fakeClient({ answers: [{ error: { code: 'PGRST303' }, status: 401 }] });
    client.auth.refreshSession.mockResolvedValue({ error: { name: 'AuthApiError' } });
    const api = createSupabaseApi(client.load, captcha);
    expect(await api.heartbeat('m1')).toEqual({ match: null, problem: 'no-match' });
    expect(client.auth.signInAnonymously).not.toHaveBeenCalled();
  });

  test('to create a room replace a guest that can no longer be renewed', async () => {
    const expired = { error: { code: 'PGRST303' }, status: 401 };
    const client = fakeClient({ answers: [expired, expired, { data: REPLY, status: 200 }] });
    client.auth.refreshSession.mockResolvedValue({ error: { name: 'AuthApiError' } });
    expect(await createSupabaseApi(client.load, captcha).createRoom('Ana', false)).toEqual(REPLY);
    expect(client.auth.signInAnonymously).toHaveBeenCalledTimes(1);
  });

  test('reject on any other error', async () => {
    const client = fakeClient({ answers: [{ error: { code: 'XX000' }, status: 500 }] });
    await expect(createSupabaseApi(client.load, captcha).heartbeat('m1')).rejects.toThrow();
  });

  test('reject after 8 seconds without an answer', async () => {
    const client = fakeClient();
    client.rpc.mockReturnValue({ abortSignal: () => never });
    const failed = vi.fn();
    createSupabaseApi(client.load, captcha).heartbeat('m1').catch(failed);
    await vi.advanceTimersByTimeAsync(7_999);
    expect(failed).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(failed).toHaveBeenCalled();
  });

  test('reject after 8 seconds when the library never loads', async () => {
    const failed = vi.fn();
    createSupabaseApi(() => never, captcha)
      .current()
      .catch(failed);
    await vi.advanceTimersByTimeAsync(8_000);
    expect(failed).toHaveBeenCalled();
  });

  test('ask nothing any more once they took too long', async () => {
    const client = fakeClient({ hasGuest: false });
    let signIn = (_: { error: null }) => {};
    client.auth.signInAnonymously.mockReturnValue(
      new Promise((done) => {
        signIn = done;
      }),
    );
    createSupabaseApi(client.load, captcha)
      .createRoom('Ana', false)
      .catch(() => {});
    await vi.advanceTimersByTimeAsync(8_000);
    signIn({ error: null });
    await settle();
    expect(client.rpc).not.toHaveBeenCalled();
  });

  test('load the library once, and again after it failed', async () => {
    const client = fakeClient();
    const load = vi.fn(client.load).mockRejectedValueOnce(new Error('Offline'));
    const api = createSupabaseApi(load, captcha);
    await expect(api.current()).rejects.toThrow('Offline');
    await api.current();
    await api.current();
    expect(load).toHaveBeenCalledTimes(2);
  });
});

describe('making a guest', () => {
  const FAILED = { match: null, problem: 'captcha-failed' };

  test('sends a captcha token', async () => {
    const client = fakeClient({ hasGuest: false });
    await createSupabaseApi(client.load, captcha).createRoom('Ana', false);
    expect(client.auth.signInAnonymously).toHaveBeenCalledWith({
      options: { captchaToken: 'token' },
    });
  });

  test('asks for one captcha when two calls come at once', async () => {
    const client = fakeClient({ hasGuest: false });
    const api = createSupabaseApi(client.load, captcha);
    await Promise.all([api.createRoom('Ana', false), api.joinRoom('BCDFG', 'Ana')]);
    expect(captcha).toHaveBeenCalledTimes(1);
  });

  test('is not needed for a saved guest', async () => {
    const client = fakeClient();
    await createSupabaseApi(client.load, captcha).createRoom('Ana', false);
    expect(captcha).not.toHaveBeenCalled();
  });

  test('gives the captcha the time it needs, and the server 8 seconds after it', async () => {
    const client = fakeClient({ hasGuest: false });
    client.rpc.mockReturnValue({ abortSignal: () => never });
    captcha.mockImplementationOnce(
      () => new Promise((done) => setTimeout(() => done('token'), 60_000)),
    );
    const failed = vi.fn();
    createSupabaseApi(client.load, captcha).createRoom('Ana', false).catch(failed);
    await vi.advanceTimersByTimeAsync(67_999);
    expect(client.rpc).toHaveBeenCalledTimes(1);
    expect(failed).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(failed).toHaveBeenCalled();
  });

  test('says when the captcha failed, and tries again next time', async () => {
    const client = fakeClient({ hasGuest: false });
    captcha.mockRejectedValueOnce(new Error('Blocked'));
    const api = createSupabaseApi(client.load, captcha);
    expect(await api.createRoom('Ana', false)).toEqual(FAILED);
    expect(client.auth.signInAnonymously).not.toHaveBeenCalled();
    expect(await api.createRoom('Ana', false)).toEqual(REPLY);
  });

  test('says when the server refused the captcha', async () => {
    const client = fakeClient({ hasGuest: false });
    const refusal = Object.assign(new Error('Refused'), { code: 'captcha_failed' });
    client.auth.signInAnonymously.mockResolvedValueOnce({ error: refusal });
    const api = createSupabaseApi(client.load, captcha);
    expect(await api.createRoom('Ana', false)).toEqual(FAILED);
  });

  test('blames the connection, not the captcha, when there is none', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    const client = fakeClient({ hasGuest: false });
    captcha.mockRejectedValueOnce(new Error('Not loaded'));
    await expect(
      createSupabaseApi(client.load, captcha).createRoom('Ana', false),
    ).rejects.toThrow();
  });
});

describe('live messages', () => {
  test('come through a private channel, opened once signed in', async () => {
    const client = fakeClient();
    const on = listener();
    createSupabaseApi(client.load, captcha).subscribe('m1', on);
    await settle();
    expect(client.log).toEqual(['setAuth', 'open duel:m1']);
    expect(client.channels[0]?.options).toEqual({ config: { private: true } });
    client.channels[0]?.report('SUBSCRIBED');
    expect(on.connection.mock.calls).toEqual([[true]]);
    const guess = { round: 1, seat: 2, turn: 1, colors: '01200', points: null };
    client.channels[0]?.send({ payload: { version: 7, id: 'x' } });
    client.channels[0]?.send({ payload: { version: 8, guess, id: 'y' } });
    expect(on.change.mock.calls).toEqual([
      [{ version: 7, guess: undefined }],
      [{ version: 8, guess }],
    ]);
  });

  test('report a lost connection every 2 seconds until it is back', async () => {
    const client = fakeClient();
    const on = listener();
    createSupabaseApi(client.load, captcha).subscribe('m1', on);
    await settle();
    client.channels[0]?.report('CHANNEL_ERROR');
    expect(on.connection.mock.calls).toEqual([[false]]);
    client.channels[0]?.report('TIMED_OUT');
    await vi.advanceTimersByTimeAsync(4_000);
    expect(on.connection.mock.calls).toEqual([[false], [false], [false]]);
    client.channels[0]?.report('SUBSCRIBED');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(on.connection.mock.calls.slice(3)).toEqual([[true]]);
    expect(client.channels).toHaveLength(1);
  });

  test('open a new channel when the server closed the old one', async () => {
    const client = fakeClient();
    const on = listener();
    createSupabaseApi(client.load, captcha).subscribe('m1', on);
    await settle();
    client.channels[0]?.report('CLOSED');
    expect(on.connection.mock.calls).toEqual([[false]]);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(client.log.slice(2)).toEqual(['removed', 'setAuth', 'open duel:m1']);
    client.channels[1]?.report('SUBSCRIBED');
    expect(on.connection).toHaveBeenLastCalledWith(true);
  });

  test('try again when the library could not load', async () => {
    const client = fakeClient();
    const load = vi.fn(client.load).mockRejectedValueOnce(new Error('Offline'));
    const on = listener();
    createSupabaseApi(load, captcha).subscribe('m1', on);
    await settle();
    expect(on.connection.mock.calls).toEqual([[false]]);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(client.channels).toHaveLength(1);
  });

  test('of the same match wait until its old channel is gone', async () => {
    const client = fakeClient();
    const api = createSupabaseApi(client.load, captcha);
    let finish = () => {};
    client.holdRemovalUntil(
      new Promise<void>((done) => {
        finish = done;
      }),
    );
    const stop = api.subscribe('m1', listener());
    await settle();
    stop();
    const on = listener();
    api.subscribe('m1', on);
    await settle();
    expect(client.channels).toHaveLength(1);
    finish();
    await settle();
    expect(client.log).toEqual(['setAuth', 'open duel:m1', 'removed', 'setAuth', 'open duel:m1']);
    client.channels[1]?.send({ payload: { version: 9 } });
    expect(on.change).toHaveBeenCalledWith({ version: 9, guess: undefined });
  });

  test('open no channel when stopped before the library loaded', async () => {
    const client = fakeClient();
    const on = listener();
    createSupabaseApi(client.load, captcha).subscribe('m1', on)();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(client.channels).toHaveLength(0);
    expect(on.connection).not.toHaveBeenCalled();
  });

  test('report nothing once stopped', async () => {
    const client = fakeClient();
    const on = listener();
    const stop = createSupabaseApi(client.load, captcha).subscribe('m1', on);
    await settle();
    client.channels[0]?.report('CHANNEL_ERROR');
    stop();
    client.channels[0]?.report('CLOSED');
    client.channels[0]?.send({ payload: { version: 7 } });
    await vi.advanceTimersByTimeAsync(5_000);
    expect(on.connection).toHaveBeenCalledTimes(1);
    expect(on.change).not.toHaveBeenCalled();
    expect(client.channels).toHaveLength(1);
  });
});

/** With the real library, which decides what a lost sign-in looks like. */
describe('a saved guest', () => {
  const KEY = 'wordfish-guest';

  function guest(expiresIn: number) {
    const encode = (part: object) => Buffer.from(JSON.stringify(part)).toString('base64url');
    const expires_at = Math.floor(Date.now() / 1000) + expiresIn;
    const access_token = `${encode({ alg: 'HS256' })}.${encode({ sub: 'u1', exp: expires_at })}.c2ln`;
    const user = { id: 'u1', aud: 'authenticated', is_anonymous: true };
    return {
      access_token,
      refresh_token: 'r1',
      token_type: 'bearer',
      expires_in: 3600,
      expires_at,
      user,
    };
  }

  function memory(session?: object): Storage {
    const items = new Map(session ? [[KEY, JSON.stringify(session)]] : []);
    return {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => void items.set(key, value),
      removeItem: (key: string) => void items.delete(key),
    } as Storage;
  }

  const json = (body: object, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

  function serve(answer: (path: string) => Response | Promise<Response>) {
    const paths: string[] = [];
    vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
      const { pathname, search } = new URL(input instanceof Request ? input.url : input);
      paths.push(pathname + search);
      return answer(pathname);
    });
    return paths;
  }

  const refused = () => json({ code: 'refresh_token_not_found', message: 'Not found' }, 400);

  test('is remembered', async () => {
    const paths = serve((path) => (path.includes('/auth/') ? json(guest(3600)) : json(REPLY)));
    const storage = memory();
    await createSupabaseApi(async () => connect(storage), captcha).createRoom('Ana', false);
    expect(paths).toEqual(['/auth/v1/signup', '/rest/v1/rpc/duel_create_room']);
    expect(storage.getItem(KEY)).toContain('r1');
    await createSupabaseApi(async () => connect(storage), captcha).createRoom('Ana', false);
    expect(paths.slice(2)).toEqual(['/rest/v1/rpc/duel_create_room']);
  });

  test('who was deleted finds no match', async () => {
    serve((path) => (path.includes('/auth/') ? refused() : json(REPLY)));
    const api = createSupabaseApi(async () => connect(memory(guest(-60))), captcha);
    expect(await api.heartbeat('m1')).toEqual({ match: null, problem: 'no-match' });
  });

  test('is not given up when the network is down', async () => {
    serve(() => Promise.reject(new TypeError('Failed to fetch')));
    const storage = memory(guest(-60));
    const failed = vi.fn();
    createSupabaseApi(async () => connect(storage), captcha)
      .heartbeat('m1')
      .catch(failed);
    await vi.advanceTimersByTimeAsync(8_000);
    expect(failed).toHaveBeenCalled();
    expect(storage.getItem(KEY)).toContain('r1');
  });

  test('is not renewed again and again when the clock of the device is ahead', async () => {
    // Supabase counts renewals, and the library drops the guest once there were too many.
    const twoHoursAgo = () => {
      const session = guest(3600 - 7200);
      return json({ ...session, refresh_token: 'r2' });
    };
    const paths = serve((path) => (path.includes('/auth/') ? twoHoursAgo() : json(REPLY)));
    const api = createSupabaseApi(async () => connect(memory()), captcha);
    await api.createRoom('Ana', false);
    for (let i = 0; i < 5; i++) await api.heartbeat('m1');
    expect(paths.filter((path) => path.includes('/auth/'))).toEqual(['/auth/v1/signup']);

    // An hour later it is, once.
    await vi.advanceTimersByTimeAsync(3_600_000);
    for (let i = 0; i < 5; i++) await api.heartbeat('m1');
    expect(paths.filter((path) => path.includes('/auth/'))).toHaveLength(2);
  });

  test('is renewed when the clock of the device is behind', async () => {
    let isRenewed = false;
    const paths = serve((path) => {
      if (path.includes('/auth/')) {
        isRenewed = true;
        return json({ ...guest(7200), refresh_token: 'r2' });
      }
      return isRenewed ? json(REPLY) : json({ code: 'PGRST303', message: 'JWT expired' }, 401);
    });
    const api = createSupabaseApi(async () => connect(memory(guest(3600))), captcha);
    expect(await api.heartbeat('m1')).toEqual(REPLY);
    expect(paths).toEqual([
      '/rest/v1/rpc/duel_heartbeat',
      '/auth/v1/token?grant_type=refresh_token',
      '/rest/v1/rpc/duel_heartbeat',
    ]);
  });
});
