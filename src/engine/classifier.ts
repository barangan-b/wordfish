import type { Learned } from './clues.ts';
import { EPSILON, THRESHOLDS } from './thresholds.ts';

export type Badge =
  'book' | 'brilliant' | 'great' | 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder';

export interface MoveFacts {
  isFirstTurn: boolean;
  /** The guess is on the answer list and fits every clue. */
  isCandidate: boolean;
  /** The guess fits every clue, whether or not it is on the answer list. */
  fitsClues: boolean;
  /** Even if this guess is wrong, there are enough guesses left to try every answer. */
  isSafe: boolean;
  learned: Learned;
  /** How well the guess turned out, from 0 to 1 for as good as the top move promised. */
  resultShare: number;
  candidateCount: number;
  /** Listed answers still possible after the guess, or 0 once solved. */
  remainingCount: number;
  guessesLeft: number;
  value: number;
  bestValue: number;
  /** The best value any possible answer reaches. */
  bestCandidateValue: number;
}

export interface Rating {
  badge: Badge;
  /** Value as a share of the best move's, 0 to 1. */
  quality: number;
  /** What the move counts for in the game's accuracy, 0 to 1. */
  credit: number;
}

export function classifyMove(facts: MoveFacts): Rating {
  const quality = facts.value / facts.bestValue;
  const badge = specialBadge(facts, quality);
  if (badge) return { badge, quality, credit: 1 };

  // A guess is judged by its plan or its result, whichever is kinder.
  const credit = Math.max(quality, facts.resultShare, minimumCredit(facts));
  if (credit >= THRESHOLDS.best - EPSILON) return { badge: 'best', quality, credit: 1 };
  return { badge: qualityBadge(credit), quality, credit };
}

/** Keeps ratings fair to a player who can't know the answer list. */
function minimumCredit(facts: MoveFacts): number {
  const isFairGuess = facts.fitsClues && !facts.isCandidate && !facts.isFirstTurn;
  return Math.max(
    isFairGuess ? THRESHOLDS.fairGuessCredit : 0,
    facts.isSafe ? lessonCredit(facts.learned) : 0,
  );
}

function lessonCredit({ kind, lettersRuledOut }: Learned): number {
  const isWorthAFind = lettersRuledOut >= THRESHOLDS.lettersWorthAFind;
  return THRESHOLDS.safeCredit[isWorthAFind ? 'found' : kind];
}

/** Badges that always earn full credit, in priority order. */
function specialBadge(facts: MoveFacts, quality: number): Badge | null {
  if (facts.isFirstTurn) return quality >= THRESHOLDS.book - EPSILON ? 'book' : null;
  if (isBrilliant(facts, quality)) return 'brilliant';
  return isGreat(facts) ? 'great' : null;
}

/** A best move that gives up winning this turn, because no possible answer comes close. */
function isBrilliant(facts: MoveFacts, quality: number): boolean {
  return (
    facts.candidateCount >= THRESHOLDS.brilliantFrom &&
    facts.guessesLeft >= 2 &&
    quality >= THRESHOLDS.best - EPSILON &&
    !facts.fitsClues &&
    hasBrilliantLead(facts)
  );
}

function isGreat({ candidateCount, remainingCount, guessesLeft }: MoveFacts): boolean {
  const isPinnedDown = remainingCount === 0 || (remainingCount === 1 && guessesLeft >= 2);
  return candidateCount >= THRESHOLDS.greatFrom && isPinnedDown;
}

function hasBrilliantLead({ bestValue, bestCandidateValue, guessesLeft }: MoveFacts): boolean {
  const lead = guessesLeft >= 3 ? THRESHOLDS.brilliantLeadBits : THRESHOLDS.brilliantLeadChance;
  return bestValue - bestCandidateValue >= lead - EPSILON;
}

function qualityBadge(quality: number): Badge {
  if (quality >= THRESHOLDS.good - EPSILON) return 'good';
  if (quality >= THRESHOLDS.inaccuracy - EPSILON) return 'inaccuracy';
  if (quality >= THRESHOLDS.mistake - EPSILON) return 'mistake';
  return 'blunder';
}
