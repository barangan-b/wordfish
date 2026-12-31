import { memo } from 'react';
import { MAX_GUESSES, WORD_LENGTH } from '../../game/gameReducer.ts';
import { STATES } from '../../game/tiles.ts';

/** Part of a cell that its square fills. The rest is the gap. */
const SIZE = 0.88;

/** Someone else's colors. For screen readers, the entry around it says the same in words. */
export const MiniBoard = memo(function MiniBoard({ colors }: { colors: string }) {
  return (
    // One shape per color, because a full room has nine of these on a phone.
    <svg aria-hidden="true" viewBox={`0 0 ${WORD_LENGTH} ${MAX_GUESSES}`} className="mini-board">
      <path d={squares(colors.padEnd(WORD_LENGTH * MAX_GUESSES), ' ')} />
      {STATES.map((state, digit) => (
        <path key={state} data-state={state} d={squares(colors, String(digit))} />
      ))}
    </svg>
  );
});

/** Draws the squares whose color is this digit. */
const squares = (colors: string, digit: string): string =>
  Array.from(colors, (color, i) =>
    color === digit
      ? `M${i % WORD_LENGTH} ${Math.floor(i / WORD_LENGTH)}h${SIZE}v${SIZE}h-${SIZE}z`
      : '',
  ).join('');
