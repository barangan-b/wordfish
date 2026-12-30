import type { CSSProperties } from 'react';
import type { PlayedRow, TileState } from '../game/tiles.ts';

export const STATE_LABELS: Record<TileState, string> = {
  correct: 'right spot',
  present: 'wrong spot',
  absent: 'not in the word',
};

/** Reads a played guess aloud, letter by letter. */
export const describeRow = ({ word, states }: PlayedRow): string =>
  states.map((state, i) => `${word[i].toUpperCase()} ${STATE_LABELS[state]}`).join(', ');

interface TileProps {
  letter?: string;
  state?: TileState;
  /** Place in the row, which staggers the reveal. */
  index: number;
}

export function Tile({ letter, state, index }: TileProps) {
  const name = letter?.toUpperCase() ?? 'Empty';
  return (
    <div
      role="img"
      aria-label={state ? `${name}, ${STATE_LABELS[state]}` : name}
      className="tile"
      data-state={state ?? (letter ? 'draft' : 'empty')}
      style={{ '--i': index } as CSSProperties}
    >
      {letter}
    </div>
  );
}
