import wordListVersion from '../data/version.json' with { type: 'json' };
import { newId } from '../game/newId.ts';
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
    // Asking again won't help, unlike when the server can't be reached.
    if (response.status === 403 && 'match_id' in args) return { match: null, problem: 'no-match' };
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
    findMatch: (isHard) =>
      call('duel_find_match', { is_hard: isHard, list_version: wordListVersion }),
    current: () => call('duel_current'),
    getMatch: (id) => call('duel_get_match', { match_id: id }),
    submitGuess: (id, round, turn, word) =>
      call('duel_submit_guess', {
        match_id: id,
        round_number: round,
        turn_number: turn,
        guess: word,
      }),
    ready: (id, word) => call('duel_ready', { match_id: id, word }),
    heartbeat: (id) => call('duel_heartbeat', { match_id: id }),
    leave: (id) => call('duel_leave', { match_id: id }),
    rematch: (id) => call('duel_rematch', { match_id: id }),
    createGroup: (name, isHard) =>
      call('duel_create_group', {
        player_name: name,
        is_hard: isHard,
        list_version: wordListVersion,
      }),
    joinGroup: (code, name) =>
      call('duel_join_group', {
        room_code: code,
        player_name: name,
        list_version: wordListVersion,
      }),
    start: (id) => call('duel_start', { match_id: id }),
    removePlayer: (id, seat) => call('duel_remove_player', { match_id: id, seat }),
    newCode: (id) => call('duel_new_code', { match_id: id }),
    playAgain: (id) => call('duel_play_again', { match_id: id }),
    subscribe(id, on) {
      const live = new EventSource(`${base}/duel-api/live/${id}?guest=${guest}`);
      live.onopen = () => on.connection(true);
      live.onerror = () => on.connection(false);
      live.onmessage = ({ data }) => on.change(JSON.parse(data));
      return () => live.close();
    },
  };
}

/** Each tab is its own player, so two tabs can duel. A reload stays the same player. */
function tabGuest(): string {
  const key = 'wordfish-duel-guest';
  const saved = sessionStorage.getItem(key);
  if (saved) return saved;
  const guest = newId();
  sessionStorage.setItem(key, guest);
  return guest;
}
