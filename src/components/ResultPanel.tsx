import type { GameState } from '../game/gameReducer.ts';

interface ResultPanelProps {
  game: GameState;
  onReview: () => void;
  onPlayAgain: () => void;
}

export const resultTitle = (game: GameState): string =>
  game.status === 'won' ? `Solved in ${game.guesses.length}` : 'Out of guesses';

export function ResultPanel({ game, onReview, onPlayAgain }: ResultPanelProps) {
  return (
    <section
      aria-label="Result"
      className="rise flex w-full max-w-lg flex-col items-center gap-4 border-2 border-line bg-panel px-4 py-5 text-center"
    >
      <div>
        <h2 className="text-3xl font-semibold">{resultTitle(game)}</h2>
        <p className="text-xl text-muted">
          The word was <span className="text-ink">{game.answer.toUpperCase()}</span>
        </p>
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
