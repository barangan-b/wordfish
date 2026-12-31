import type { Badge } from '../engine/classifier.ts';
import type { Learned } from '../engine/clues.ts';
import type { MoveReview, Suggestion } from '../engine/review.ts';
import { THRESHOLDS } from '../engine/thresholds.ts';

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

export function explainRating(move: MoveReview): string {
  const {
    badge,
    played,
    candidateCount: before,
    remainingCount: after,
    guessesLeft,
    finalPair,
  } = move;
  const word = played.word.toUpperCase();
  const result =
    after === 0
      ? `${word} solved it with ${before} possible answers left.`
      : after === before
        ? `${word} ruled out no possible answers.`
        : `${word} narrowed the list from ${before} to ${after}.`;
  if (badge === 'book')
    return `${word} is a strong opener because it usually rules out many answers, whatever the secret word is.`;
  if (badge === 'great')
    return `${result} Going from at least ${THRESHOLDS.greatFrom} choices to a win or a single answer with a turn left earns Great.`;
  if (badge === 'brilliant')
    return `${word} couldn’t win this turn, but testing those letters was much stronger than trying any of the ${before} possible answers. It left ${after}.`;
  if (finalPair?.includes(played.word)) {
    return `Only ${finalPair[0].toUpperCase()} and ${finalPair[1].toUpperCase()} fit. Either had a 50/50 chance to win, so both earn Best.`;
  }
  if (badge === 'best') {
    if (before === 1 && after === 0) return `${word} was the only answer that fit every clue.`;
    if (after === 0)
      return `${result} Solving earns full credit, even if other guesses looked stronger beforehand.`;
    return move.quality >= THRESHOLDS.best
      ? `${word} was one of the strongest choices based on the clues so far. It left ${after} possible ${after === 1 ? 'answer' : 'answers'}.`
      : `${result} That result alone earned full credit.`;
  }
  if (guessesLeft === 1)
    return `${word} couldn’t be the answer. On the last turn, there’s no chance to use new clues.`;
  if (badge === 'good') {
    if (move.quality >= THRESHOLDS.good)
      return `${result} It was a strong choice, though other guesses offered better odds of solving or narrowing the list.`;
    if (after === before && move.learned.kind === 'found')
      return `${result} It still found a new clue with enough turns to try every remaining answer.`;
    return `${result} The clues it gave earned extra credit toward Good.`;
  }
  if (move.isUnlikelyAnswer)
    return `${result} It fits the clues, so it gets partial credit even though it’s outside the secret word list.`;
  if (before === 1)
    return `Only ${move.best.word.toUpperCase()} fit all the clues. Playing ${word} used a turn without solving it.`;
  const alternative = move.best.word.toUpperCase();
  if (guessesLeft === 2)
    return `With two turns left, ${word} gave a ${chanceToWin(played, before)}% chance to win with the right follow-up. ${alternative} gave ${chanceToWin(move.best, before)}%.`;
  const typical = (guess: Suggestion) => Math.max(1, Math.round(before / 2 ** guess.entropy));
  if (typical(played) > typical(move.best))
    return `${result} From those clues, ${word} usually leaves about ${typical(played)} choices. ${alternative} usually leaves about ${typical(move.best)}.`;
  return `${result} ${alternative} offered a stronger chance to solve or narrow the list.`;
}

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
      value: 'Accepted guess only. Outside the secret word list.',
    });
  }
  const better = betterGuess(move);
  if (move.finalPair && move.remainingCount === 2) {
    rows.push({
      label: '50/50 before this guess',
      value: move.finalPair.map((word) => word.toUpperCase()).join(' or '),
    });
  } else if (better) rows.push({ label: 'Better guess', value: better });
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
