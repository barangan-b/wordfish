import { WORD_LENGTH } from '../game/gameReducer.ts';
import { tileStates } from '../game/tiles.ts';
import { Tile } from './Tile.tsx';

interface WordRowProps {
  label: string;
  word: string;
  /** Colors the word against this answer. Leave out while the word is being typed. */
  answer?: string;
  className?: string;
}

const SLOTS = Array.from({ length: WORD_LENGTH }, (_, i) => i);

export function WordRow({ label, word, answer, className = '' }: WordRowProps) {
  const states = answer ? tileStates(word, answer) : [];
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset is for form controls, not a row of tiles
    <div role="group" aria-label={label} className={`flex gap-1.5 ${className}`}>
      {SLOTS.map((i) => (
        <Tile key={i} index={i} letter={word[i]} state={states[i]} />
      ))}
    </div>
  );
}
