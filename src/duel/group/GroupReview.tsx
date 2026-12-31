import { useEffect, useMemo, useRef, useState } from 'react';
import { Choices } from '../../components/Choices.tsx';
import { MAX_GUESSES } from '../../game/gameReducer.ts';
import type { ReviewState } from '../../worker/useReviews.ts';
import { Accuracy, Guesses } from '../DuelReview.tsx';
import { matchAccuracy } from '../matchAccuracy.ts';
import type { GroupRound, GroupView } from '../types.ts';
import { groupGameId, groupGames } from './groupGames.ts';
import { count } from './standing.ts';

interface GroupReviewProps {
  view: GroupView;
  reviews: Map<string, ReviewState[]>;
}

/** This player's guesses, rated as in solo play, one round at a time. */
export function GroupReview({ view, reviews }: GroupReviewProps) {
  const rounds = view.rounds.filter(({ word }) => word !== null);
  const games = useMemo(() => new Map(groupGames(view).map((game) => [game.id, game])), [view]);
  const [number, setNumber] = useState(rounds[0].number);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);

  const round = rounds.find((each) => each.number === number) ?? rounds[0];
  const id = groupGameId(view.id, round.number);
  const played = rounds.map((each) => reviews.get(groupGameId(view.id, each.number)) ?? []);

  return (
    <section aria-label="Review" className="flex flex-col gap-4 border-t-2 border-line pt-4">
      <h2 ref={heading} tabIndex={-1} className="text-3xl font-semibold outline-none">
        Review
      </h2>
      <Accuracy name="Accuracy" value={matchAccuracy(played)} />
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className="text-xl">
          Round
        </span>
        <Choices
          legend="Round"
          options={rounds.map((each) => ({ value: each.number, label: String(each.number) }))}
          value={round.number}
          onPick={setNumber}
        />
      </div>
      <div>
        <h3 className="text-2xl font-semibold">{outcome(round)}</h3>
        <p className="text-xl text-muted">
          The word was <span className="text-ink">{round.word?.toUpperCase()}</span>
        </p>
      </div>
      <Guesses key={id} game={games.get(id)} reviews={reviews.get(id)} isTheirs={false} />
    </section>
  );
}

function outcome({ mine, myPlace, myPoints }: GroupRound): string {
  const missed = mine.length >= MAX_GUESSES ? 'Out of guesses' : 'Not solved';
  const how = myPlace === null ? missed : `Solved in ${mine.length}`;
  return `${how}: +${count(myPoints ?? 0, 'point')}`;
}
