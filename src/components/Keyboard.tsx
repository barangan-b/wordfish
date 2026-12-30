import type { TileState } from '../game/tiles.ts';
import { vibrate } from '../vibration.ts';
import { STATE_LABELS } from './Tile.tsx';

interface KeyboardProps {
  vibration: boolean;
  states: Map<string, TileState>;
  onLetter: (letter: string) => void;
  onDelete: () => void;
  onEnter: () => void;
}

const LETTER_ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];

export function Keyboard({ vibration, states, onLetter, onDelete, onEnter }: KeyboardProps) {
  return (
    <section aria-label="Keyboard" className="flex w-full max-w-lg flex-col gap-1.5">
      {LETTER_ROWS.map((letters, i) => (
        <div key={letters} className={`flex gap-1.5 ${i === 1 ? 'px-[5%]' : ''}`}>
          {i === 2 && <Key label="Enter" onPress={onEnter} isWide />}
          {[...letters].map((letter) => (
            <Key
              key={letter}
              label={letter}
              state={states.get(letter)}
              onPress={() => {
                vibrate(vibration, 'key');
                onLetter(letter);
              }}
            />
          ))}
          {i === 2 && (
            <Key
              label="Delete"
              onPress={() => {
                vibrate(vibration, 'key');
                onDelete();
              }}
              isWide
            />
          )}
        </div>
      ))}
    </section>
  );
}

interface KeyProps {
  label: string;
  state?: TileState;
  onPress: () => void;
  isWide?: boolean;
}

function Key({ label, state, onPress, isWide = false }: KeyProps) {
  return (
    <button
      type="button"
      className={isWide ? 'key key-wide' : 'key'}
      data-state={state}
      aria-label={state ? `${label}, ${STATE_LABELS[state]}` : label}
      // Keeps focus off clicked keys, so a physical Enter still submits the guess.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onPress}
    >
      {label}
    </button>
  );
}
