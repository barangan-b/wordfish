import type { DuelRound, DuelView, EndReason } from './types.ts';

type Result = NonNullable<DuelView['result']>;

/** What to call the end of a match, and why it ended. */
export function resultText({ winner, reason }: Result, name: string) {
  let title = reason === 'rounds' ? 'Draw' : 'No winner';
  if (winner) title = winner === 'me' ? 'You win' : `${name} wins`;
  const loser = winner === 'me' ? name : 'You';
  const details: Record<EndReason, string> = {
    points: 'First to 5 points',
    rounds: winner ? 'Ahead after the last round' : 'Level after the last round',
    left: `${loser} left`,
    disconnected: `${loser} lost connection`,
    abandoned: 'Both players lost connection',
    cancelled: 'The room was closed',
  };
  return { title, detail: details[reason] };
}

export function roundWinnerText({ winner }: DuelRound, name: string): string {
  if (winner === 'me') return 'You got it first';
  return winner === 'them' ? `${name} got it first` : 'Nobody got it';
}
