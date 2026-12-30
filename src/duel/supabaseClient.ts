import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { DUEL_PROJECT } from './project.ts';

/** After this long, a request counts as lost. Without it, a dead one would block all later ones. */
const TIMEOUT = 8_000;

/** Remembers the guest in `storage`, or else in all tabs of this browser. */
export function connect(storage?: Storage): SupabaseClient {
  return createClient(DUEL_PROJECT.url, DUEL_PROJECT.key, {
    auth: { storage, storageKey: 'wordfish-guest', detectSessionInUrl: false },
    global: {
      fetch: (input, init) =>
        fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(TIMEOUT) }),
    },
  });
}
