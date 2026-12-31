import { useEffect, useMemo } from 'react';
import { useReviews } from '../../worker/useReviews.ts';
import type { DuelApi } from '../api.ts';
import { NO_ANSWER, problemText } from '../problems.ts';
import { rememberDuel } from '../resume.ts';
import { type DuelView, type GroupView, matchIn, type ProblemCode } from '../types.ts';
import { GroupResult } from './GroupResult.tsx';
import { GroupRoom } from './GroupRoom.tsx';
import { GroupScreen } from './GroupScreen.tsx';
import { groupGames } from './groupGames.ts';
import { useGroup } from './useGroup.ts';

interface GroupMatchProps {
  vibration: boolean;
  api: DuelApi;
  initial: GroupView;
  /** Said in the room while nobody else is there. */
  notice: string;
  /** Another match takes this one's place: a new room, or a duel if only two players started. */
  onMatch: (match: DuelView | GroupView, notice?: string) => void;
  /** Back to the start screen, which may give a reason. */
  onExit: (reason?: string) => void;
  onHome: () => void;
}

const MATCH_OVER = 'That match is over';

/** Why Play again led to an empty room and not to the others. */
const APART: Partial<Record<ProblemCode, string>> = {
  started: 'The others have already started, so this is a new room',
  'room-full': "The others' room is full, so this is a new one",
};

/** One group, from the room to the result. */
export function GroupMatch(props: GroupMatchProps) {
  const { vibration, api, initial, notice, onMatch, onExit, onHome } = props;
  const group = useGroup(api, initial, vibration, (duel) => onMatch(duel));
  const { view, phase, isGone } = group;
  // Rounds are analyzed as they end, so the review is usually ready when the match is over.
  const reviews = useReviews(useMemo(() => groupGames(view), [view]));

  // Every heartbeat brings a new view, so the note stays fresh while the app is open.
  useEffect(() => rememberDuel(view), [view]);

  const isClosed = view.result?.reason === 'cancelled';
  const { status } = view;
  // biome-ignore lint/correctness/useExhaustiveDependencies: only when the room or match is gone
  useEffect(() => {
    if (isClosed) onExit('The room was closed');
    else if (isGone && status === 'waiting') onExit("You're no longer in that room");
    // A result stays up, because its review needs no server.
    else if (isGone && status === 'playing') onExit(MATCH_OVER);
  }, [isClosed, isGone, status]);
  if (isClosed) return null;

  /** Doesn't wait for the server, which drops an absent player by itself. */
  const leave = () => {
    group.leave();
    onExit();
  };

  /** Resolves to why there is no new room. */
  const playAgain = async (): Promise<string> => {
    const reply = await api.playAgain(view.id).catch(() => null);
    if (!reply) return NO_ANSWER;
    const next = matchIn(reply);
    if (next && next.id !== view.id) onMatch(next, reply.problem && APART[reply.problem]);
    else if (reply.problem === 'no-match') onExit(MATCH_OVER);
    else if (reply.problem) return problemText(reply.problem);
    return '';
  };

  if (phase.kind === 'waiting') {
    return (
      <GroupRoom
        vibration={vibration}
        group={group}
        isExpired={phase.isExpired}
        notice={notice}
        onLeave={leave}
      />
    );
  }
  const round = phase.kind === 'reveal' ? phase.round : view.rounds.at(-1);
  if (phase.kind === 'result' || !round) {
    return (
      <GroupResult
        group={group}
        reviews={reviews}
        celebrate={initial.status !== 'finished'}
        onPlayAgain={playAgain}
        onHome={() => {
          group.leave();
          onHome();
        }}
      />
    );
  }
  return <GroupScreen group={group} round={round} onLeave={leave} />;
}
