import { useEffect } from 'react';
import type { DuelApi } from '../api.ts';
import { rememberDuel } from '../resume.ts';
import type { DuelView, GroupView } from '../types.ts';
import { GroupRoom } from './GroupRoom.tsx';
import { GroupScreen } from './GroupScreen.tsx';
import { Ranking } from './Ranking.tsx';
import { useGroup } from './useGroup.ts';

interface GroupMatchProps {
  vibration: boolean;
  api: DuelApi;
  initial: GroupView;
  /** The room had two players when it started, so it is a duel now. */
  onDuel: (match: DuelView) => void;
  /** Back to the start screen, which may give a reason. */
  onExit: (reason?: string) => void;
}

/** One group, from the room to the result. */
export function GroupMatch({ vibration, api, initial, onDuel, onExit }: GroupMatchProps) {
  const group = useGroup(api, initial, vibration, onDuel);
  const { view, phase, isGone } = group;

  // Every heartbeat brings a new view, so the note stays fresh while the app is open.
  useEffect(() => rememberDuel(view), [view]);

  const isClosed = view.result?.reason === 'cancelled';
  const { status } = view;
  // biome-ignore lint/correctness/useExhaustiveDependencies: only when the room or match is gone
  useEffect(() => {
    if (isClosed) onExit('The room was closed');
    else if (isGone && status === 'waiting') onExit("You're no longer in that room");
    // A result stays up, because its review needs no server.
    else if (isGone && status === 'playing') onExit('That match is over');
  }, [isClosed, isGone, status]);
  if (isClosed) return null;

  /** Doesn't wait for the server, which drops an absent player by itself. */
  const leave = () => {
    group.leave();
    onExit();
  };

  if (phase.kind === 'waiting') {
    return <GroupRoom group={group} isExpired={phase.isExpired} onLeave={leave} />;
  }
  const round = phase.kind === 'reveal' ? phase.round : view.rounds.at(-1);
  if (phase.kind === 'result' || !round) {
    return <Ranking players={view.players} mySeat={view.mySeat} />;
  }
  return <GroupScreen group={group} round={round} onLeave={leave} />;
}
