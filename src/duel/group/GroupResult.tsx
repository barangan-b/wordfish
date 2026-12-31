import { useEffect, useRef, useState } from 'react';
import { Swordfish } from '../../components/Swordfish.tsx';
import type { ReviewState } from '../../worker/useReviews.ts';
import { GroupReview } from './GroupReview.tsx';
import { groupResult } from './groupResult.ts';
import { Ranking } from './Ranking.tsx';
import type { Group } from './useGroup.ts';

interface GroupResultProps {
  group: Group;
  reviews: Map<string, ReviewState[]>;
  /** Not when the app was opened after the match. */
  celebrate: boolean;
  /** Opens a new room, or resolves to why it couldn't. */
  onPlayAgain: () => Promise<string>;
  onHome: () => void;
}

export function GroupResult({ group, reviews, celebrate, onPlayAgain, onHome }: GroupResultProps) {
  const { view, isConnected } = group;
  const [isReviewing, setIsReviewing] = useState(false);
  const [isAsking, setIsAsking] = useState(false);
  const [problem, setProblem] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    window.scrollTo(0, 0);
    heading.current?.focus();
  }, []);

  const { title, detail, isWin } = groupResult(view);
  const hasGuesses = [...reviews.values()].some((guesses) => guesses.length > 0);

  const playAgain = async () => {
    setProblem('');
    setIsAsking(true);
    setProblem(await onPlayAgain());
    setIsAsking(false);
  };

  return (
    <main className="mx-auto flex max-w-lg flex-col gap-4 px-3 py-2">
      <section aria-label="Result" className="flex flex-col items-center gap-3 text-center">
        <div className="flex items-center gap-3">
          {celebrate && isWin && !isReviewing && <Swordfish pose="win" />}
          <div>
            <h1 ref={heading} tabIndex={-1} className="text-4xl font-semibold outline-none">
              {title}
            </h1>
            {detail && <p className="text-xl text-muted">{detail}</p>}
          </div>
        </div>
        <div className="w-full text-left text-lg">
          <Ranking players={view.players} mySeat={view.mySeat} />
        </div>
        <div className="flex flex-wrap justify-center gap-3">
          {hasGuesses && !isReviewing && (
            <button
              type="button"
              className="action action-main"
              onClick={() => setIsReviewing(true)}
            >
              See review
            </button>
          )}
          <button type="button" className="action" disabled={isAsking} onClick={playAgain}>
            Play again
          </button>
          <button type="button" className="action" onClick={onHome}>
            Home
          </button>
        </div>
        {/* Keeps its height, so the review below doesn't jump. */}
        <p role="status" className="min-h-7 text-xl">
          {problem || (isConnected ? '' : 'Reconnecting')}
        </p>
      </section>
      {isReviewing && <GroupReview view={view} reviews={reviews} />}
    </main>
  );
}
