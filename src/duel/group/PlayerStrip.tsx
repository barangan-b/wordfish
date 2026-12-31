import { MAX_GUESSES } from '../../game/gameReducer.ts';
import { MiniBoard } from './MiniBoard.tsx';
import { shortNames } from './shortNames.ts';
import { MARKS, type Standing } from './standing.ts';

interface PlayerStripProps {
  others: Standing[];
  /** Once the keyboard isn't needed, everyone's board takes its place. */
  isLarge?: boolean;
}

const STEPS = Array.from({ length: MAX_GUESSES }, (_, i) => i);

/** The other players on a phone or tablet, always in the same order. It can't be pressed. */
export function PlayerStrip({ others, isLarge = false }: PlayerStripProps) {
  const short = shortNames(others.map(({ player }) => player.name));
  return (
    <ul aria-label="Players" className={isLarge ? 'group-boards' : 'group-strip'}>
      {others.map(({ player, colors, state, text }, i) => (
        <li key={player.seat} data-state={state}>
          <span className="sr-only">
            {player.name}, {text}
          </span>
          <div aria-hidden="true">
            <MiniBoard colors={colors.join('')} />
            <p className="long-name">
              {MARKS[state]} {player.name}
            </p>
            <p className="short-name">
              {short[i]}
              <span className="text-xs">{MARKS[state]}</span>
            </p>
            <div className="steps">
              {STEPS.map((step) => (
                <span key={step} data-filled={step < colors.length} />
              ))}
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
