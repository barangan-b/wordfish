import type { GroupPlayer } from '../types.ts';
import { MiniBoard } from './MiniBoard.tsx';
import { byPlace } from './Ranking.tsx';
import { count, MARKS, type Standing } from './standing.ts';

interface PlayerListProps {
  players: GroupPlayer[];
  mySeat: number;
  others: Standing[];
  /** The points won, between rounds. */
  gains: Map<number, number> | null;
}

/** Everyone beside the board on a wide screen. Only re-sorts between rounds, with the places. */
export function PlayerList({ players, mySeat, others, gains }: PlayerListProps) {
  return (
    <ul aria-label="Players" className="group-list">
      {byPlace(players).map((player) => {
        const { seat, name, score, place, hasLeft } = player;
        const standing = others.find((other) => other.player === player);
        const state = standing?.state;
        const isQuiet = state === 'away' || state === 'left';
        const points = `${count(score, 'point')}${gains && !hasLeft ? ` (+${gains.get(seat) ?? 0})` : ''}`;
        return (
          <li key={seat} aria-current={seat === mySeat || undefined} data-state={state}>
            <span className="place">{hasLeft ? '–' : place || ''}</span>
            <div className="min-w-0">
              {standing && (
                <span className="sr-only">
                  {name}, {gains && !isQuiet ? '' : `${standing.text}, `}
                </span>
              )}
              <p aria-hidden={standing && true} className="truncate leading-5.5">
                {standing ? name : 'You'} {!gains && state && !isQuiet && MARKS[state]}
              </p>
              <p className="detail">
                {isQuiet && (
                  <span aria-hidden="true">{state === 'left' ? 'Left, ' : 'Away, '}</span>
                )}
                {points}
              </p>
            </div>
            {standing && <MiniBoard colors={standing.colors.join('')} />}
          </li>
        );
      })}
    </ul>
  );
}
