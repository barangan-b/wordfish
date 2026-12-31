import { useEffect } from 'react';
import type { DuelApi } from './api.ts';
import { phaseOf } from './clock.ts';
import type { DuelView } from './types.ts';
import {
  type LiveMatch,
  type MatchKind,
  RETRY_EVERY,
  useLiveMatch,
  useWinVibration,
} from './useLiveMatch.ts';

export interface Duel extends LiveMatch<DuelView> {
  leave(): Promise<unknown>;
  ready(word: string): Promise<unknown>;
  rematch(): void;
}

const DUEL: MatchKind<DuelView> = { viewIn: ({ match }) => match, phaseOf, startsWhenSeen: true };

/** Follows one duel live, and sends what the player does. */
export function useDuel(api: DuelApi, initial: DuelView, vibration: boolean): Duel {
  const live = useLiveMatch({ api, initial, vibration, kind: DUEL });
  const { view, phase, serverNow, update } = live;
  const { id } = view;

  // Asks the server to call off the match once the time to get ready is up, until it has.
  useEffect(() => {
    if (view.readyBy === null) return;
    const timeLeft = view.readyBy - serverNow();
    const beat = () => {
      // Answering would say that this player is here to start.
      if (!document.hidden) update(() => api.heartbeat(id));
    };
    const timer = setTimeout(beat, timeLeft > 0 ? timeLeft + 100 : RETRY_EVERY);
    return () => clearTimeout(timer);
  }, [api, id, view, serverNow, update]);

  useWinVibration(phase.kind === 'result' && view.result?.winner === 'me', initial, vibration);

  return {
    ...live,
    leave: () => update(() => api.leave(id)),
    ready: (word) => update(() => api.ready(id, word)),
    rematch: () => update(() => api.rematch(id)),
  };
}
