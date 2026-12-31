import type { GroupPlayer } from '../types.ts';

interface RankingProps {
  players: GroupPlayer[];
  mySeat: number;
  /** The points won by each seat in the last round. Left out of the final ranking. */
  gains?: Map<number, number>;
}

/** Best first. Equal players share a place, and stay in the order they joined. */
export const byPlace = (players: GroupPlayer[]): GroupPlayer[] =>
  players.toSorted((a, b) => a.place - b.place);

/** Everyone's place and points. More than five players take two columns. */
export function Ranking({ players, mySeat, gains }: RankingProps) {
  const rows = players.length > 5 ? Math.ceil(players.length / 2) : players.length;
  return (
    <ol
      aria-label="Ranking"
      className="ranking"
      data-wide={players.length > 5}
      style={{ gridTemplateRows: `repeat(${rows}, minmax(min-content, 2.5rem))` }}
    >
      {byPlace(players).map(({ seat, name, score, place, hasLeft }) => (
        <li key={seat} aria-current={seat === mySeat || undefined}>
          <span className="place">{hasLeft ? '–' : place}</span>
          <span className="truncate">
            {seat === mySeat ? 'You' : name}
            <span className="sr-only">, </span>
          </span>
          <span className="font-semibold tabular-nums">
            {score}
            <span className="sr-only"> points</span>
          </span>
          {(gains || hasLeft) && (
            <span className="gain">{hasLeft ? 'Left' : `+${gains?.get(seat) ?? 0}`}</span>
          )}
        </li>
      ))}
    </ol>
  );
}
