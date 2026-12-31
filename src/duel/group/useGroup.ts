import { useEffect } from 'react';
import type { DuelApi } from '../api.ts';
import type { DuelReply, DuelView, GroupView } from '../types.ts';
import { type LiveMatch, type MatchKind, useLiveMatch, useWinVibration } from '../useLiveMatch.ts';
import { applyGuess } from './applyGuess.ts';
import { groupPhase } from './groupPhase.ts';

export interface Group extends LiveMatch<GroupView> {
  /** These four return null when the server didn't answer. */
  start(): Promise<DuelReply | null>;
  remove(seat: number): Promise<DuelReply | null>;
  newCode(): Promise<DuelReply | null>;
  leave(): Promise<DuelReply | null>;
}

const GROUP: MatchKind<GroupView> = {
  viewIn: ({ group }) => group,
  phaseOf: groupPhase,
  apply: applyGuess,
};

/** Follows one group live, and sends what the player does. */
export function useGroup(
  api: DuelApi,
  initial: GroupView,
  vibration: boolean,
  /** The room had two players when it started, so it is a duel now. */
  onDuel: (match: DuelView) => void,
): Group {
  const live = useLiveMatch({
    api,
    initial,
    vibration,
    kind: GROUP,
    onReply: ({ match }) => match && onDuel(match),
  });
  const { view, phase, update } = live;
  const { id, rounds } = view;

  // Most replies have only the last two rounds. Someone who was away longer misses some.
  useEffect(() => {
    if ((rounds.at(-1)?.number ?? 0) > rounds.length) update(() => api.getMatch(id));
  }, [api, id, rounds, update]);

  const me = view.players.find(({ seat }) => seat === view.mySeat);
  const isWinner = me?.place === 1 && view.result?.reason !== 'abandoned';
  useWinVibration(phase.kind === 'result' && isWinner, initial, vibration);

  return {
    ...live,
    start: () => update(() => api.start(id)),
    remove: (seat) => update(() => api.removePlayer(id, seat)),
    newCode: () => update(() => api.newCode(id)),
    leave: () => update(() => api.leave(id)),
  };
}
