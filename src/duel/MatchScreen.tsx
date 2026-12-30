import type { Duel } from './useDuel.ts';

export function MatchScreen({ duel }: { duel: Duel }) {
  return <p>Round {duel.view.rounds.at(-1)?.number}</p>;
}
