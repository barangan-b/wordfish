import type { Badge } from '../engine/classifier.ts';
import type { Learned } from '../engine/clues.ts';
import type { MoveReview, Suggestion } from '../engine/review.ts';

export const BADGE_NAMES: Record<Badge, string> = {
  brilliant: 'Brilliant',
  great: 'Great',
  best: 'Best',
  book: 'Book',
  good: 'Good',
  inaccuracy: 'Inaccuracy',
  mistake: 'Mistake',
  blunder: 'Blunder',
};

export interface DescriptionRow {
  label: string;
  value: string;
  /** Shown as an icon beside the value. */
  badge?: Badge;
}

export interface MoveDescription {
  headline: string;
  isSolved: boolean;
  rows: DescriptionRow[];
}

const GREAT_REASON = 'Why it’s Great';

/**
 * Turns the engine's numbers into the words shown on a review card. `isTheirs` is for a duel
 * opponent's guess.
 */
export function describeMove(
  move: MoveReview,
  isSolved: boolean,
  isTheirs = false,
): MoveDescription {
  const badgeName = BADGE_NAMES[move.badge];
  if (isSolved) {
    return {
      headline: 'Solved',
      isSolved,
      rows: [
        { label: 'Rated as a move', value: badgeName, badge: move.badge },
        move.badge === 'great'
          ? { label: GREAT_REASON, value: `Solved from ${move.candidateCount} answers` }
          : { label: 'Possible answers', value: `${move.candidateCount} before this guess` },
      ],
    };
  }

  const rows: DescriptionRow[] = [
    move.badge === 'great'
      ? { label: GREAT_REASON, value: `Cut ${move.candidateCount} answers to 1` }
      : { label: 'Possible answers', value: answersLeft(move) },
    { label: isTheirs ? 'Their guess' : 'Your guess', value: guessResult(move) },
  ];
  if (move.badge === 'brilliant') {
    rows.unshift({ label: 'Why it’s Brilliant', value: 'Gave up a win now to learn more' });
  }
  if (move.isUnlikelyAnswer) {
    rows.push({
      label: isTheirs ? 'About their guess' : 'About your guess',
      value: 'Valid, but not a likely answer',
    });
  }
  const better = betterGuess(move);
  if (better) rows.push({ label: 'Better guess', value: better });
  return { headline: badgeName, isSolved, rows };
}

function answersLeft({ candidateCount, remainingCount, best }: MoveReview): string {
  return candidateCount === 1
    ? `Only ${best.word.toUpperCase()} was left`
    : `${candidateCount} to ${remainingCount}`;
}

function guessResult(move: MoveReview): string {
  const { played, learned, candidateCount, guessesLeft } = move;
  if (guessesLeft === 1) return played.value === 1 ? 'Could have won' : 'Could not win';
  if (guessesLeft === 2 && candidateCount > 1) {
    return `${chanceToWin(played, candidateCount)}% chance to win from here`;
  }
  return whatItTaught(learned);
}

function whatItTaught({ kind, lettersRuledOut }: Learned): string {
  if (kind === 'found') return 'Found a new clue';
  if (kind === 'nothing') return 'Nothing new';
  if (lettersRuledOut === 0) return 'Ruled out a spot';
  return `Ruled out ${lettersRuledOut} ${lettersRuledOut === 1 ? 'letter' : 'letters'}`;
}

const TOP_BADGES: Badge[] = ['book', 'brilliant', 'great', 'best'];

/** One stronger word, or null when there is nothing useful to suggest. */
function betterGuess(move: MoveReview): string | null {
  const { played, best, everyday, candidateCount, remainingCount, guessesLeft } = move;
  // With one answer left, the card has already named it.
  if (TOP_BADGES.includes(move.badge) || candidateCount === 1) return null;

  // Prefer a word the player is likely to know.
  const better = [everyday, best].find(({ value }) => value > played.value);
  if (!better) return null;

  const word = better.word.toUpperCase();
  if (guessesLeft === 1) return `${word}, could have won`;
  if (guessesLeft === 2) return `${word}, ${chanceToWin(better, candidateCount)}% chance`;
  const typical = Math.max(1, Math.round(candidateCount / 2 ** better.entropy));
  return typical < remainingCount ? `${word}, usually leaves about ${typical}` : null;
}

function chanceToWin({ buckets }: Suggestion, candidateCount: number): number {
  return Math.round((100 * buckets) / candidateCount);
}
