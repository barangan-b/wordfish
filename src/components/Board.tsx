import { MAX_GUESSES } from '../game/gameReducer.ts';
import type { PlayedRow } from '../game/tiles.ts';
import { WordRow } from './WordRow.tsx';

interface BoardProps {
  rows: PlayedRow[];
  /** Letters typed so far for the next guess. */
  draft: string;
  /** Counts refused words, so each refusal can replay the shake. */
  rejections: number;
  /** Index of the row that was just played, or -1. Only that row flips. */
  revealedRow: number;
}

const ROWS = Array.from({ length: MAX_GUESSES }, (_, i) => i);

export function Board({ rows, draft, rejections, revealedRow }: BoardProps) {
  return (
    <section aria-label="Board" className="flex flex-col items-center gap-1.5">
      {ROWS.map((i) => {
        const label = `Guess ${i + 1}`;
        if (i < rows.length) {
          return (
            <WordRow
              key={i}
              label={label}
              word={rows[i].word}
              states={rows[i].states}
              className={i === revealedRow ? 'row-reveal' : ''}
            />
          );
        }
        const isCurrent = i === rows.length;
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
