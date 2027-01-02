import { MAX_GUESSES } from '../../game/gameReducer.ts';
import { isSolved } from '../duelReducer.ts';
import type { GroupPlayer, GroupRound, GroupView } from '../types.ts';

/** How one of the others is doing in a round. */
export interface Standing {
  player: GroupPlayer;
  colors: string[];
  state: 'guessing' | 'solved' | 'out' | 'away' | 'left';
  /** In words, such as "3 of 6 guesses". */
  text: string;
}

/** Everyone but this player, in the order they joined. */
export function standings({ players, mySeat }: GroupView, round: GroupRound): Standing[] {
  return players
    .filter(({ seat }) => seat !== mySeat)
    .map((player) => {
      const board = round.boards.find(({ seat }) => seat === player.seat);
      const colors = board?.colors ?? [];
      const state = stateOf(player, colors);
      const text =
        state === 'guessing' ? `${colors.length} of ${MAX_GUESSES} guesses` : TEXTS[state];
      return { player, colors, state, text };
    });
}

function stateOf(player: GroupPlayer, colors: string[]): Standing['state'] {
  if (player.hasLeft) return 'left';
  if (isSolved(colors.at(-1))) return 'solved';
  if (colors.length >= MAX_GUESSES) return 'out';
  return player.isAway ? 'away' : 'guessing';
}

const TEXTS = { solved: 'solved', out: 'out of guesses', away: 'away', left: 'left' };

/** Beside a name, so a finish never shows by color alone. */
export const MARKS = { guessing: '', solved: '✓', out: '✕', away: '–', left: '–' };

export const isFinished = ({ state }: Standing): boolean => state === 'solved' || state === 'out';

/** Which of the others solved the word first, and so started the last call. */
export function firstSolver({ players }: GroupView, { boards }: GroupRound): GroupPlayer | null {
  const first = boards.find(({ place }) => place === 1);
  return players.find(({ seat }) => seat === first?.seat) ?? null;
}

/** The points that each seat won in a round. */
export function gainsIn(round: GroupRound, mySeat: number): Map<number, number> {
  const others = round.boards.map(({ seat, points }) => [seat, points ?? 0] as const);
  return new Map([[mySeat, round.myPoints ?? 0], ...others]);
}

/** How a round went for this player, and what it gave. */
export function outcome({ mine, myPlace, myPoints }: GroupRound): string {
  let how = mine.length >= MAX_GUESSES ? 'Out of guesses' : 'Not solved';
  if (myPlace !== null) how = `Solved ${myPlace === 1 ? 'first, ' : ''}in ${mine.length}`;
  return `${how}: +${count(myPoints ?? 0, 'point')}`;
}

/** 1st, 2nd, 3rd and so on, up to 10th. */
export const ordinal = (place: number): string =>
  `${place}${['st', 'nd', 'rd'][place - 1] ?? 'th'}`;

export const count = (amount: number, thing: string): string =>
  `${amount} ${thing}${amount === 1 ? '' : 's'}`;
