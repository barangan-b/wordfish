import { createLocalApi } from './localApi.ts';
import type { DuelReply } from './types.ts';

/**
 * How the app talks to the server that judges duels. Every call rejects when the server can't be
 * reached, and resolves with a `problem` when it said no.
 */
export interface DuelApi {
  createRoom(name: string, isHard: boolean): Promise<DuelReply>;
  joinRoom(code: string, name: string): Promise<DuelReply>;
  /** The match to go back to after the app was closed. */
  current(): Promise<DuelReply>;
  getMatch(id: string): Promise<DuelReply>;
  submitGuess(id: string, round: number, turn: number, word: string): Promise<DuelReply>;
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

/** The duel server this build talks to, or null when it has none. */
export function duelBackend(): DuelApi | null {
  // Written out so a normal build can drop the local server's code.
  if (import.meta.env.MODE === 'duels' || import.meta.env.MODE === 'duels-test') {
    localApi ??= createLocalApi();
    return localApi;
  }
  return null;
}

let localApi: DuelApi | undefined;
