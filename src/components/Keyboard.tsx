import { useContext } from 'react';
import type { TileState } from '../game/tiles.ts';
import { vibrate } from '../vibration.ts';
import { EnterOnRight } from './enterOnRight.ts';
import { STATE_LABELS } from './Tile.tsx';
import { useTouchKeys } from './useTouchKeys.ts';

interface KeyboardProps {
  vibration: boolean;
  states: Map<string, TileState>;
  onLetter: (letter: string) => void;
  onDelete: () => void;
  onEnter: () => void;
}

const LETTER_ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];

export function Keyboard({ vibration, states, onLetter, onDelete, onEnter }: KeyboardProps) {
  const enterOnRight = useContext(EnterOnRight);
  const ref = useTouchKeys();
  const enter = <Key label="Enter" onPress={onEnter} isWide />;
  const remove = (
    <Key
      label="Delete"
      onPress={() => {
        vibrate(vibration, 'key');
        onDelete();
      }}
      isWide
    />
  );
  return (
    <section ref={ref} aria-label="Keyboard" className="keyboard">
      {LETTER_ROWS.map((letters, i) => (
        <div key={letters} className={`flex gap-1 ${i === 1 ? 'px-[5%]' : ''}`}>
          {i === 2 && (enterOnRight ? remove : enter)}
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
          {i === 2 && (enterOnRight ? enter : remove)}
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
