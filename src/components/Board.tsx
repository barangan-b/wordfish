import { type GameState, MAX_GUESSES } from '../game/gameReducer.ts';
import { WordRow } from './WordRow.tsx';

interface BoardProps {
  game: GameState;
  /** Index of the row that was just played, or -1. Only that row flips. */
  revealedRow: number;
}

const ROWS = Array.from({ length: MAX_GUESSES }, (_, i) => i);

export function Board({ game, revealedRow }: BoardProps) {
  const { guesses, draft, answer, rejections } = game;
  return (
    <section aria-label="Board" className="flex flex-col items-center gap-1.5">
      {ROWS.map((i) => {
        const label = `Guess ${i + 1}`;
        if (i < guesses.length) {
          return (
            <WordRow
              key={i}
              label={label}
              word={guesses[i]}
              answer={answer}
              className={i === revealedRow ? 'row-reveal' : ''}
            />
          );
        }
        const isCurrent = i === guesses.length;
        return (
          <WordRow
            // A new key replays the shake on every refusal.
            key={isCurrent ? `${i}-${rejections}` : i}
            label={label}
            word={isCurrent ? draft : ''}
            className={isCurrent && rejections > 0 ? 'row-refused' : ''}
          />
        );
      })}
    </section>
  );
}
