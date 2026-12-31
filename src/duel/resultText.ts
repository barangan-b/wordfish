import type { DuelRound, DuelView, EndReason } from './types.ts';

/** Five letters in the right spot. */
const SOLVED = '22222';

type Result = NonNullable<DuelView['result']>;

/** What to call the end of a match, and why it ended. */
export function resultText({ winner, reason }: Result, name: string) {
  let title = reason === 'rounds' ? 'Draw' : 'No winner';
  if (winner) title = winner === 'me' ? 'You win' : `${name} wins`;
  const loser = winner === 'me' ? name : 'You';
  const details: Record<EndReason, string> = {
    points: 'First to 5 points',
    rounds: winner ? 'Most points after the last round' : 'Same points after the last round',
    left: `${loser} left`,
    disconnected: `${loser} lost connection`,
    abandoned: 'Both players lost connection',
    cancelled: 'The room was closed',
  };
  return { title, detail: details[reason] };
}

/** Who got the point, and whether they solved the word or the other player ran out of guesses. */
export function roundWinnerText({ winner, mine, theirs }: DuelRound, name: string): string {
  if (!winner) return 'Nobody got it';
  const isMine = winner === 'me';
  const isSolved = (isMine ? mine : theirs).at(-1)?.colors === SOLVED;
  if (isSolved) return `${isMine ? 'You' : name} got it first`;
  return isMine
    ? `${name} is out of guesses, so you get the point`
    : `You are out of guesses, so ${name} gets the point`;
}
