import { useEffect, useMemo } from 'react';
import { useReviews } from '../worker/useReviews.ts';
import type { DuelApi } from './api.ts';
import { duelGames } from './duelGames.ts';
import { MatchScreen } from './MatchScreen.tsx';
import { ReadyCheck } from './ReadyCheck.tsx';
import { ResultScreen } from './ResultScreen.tsx';
import { rememberDuel } from './resume.ts';
import type { DuelView } from './types.ts';
import { useDuel } from './useDuel.ts';

/** How often to try again to open a rematch. */
const RETRY_EVERY = 1_000;

interface DuelMatchProps {
  vibration: boolean;
  api: DuelApi;
  initial: DuelView;
  /** Another match takes this one's place. */
  onMatch: (match: DuelView) => void;
  /** Back to the start screen, which may give a reason. */
  onExit: (reason?: string) => void;
  /** Looks for another stranger, saying what became of this one. */
  onSearch: (isHard: boolean, notice: string) => void;
  onHome: () => void;
}

const DUEL_OVER = 'That duel is over';

/** One match, from the ready check to the result. */
export function DuelMatch(props: DuelMatchProps) {
  const { vibration, api, initial, onMatch, onExit, onSearch, onHome } = props;
  const duel = useDuel(api, initial, vibration);
  const { view, phase } = duel;
  // Rounds are analyzed as they end, so the review is usually ready when the match is over.
  const reviews = useReviews(useMemo(() => duelGames(view), [view]));

  // Every heartbeat brings a new view, so the note stays fresh while the app is open.
  useEffect(() => rememberDuel(view), [view]);

  const { nextMatchId } = view;
  // biome-ignore lint/correctness/useExhaustiveDependencies: only when there is a rematch
  useEffect(() => {
    if (!nextMatchId) return;
    let timer: ReturnType<typeof setTimeout>;
    let isGone = false;
    const open = async () => {
      const reply = await api.getMatch(nextMatchId).catch(() => null);
      if (isGone) return;
      if (reply?.match) onMatch(reply.match);
      else timer = setTimeout(open, RETRY_EVERY);
    };
    open();
    return () => {
      isGone = true;
      clearTimeout(timer);
    };
  }, [nextMatchId]);

  const isClosed = view.result?.reason === 'cancelled';
  // biome-ignore lint/correctness/useExhaustiveDependencies: only when the room closes
  useEffect(() => {
    if (!isClosed) return;
    if (!view.isPublic) onExit('The room was closed');
    else if (view.them?.hasLeft) onSearch(view.isHard, 'The other player left');
    else if (view.me.isReady) onSearch(view.isHard, "The other player wasn't ready");
    else onExit("You weren't ready in time");
  }, [isClosed]);

  const { isGone } = duel;
  const isFinished = view.status === 'finished';
  // biome-ignore lint/correctness/useExhaustiveDependencies: only when the match is gone
  useEffect(() => {
    // A result stays up, because its review needs no server.
    if (isGone && !isFinished) onExit(DUEL_OVER);
  }, [isGone, isFinished]);
  if (isClosed) return null;

  /** Doesn't wait for the server, which drops an absent player by itself. */
  const leave = () => {
    duel.leave();
    onExit();
  };

  const goHome = () => {
    duel.leave();
    onHome();
  };

  if (!view.them) return null;
  if (phase.kind === 'waiting') {
    return (
      <ReadyCheck
        view={view}
        them={view.them}
        onReady={duel.ready}
        vibration={vibration}
        secondsLeft={phase.secondsLeft}
        isConnected={duel.isConnected}
        onCancel={leave}
      />
    );
  }

  const round = phase.kind === 'reveal' ? phase.round : view.rounds.at(-1);
  if (phase.kind === 'result' || !round) {
    return (
      <ResultScreen
        celebrate={initial.status !== 'finished' && view.result?.winner === 'me'}
        view={view}
        them={view.them}
        isConnected={duel.isConnected}
        reviews={reviews}
        onRematch={isGone ? () => onExit(DUEL_OVER) : duel.rematch}
        onHome={goHome}
      />
    );
  }
  return <MatchScreen duel={duel} them={view.them} round={round} onLeave={leave} />;
}
