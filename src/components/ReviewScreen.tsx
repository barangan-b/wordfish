import { useEffect, useRef } from 'react';
import { gameAccuracy } from '../engine/accuracy.ts';
import type { MoveReview } from '../engine/review.ts';
import type { GameState } from '../game/gameReducer.ts';
import type { ReviewState } from '../worker/useReviews.ts';
import { MoveCard } from './MoveCard.tsx';
import { resultTitle } from './ResultPanel.tsx';

interface ReviewScreenProps {
  game: GameState;
  reviews: ReviewState[];
  onPlayAgain: () => void;
}

export function ReviewScreen({ game, reviews, onPlayAgain }: ReviewScreenProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    // Starts keyboard and screen reader users at the top of the new screen.
    window.scrollTo(0, 0);
    heading.current?.focus();
  }, []);

  return (
    <section aria-label="Review" className="flex w-full max-w-lg flex-col gap-4">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h2 ref={heading} tabIndex={-1} className="text-3xl font-semibold outline-none">
            {resultTitle(game)}
          </h2>
          <p className="text-xl text-muted">
            The word was <span className="text-ink">{game.answer.toUpperCase()}</span>
          </p>
        </div>
        <Accuracy reviews={reviews} />
      </div>
      <ol className="flex flex-col gap-3">
        {game.guesses.map((guess, i) => (
          <MoveCard
            key={guess + String(i)}
            number={i + 1}
            guess={guess}
            answer={game.answer}
            review={reviews[i]}
          />
        ))}
      </ol>
      <button type="button" className="action action-main self-center" onClick={onPlayAgain}>
        Play again
      </button>
    </section>
  );
}

function Accuracy({ reviews }: { reviews: ReviewState[] }) {
  const done = reviews.filter((review): review is MoveReview => typeof review === 'object');
  const isComplete = done.length === reviews.length;
  if (!isComplete) {
    return reviews.includes('failed') ? null : <p className="text-xl text-muted">Analyzing</p>;
  }
  return (
    <p className="text-right">
      <span className="block text-muted">Accuracy</span>
      <span className="block text-5xl leading-none font-semibold">
        {gameAccuracy(done.map(({ credit }) => credit)).toFixed(1)}%
      </span>
    </p>
  );
}
