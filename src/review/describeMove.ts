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
      ? `${word} was right. There were ${before} possible answers.`
      : after === before
        ? `${word} didn’t rule out any answers.`
        : `${word} cut the possible answers from ${before} to ${after}.`;
  if (badge === 'book')
    return `${word} is a strong first word. It usually rules out a lot of answers.`;
  if (badge === 'great')
    return `${result} That earns Great, because there were ${THRESHOLDS.greatFrom} or more to start with.`;
  if (badge === 'brilliant')
    return `${word} couldn’t be the answer, but it tested letters that helped far more than trying to win. It cut the possible answers from ${before} to ${after}.`;
  if (finalPair?.includes(played.word)) {
    return `Only ${finalPair[0].toUpperCase()} and ${finalPair[1].toUpperCase()} still fit. It was a coin flip, so either one gets Best.`;
  }
  if (badge === 'best') {
    if (before === 1 && after === 0) return `${word} was the only word that still fit.`;
    if (after === 0) return `${result} Finding the word always gets full marks.`;
    return move.quality >= THRESHOLDS.best
      ? `${word} was one of the strongest guesses here. It left ${after} possible ${after === 1 ? 'answer' : 'answers'}.`
      : `${result} That is such a good result that it gets Best.`;
  }
  if (guessesLeft === 1) return `${word} couldn’t be the answer, and it was the last guess.`;
  if (badge === 'good') {
    if (move.quality >= THRESHOLDS.good)
      return `${result} It was a strong guess, but not the strongest.`;
    if (after === before && move.learned.kind === 'found')
      return `${result} But it found a new clue, and there were enough guesses to try every answer left.`;
    return `${result} That helped enough to get Good.`;
  }
  if (move.isUnlikelyAnswer)
    return `${result} It fits the clues, so it gets some credit. But this game never uses it as the answer.`;
  if (finalPair && after === 2)
    return `Only ${finalPair[0].toUpperCase()} and ${finalPair[1].toUpperCase()} still fit. ${word} didn’t show which one was right.`;
  if (before === 1)
    return `Only ${move.best.word.toUpperCase()} still fit. ${word} used up a guess.`;
  const better = strongerWord(move) ?? move.best;
  const alternative = better.word.toUpperCase();
  if (guessesLeft === 2)
    return `There were two guesses left. ${word} gave a ${chanceToWin(played, before)}% chance to win. ${alternative} would have given ${chanceToWin(better, before)}%.`;
  const typical = (guess: Suggestion) => Math.max(1, Math.round(before / 2 ** guess.entropy));
  if (typical(played) > typical(better))
    return `${result} Here, ${word} usually leaves about ${typical(played)} answers. ${alternative} usually leaves about ${typical(better)}.`;
  return `${result} ${alternative} would have been stronger.`;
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
        { label: 'Rating', value: badgeName, badge: move.badge },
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
      value: 'Real word, but never the answer',
    });
  }
  const better = betterGuess(move);
  if (move.finalPair && move.remainingCount === 2) {
    rows.push({
      label: 'It had to be',
      value: move.finalPair.map((word) => word.toUpperCase()).join(' or '),
    });
  } else if (better) rows.push({ label: 'Better guess', value: better });
  return { headline: badgeName, isSolved, rows };
}

function answersLeft({ candidateCount, remainingCount, best }: MoveReview): string {
  return candidateCount === 1
    ? `Only ${best.word.toUpperCase()} was left`
    : `${candidateCount} before, ${remainingCount} after`;
}

function guessResult(move: MoveReview): string {
  const { played, learned, candidateCount, guessesLeft } = move;
  if (guessesLeft === 1) return played.value === 1 ? 'Could have won' : 'Could not win';
  if (guessesLeft === 2 && candidateCount > 1) {
    return `${chanceToWin(played, candidateCount)}% chance to win`;
  }
  return whatItTaught(learned);
}

function whatItTaught({ kind, lettersRuledOut }: Learned): string {
  if (kind === 'found') return 'Found a new clue';
  if (kind === 'nothing') return 'No new clue';
  if (lettersRuledOut === 0) return 'Ruled out a spot';
  return `Ruled out ${lettersRuledOut} ${lettersRuledOut === 1 ? 'letter' : 'letters'}`;
}

const TOP_BADGES: Badge[] = ['book', 'brilliant', 'great', 'best'];

/** A stronger guess, if there is one. Prefers a word the player is likely to know. */
const strongerWord = ({ played, best, everyday }: MoveReview): Suggestion | undefined =>
  [everyday, best].find(({ value }) => value > played.value);

/** One stronger word, or null when there is nothing useful to suggest. */
function betterGuess(move: MoveReview): string | null {
  const { candidateCount, remainingCount, guessesLeft } = move;
  // With one answer left, the card has already named it.
  if (TOP_BADGES.includes(move.badge) || candidateCount === 1) return null;

  const better = strongerWord(move);
  if (!better) return null;

  const word = better.word.toUpperCase();
  if (guessesLeft === 1) return `${word}, could have won`;
  if (guessesLeft === 2) return `${word}, ${chanceToWin(better, candidateCount)}% chance to win`;
  const typical = Math.max(1, Math.round(candidateCount / 2 ** better.entropy));
  return typical < remainingCount ? `${word}, would leave about ${typical}` : null;
}

function chanceToWin({ buckets }: Suggestion, candidateCount: number): number {
  return Math.round((100 * buckets) / candidateCount);
}
