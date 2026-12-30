import type { CSSProperties } from 'react';
import type { TileState } from '../game/tiles.ts';

export const STATE_LABELS: Record<TileState, string> = {
  correct: 'right spot',
  present: 'wrong spot',
  absent: 'not in the word',
};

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
