import { useEffect } from 'react';
import type { DuelApi } from './api.ts';
import { MatchScreen } from './MatchScreen.tsx';
import type { DuelView } from './types.ts';
import { useDuel } from './useDuel.ts';
import { WaitingRoom } from './WaitingRoom.tsx';

interface DuelMatchProps {
  api: DuelApi;
  initial: DuelView;
  /** Another match takes this one's place. */
  onMatch: (match: DuelView) => void;
  /** Back to the start screen, which may give a reason. */
  onExit: (reason?: string) => void;
  onHome: () => void;
}

/** One match, from the waiting room to the result. */
export function DuelMatch({ api, initial, onMatch, onExit, onHome }: DuelMatchProps) {
  const duel = useDuel(api, initial);
  const { view, phase } = duel;

  const isClosed = view.result?.reason === 'cancelled';
  // biome-ignore lint/correctness/useExhaustiveDependencies: only when the room closes
  useEffect(() => {
    if (isClosed) onExit('The room was closed');
  }, [isClosed]);
  if (isClosed) return null;

  /** Doesn't wait for the server, which drops an absent player by itself. */
  const leave = () => {
    duel.leave();
    onExit();
  };

  if (phase.kind === 'waiting') {
    return (
      <WaitingRoom
        view={view}
        isExpired={phase.isExpired}
        onRenew={async () => {
          const reply = await api.createRoom(view.me.name, view.isHard).catch(() => null);
          if (reply?.match) onMatch(reply.match);
        }}
        onCancel={leave}
        onHome={() => {
          duel.leave();
          onHome();
        }}
      />
    );
  }

  const round = phase.kind === 'reveal' ? phase.round : view.rounds.at(-1);
  if (phase.kind === 'result' || !round || !view.them) return <p>The duel is over</p>;
  return <MatchScreen duel={duel} them={view.them} round={round} onLeave={leave} />;
}
