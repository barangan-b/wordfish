import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { DUEL_PROJECT } from './project.ts';

/** After this long, a request counts as lost. Without it, a dead one would block all later ones. */
const TIMEOUT = 8_000;

/** Remembers the guest in `storage`, or else in all tabs of this browser. */
export function connect(storage?: Storage): SupabaseClient {
  return createClient(DUEL_PROJECT.url, DUEL_PROJECT.key, {
    auth: { storage, storageKey: 'wordfish-guest', detectSessionInUrl: false },
    global: { fetch: request },
  });
}

const request: typeof fetch = async (input, init) => {
  const signal = init?.signal ?? AbortSignal.timeout(TIMEOUT);
  const response = await fetch(input, { ...init, signal });
  const url = input instanceof Request ? input.url : String(input);
  return response.ok && /\/auth\/v1\/(signup|token)\b/.test(url)
    ? byLocalClock(response)
    : response;
};

/**
 * Leaves out when a sign-in ends by the server's clock, so the library works it out from how long it
 * lasts. On a device whose clock is ahead, each one would otherwise look expired already. The app
 * would renew it on every request, until Supabase refuses and the library drops the guest.
 */
async function byLocalClock(response: Response): Promise<Response> {
  const { expires_at: _, ...session } = await response.json();
  return Response.json(session, { status: response.status });
}
