import type { SupabaseClient } from '@supabase/supabase-js';
import type { DuelApi } from '../../src/duel/api.ts';
import { createSupabaseApi } from '../../src/duel/supabaseApi.ts';
import { connect } from '../../src/duel/supabaseClient.ts';
import type { DuelReply, DuelView, GroupView } from '../../src/duel/types.ts';

/** Alex and Maya play each other. Noah is a stranger to their matches. Leo makes it a group. */
export const GUESTS = ['Alex', 'Maya', 'Noah', 'Leo'];

/** What Cloudflare's key for testing gives. `wordfish-dev` takes it, and `wordfish-prod` doesn't. */
export const CAPTCHA_TOKEN = 'XXXX.DUMMY.TOKEN.XXXX';

export interface LiveGuest {
  client: SupabaseClient;
  api: DuelApi;
}

/** A guest with their own connection, as if in their own browser. Without a session, a visitor. */
export function liveGuest(session?: string): LiveGuest {
  const client = connect(memoryStorage(session));
  return {
    client,
    api: createSupabaseApi(
      async () => client,
      async () => CAPTCHA_TOKEN,
    ),
  };
}

export function memoryStorage(session?: string): Storage {
  const items = new Map(session ? [['wordfish-guest', session]] : []);
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  } as Storage;
}

/** Makes a guest. Supabase allows only 30 an hour. */
export async function newSession(): Promise<string> {
  const { data, error } = await connect(memoryStorage()).auth.signInAnonymously({
    options: { captchaToken: CAPTCHA_TOKEN },
  });
  if (error) throw error;
  return JSON.stringify(data.session);
}

/** Leaves whatever the guest is in, because they can only be in one match at a time. */
export async function leaveOpen({ api }: LiveGuest): Promise<void> {
  const { match, group } = await api.current();
  const open = match ?? group;
  if (open) await api.leave(open.id);
}

/** The match in a reply that should have worked. */
export function matchOf({ match, problem }: DuelReply): DuelView {
  if (!match || problem) throw new Error(`Problem: ${problem}`);
  return match;
}

export function groupOf({ group, problem }: DuelReply): GroupView {
  if (!group || problem) throw new Error(`Problem: ${problem}`);
  return group;
}

/** Puts two guests in a new match, and returns its ID. */
export async function startMatch(host: LiveGuest, friend: LiveGuest): Promise<string> {
  const room = groupOf(await host.api.createGroup('Alex', false));
  groupOf(await friend.api.joinGroup(room.code ?? '', 'Maya'));
  matchOf(await host.api.start(room.id));
  await friend.api.ready(room.id, 'ready');
  const match = matchOf(await host.api.ready(room.id, 'ready'));
  if (match.status !== 'playing') throw new Error(`The match is ${match.status}`);
  return match.id;
}

export const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
