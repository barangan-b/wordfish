import { WORD_LENGTH } from '../game/gameReducer.ts';
import type { TileState } from '../game/tiles.ts';
import { Tile } from './Tile.tsx';

interface WordRowProps {
  label: string;
  word: string;
  /** Leave out while the word is being typed. */
  states?: TileState[];
  className?: string;
}

const SLOTS = Array.from({ length: WORD_LENGTH }, (_, i) => i);

export function WordRow({ label, word, states = [], className = '' }: WordRowProps) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset is for form controls, not a row of tiles
    <div role="group" aria-label={label} className={`flex gap-1.5 ${className}`}>
      {SLOTS.map((i) => (
        <Tile key={i} index={i} letter={word[i]} state={states[i]} />
      ))}
    </div>
  );
}
