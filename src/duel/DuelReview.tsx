import { useEffect, useMemo, useRef, useState } from 'react';
import { Choices } from '../components/Choices.tsx';
import { MoveList } from '../components/MoveList.tsx';
import type { ReviewableGame, ReviewState } from '../worker/useReviews.ts';
import { duelGameId, duelGames } from './duelGames.ts';
import { matchAccuracy } from './matchAccuracy.ts';
import { roundWinnerText } from './resultText.ts';
import type { DuelView, Side } from './types.ts';

interface DuelReviewProps {
  view: DuelView;
  /** The other player's name. */
  name: string;
  reviews: Map<string, ReviewState[]>;
}

/** Both players' guesses, rated as in solo play, one round at a time. */
export function DuelReview({ view, name, reviews }: DuelReviewProps) {
  const rounds = view.rounds.filter(({ word }) => word !== null);
  const games = useMemo(() => new Map(duelGames(view).map((game) => [game.id, game])), [view]);
  const [number, setNumber] = useState(rounds[0].number);
  const [side, setSide] = useState<Side>('me');
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);

  const round = rounds.find((each) => each.number === number) ?? rounds[0];
  const id = duelGameId(view.id, round.number, side);
  const accuracyOf = (player: Side) =>
    matchAccuracy(
      rounds.map((each) => reviews.get(duelGameId(view.id, each.number, player)) ?? []),
    );

  return (
    <section aria-label="Review" className="flex flex-col gap-4 border-t-2 border-line pt-4">
      <h2 ref={heading} tabIndex={-1} className="text-3xl font-semibold outline-none">
        Review
      </h2>
      {/* biome-ignore lint/a11y/useSemanticElements: a fieldset is for form controls */}
      <div role="group" aria-label="Accuracy" className="grid grid-cols-2 gap-3">
        <Accuracy name="You" value={accuracyOf('me')} />
        <Accuracy name={name} value={accuracyOf('them')} />
      </div>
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
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="text-2xl font-semibold">{roundWinnerText(round, name)}</h3>
          <p className="text-xl text-muted">
            The word was <span className="text-ink">{round.word?.toUpperCase()}</span>
          </p>
        </div>
        <Choices
          legend="Guesses by"
          options={[
            { value: 'me' as Side, label: 'You' },
            { value: 'them' as Side, label: name },
          ]}
          value={side}
          onPick={setSide}
        />
      </div>
      <Guesses key={id} game={games.get(id)} reviews={reviews.get(id)} isTheirs={side === 'them'} />
    </section>
  );
}

interface GuessesProps {
  game: ReviewableGame | undefined;
  reviews: ReviewState[] | undefined;
  isTheirs: boolean;
}

export function Guesses({ game, reviews, isTheirs }: GuessesProps) {
  if (!game || !reviews || game.guesses.length === 0) {
    return <p className="text-xl text-muted">No guesses in this round</p>;
  }
  return <MoveList game={game} reviews={reviews} isTheirs={isTheirs} />;
}

export function Accuracy({
  name,
  value,
}: {
  name: string;
  value: ReturnType<typeof matchAccuracy>;
}) {
  let text = 'No guesses';
  if (value === 'pending') text = 'Checking';
  else if (value === 'failed') text = "Couldn't rate";
  else if (value !== null) text = `${value.toFixed(1)}%`;
  return (
    <div className="min-w-0 border-2 border-line bg-panel px-4 py-3">
      <p className="truncate text-lg text-muted">{name}</p>
      {/* One height for numbers and words, so nothing moves when the number arrives. */}
      <p
        className={`flex h-10 items-center font-semibold ${typeof value === 'number' ? 'text-4xl' : 'text-xl'}`}
      >
        {text}
      </p>
    </div>
  );
}
