import { useEffect, useRef, useState } from 'react';
import { Swordfish } from '../components/Swordfish.tsx';
import type { ReviewState } from '../worker/useReviews.ts';
import { DuelReview } from './DuelReview.tsx';
import { resultText } from './resultText.ts';
import type { DuelPlayer, DuelView } from './types.ts';

interface ResultScreenProps {
  celebrate: boolean;
  view: DuelView;
  them: DuelPlayer;
  isConnected: boolean;
  reviews: Map<string, ReviewState[]>;
  onRematch: () => void;
  onHome: () => void;
}

export function ResultScreen(props: ResultScreenProps) {
  const { view, them, isConnected, reviews, onRematch, onHome } = props;
  const { me, result } = view;
  const [isReviewing, setIsReviewing] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    window.scrollTo(0, 0);
    heading.current?.focus();
  }, []);

  const { title, detail } = resultText(result ?? { winner: null, reason: 'abandoned' }, them.name);
  const hasGuesses = [...reviews.values()].some((guesses) => guesses.length > 0);
  const canReview = hasGuesses && !isReviewing;

  return (
    <main className="mx-auto flex max-w-lg flex-col gap-5 px-3 pt-6 pb-8">
      <section aria-label="Result" className="flex flex-col items-center gap-4 text-center">
        <div className="flex items-center gap-3">
          {props.celebrate && !isReviewing && <Swordfish pose="win" />}
          <div>
            <h1 ref={heading} tabIndex={-1} className="text-4xl font-semibold outline-none">
              {title}
            </h1>
            <p className="text-xl text-muted">{detail}</p>
          </div>
        </div>
        {/* biome-ignore lint/a11y/useSemanticElements: a fieldset is for form controls */}
        <div role="group" aria-label="Score" className="score">
          <Points name="You" score={me.score} className="items-end text-right" />
          <span className="text-5xl leading-none text-muted">–</span>
          <Points name={them.name} score={them.score} className="items-start text-left" />
        </div>
        <div className="flex flex-wrap justify-center gap-3">
          {canReview && (
            <button
              type="button"
              className="action action-main"
              onClick={() => setIsReviewing(true)}
            >
              See review
            </button>
          )}
          <button
            type="button"
            className="action"
            disabled={them.hasLeft || me.wantsRematch}
            onClick={onRematch}
          >
            Rematch
          </button>
          <button type="button" className="action" onClick={onHome}>
            Home
          </button>
        </div>
        {/* Keeps its height, so the review below doesn't jump. */}
        <p role="status" className="min-h-7 text-xl">
          {isConnected ? rematchText(view, them) : 'Reconnecting'}
        </p>
      </section>
      {isReviewing && <DuelReview view={view} name={them.name} reviews={reviews} />}
    </main>
  );
}

function Points({ name, score, className }: { name: string; score: number; className: string }) {
  return (
    <div className={`flex min-w-0 flex-col ${className}`}>
      <p className="max-w-full truncate text-xl text-muted">{name}</p>
      <p className="text-6xl leading-none font-semibold tabular-nums">{score}</p>
    </div>
  );
}

/** Where a rematch stands, or why there can't be one. */
function rematchText({ me, result }: DuelView, them: DuelPlayer): string {
  // The result already says so when leaving ended the match.
  if (them.hasLeft) return result?.reason === 'left' ? '' : `${them.name} left`;
  if (them.isAway) return `${them.name} isn't here`;
  if (me.wantsRematch) return `Waiting for ${them.name}`;
  return them.wantsRematch ? `${them.name} wants a rematch` : '';
}
