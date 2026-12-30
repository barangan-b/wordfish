import type { DuelGuess } from '../duel/types.ts';
import { MAX_GUESSES, WORD_LENGTH } from '../game/gameReducer.ts';
import { rowFromColors, STATES } from '../game/tiles.ts';
import { WordRow } from './WordRow.tsx';

interface ColorBoardProps {
  /** Whose board it is. */
  name: string;
  guesses: DuelGuess[];
}

const ROWS = Array.from({ length: MAX_GUESSES }, (_, i) => i);
const SPOTS = Array.from({ length: WORD_LENGTH }, (_, i) => i);

/** A duel opponent's board: colors only, until the round ends and the words are known. */
export function ColorBoard({ name, guesses }: ColorBoardProps) {
  return (
    <section aria-label={`${name}'s board`} className="flex flex-col items-center gap-1.5">
      {ROWS.map((i) => {
        const guess = guesses[i];
        if (guess?.word) {
          const { word, states } = rowFromColors(guess.word, guess.colors);
          return <WordRow key={i} label={`${name}, guess ${i + 1}`} word={word} states={states} />;
        }
        return (
          <div
            key={i}
            role="img"
            aria-label={`${name}, guess ${i + 1}: ${guess ? summary(guess.colors) : 'not played'}`}
            className="flex gap-1.5"
          >
            {SPOTS.map((spot) => (
              <div
                key={spot}
                className="tile"
                data-state={guess ? STATES[Number(guess.colors[spot])] : 'empty'}
              />
            ))}
          </div>
        );
      })}
    </section>
  );
}

/** Colors in words, such as "1 right spot, 2 wrong spot". */
function summary(colors: string): string {
  const count = (digit: string) => colors.split(digit).length - 1;
  const parts = [
    count('2') > 0 && `${count('2')} right spot`,
    count('1') > 0 && `${count('1')} wrong spot`,
  ].filter(Boolean);
  return parts.join(', ') || 'no letters found';
}
