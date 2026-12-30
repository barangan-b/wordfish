import wordListVersion from '../data/version.json' with { type: 'json' };
import type { DuelApi } from './api.ts';
import type { DuelReply } from './types.ts';

/** After this long without an answer, the server counts as out of reach. */
const TIMEOUT = 8_000;

interface LocalApiOptions {
  /** Address of the server, or empty when it also serves the app. */
  base?: string;
  guest?: string;
}

/** Talks to the duel server that runs on this computer (`supabase/local/duelServer.ts`). */
export function createLocalApi({ base = '', guest = tabGuest() }: LocalApiOptions = {}): DuelApi {
  async function call(name: string, args: Record<string, unknown> = {}): Promise<DuelReply> {
    const response = await fetch(`${base}/duel-api/call/${name}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-guest': guest },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(TIMEOUT),
    });
    if (!response.ok) throw new Error(`${name} failed: ${response.status}`);
    return response.json();
  }

  return {
    createRoom: (name, isHard) =>
      call('duel_create_room', {
        player_name: name,
        is_hard: isHard,
        list_version: wordListVersion,
      }),
    joinRoom: (code, name) =>
      call('duel_join_room', {
        room_code: code,
        player_name: name,
        list_version: wordListVersion,
      }),
    current: () => call('duel_current'),
    getMatch: (id) => call('duel_get_match', { match_id: id }),
    submitGuess: (id, round, turn, word) =>
      call('duel_submit_guess', {
        match_id: id,
        round_number: round,
        turn_number: turn,
        guess: word,
      }),
    heartbeat: (id) => call('duel_heartbeat', { match_id: id }),
    leave: (id) => call('duel_leave', { match_id: id }),
    rematch: (id) => call('duel_rematch', { match_id: id }),
    subscribe(id, on) {
      const live = new EventSource(`${base}/duel-api/live/${id}?guest=${guest}`);
      live.onopen = () => on.connection(true);
      live.onerror = () => on.connection(false);
      live.onmessage = ({ data }) => on.change(Number(data));
      return () => live.close();
    },
  };
}

/** Each tab is its own player, so two tabs can duel. A reload stays the same player. */
function tabGuest(): string {
  const key = 'wordfish-duel-guest';
  const saved = sessionStorage.getItem(key);
  if (saved) return saved;
  const guest = randomId();
  sessionStorage.setItem(key, guest);
  return guest;
}

/** A version 4 UUID. `crypto.randomUUID` is missing on a phone that opens the app over http. */
function randomId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return hex.replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/, '$1-$2-$3-$4-$5');
}
