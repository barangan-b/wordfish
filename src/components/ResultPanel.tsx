import { type GameState, hasGivenUp } from '../game/gameReducer.ts';
import { Swordfish } from './Swordfish.tsx';

interface ResultPanelProps {
  game: GameState;
  celebrate: boolean;
  onReview: () => void;
  onPlayAgain: () => void;
}

export function resultTitle(game: GameState): string {
  if (game.status === 'won') return `Solved in ${game.guesses.length}`;
  return hasGivenUp(game) ? 'You gave up' : 'Out of guesses';
}

export function ResultPanel({ game, celebrate, onReview, onPlayAgain }: ResultPanelProps) {
  return (
    <section
      aria-label="Result"
      data-given-up={hasGivenUp(game)}
      className="result flex w-full max-w-lg flex-col items-center justify-center gap-2 border-2 border-line bg-panel px-2 text-center"
    >
      <div className="flex items-center gap-3">
        {celebrate && <Swordfish pose="win" />}
        <div>
          <h2 className="text-3xl font-semibold">{resultTitle(game)}</h2>
          <p className="text-xl text-muted">
            The word was <span className="text-ink">{game.answer.toUpperCase()}</span>
          </p>
        </div>
      </div>
      <div className="flex flex-wrap justify-center gap-3">
        <button type="button" className="action action-main" onClick={onReview}>
          See review
        </button>
        <button type="button" className="action" onClick={onPlayAgain}>
          Play again
        </button>
      </div>
    </section>
  );
}
