import { playedRows } from '../game/tiles.ts';
import type { ReviewableGame, ReviewState } from '../worker/useReviews.ts';
import { MoveCard } from './MoveCard.tsx';

interface MoveListProps {
  game: ReviewableGame;
  reviews: ReviewState[];
  /** The guesses were made by a duel opponent. */
  isTheirs?: boolean;
}

/** One card for each guess of a game. */
export function MoveList({ game, reviews, isTheirs }: MoveListProps) {
  return (
    <ol className="flex flex-col gap-3">
      {playedRows(game.guesses, game.answer).map((row, i) => (
        <MoveCard
          key={row.word + String(i)}
          number={i + 1}
          row={row}
          isSolved={row.word === game.answer}
          review={reviews[i]}
          isTheirs={isTheirs}
        />
      ))}
    </ol>
  );
}
