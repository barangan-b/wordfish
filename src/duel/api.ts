import { createLocalApi } from './localApi.ts';
import { DUEL_PROJECT } from './project.ts';
import { createSupabaseApi } from './supabaseApi.ts';
import type { DuelReply } from './types.ts';

/**
 * How the app talks to the server that judges duels. Every call rejects when the server can't be
 * reached, and resolves with a `problem` when it said no. `giveUp` calls a request off for as long as
 * it wasn't sent, such as during the captcha. After that the answer still comes.
 */
export interface DuelApi {
  createRoom(name: string, isHard: boolean, giveUp?: AbortSignal): Promise<DuelReply>;
  joinRoom(code: string, name: string, giveUp?: AbortSignal): Promise<DuelReply>;
  /** Joins a stranger who waits, or waits for one. Asking again keeps the place in line. */
  findMatch(isHard: boolean, giveUp?: AbortSignal): Promise<DuelReply>;
  /** The match to go back to after the app was closed. */
  current(): Promise<DuelReply>;
  getMatch(id: string): Promise<DuelReply>;
  submitGuess(id: string, round: number, turn: number, word: string): Promise<DuelReply>;
  /** Says the player typed READY. Round 1 starts once both have. */
  ready(id: string, word: string): Promise<DuelReply>;
  /** Says the player is still here, and lets the server end a round whose time ran out. */
  heartbeat(id: string): Promise<DuelReply>;
  leave(id: string): Promise<DuelReply>;
  rematch(id: string): Promise<DuelReply>;
  /** Calls back with each new version, and whenever the connection drops or returns. */
  subscribe(id: string, on: DuelListener): () => void;
}

export interface DuelListener {
  change(version: number): void;
  connection(isUp: boolean): void;
}

/** The duel server this build talks to. */
export function duelBackend(): DuelApi {
  // Written out so a normal build can drop the local server's code.
  if (import.meta.env.MODE === 'duels' || import.meta.env.MODE === 'duels-test') {
    backend ??= createLocalApi();
    return backend;
  }
  backend ??= createSupabaseApi(
    async () => {
      const { connect } = await import('./supabaseClient.ts');
      // While developing, each tab is its own player, so two tabs can duel.
      return connect(import.meta.env.DEV ? sessionStorage : undefined);
    },
    async (signal) => {
      const { askCaptcha } = await import('./captcha.ts');
      return askCaptcha(DUEL_PROJECT.captchaKey, signal);
    },
  );
  return backend;
}

let backend: DuelApi | undefined;
