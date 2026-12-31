import { gameAccuracy } from './accuracy.ts';
import { classifyMove, type Rating } from './classifier.ts';
import { type Clue, clueChecker, cluesOf, type Learned, whatWasLearned } from './clues.ts';
import { moveValue, prepareCandidates, type Split, splitCandidates } from './entropy.ts';
import { feedback, SOLVED_PATTERN } from './feedback.ts';
import { hardModeCheck } from './hardMode.ts';
import type { Lexicon } from './lexicon.ts';
import { EPSILON, THRESHOLDS } from './thresholds.ts';

const MAX_GUESSES = 6;

export interface Suggestion extends Split {
  word: string;
  value: number;
  /** Value as a share of the best move's, 0 to 1. */
  quality: number;
}

export interface MoveReview extends Rating {
  played: Suggestion;
  best: Suggestion;
  /** The strongest word from the answer list, which players are likely to know. */
  everyday: Suggestion;
  /** The guess fits every clue, but isn't on the answer list, which players can't know. */
  isUnlikelyAnswer: boolean;
  /** Listed answers that were still possible before this guess. */
  candidateCount: number;
  finalPair?: string[];
  /** Listed answers still possible after it, or 0 once solved. */
  remainingCount: number;
  learned: Learned;
  /** Guesses left before this one, including it. */
  guessesLeft: number;
}

export interface GameReview {
  moves: MoveReview[];
  accuracy: number;
}

/** Entropy of every allowed guess on turn 1. Slow, so it runs at build time. */
export function openerEntropies(lexicon: Lexicon): number[] {
  const answers = prepareCandidates(lexicon.answerIds.map((id) => lexicon.codes[id]));
  return lexicon.codes.map((code) => splitCandidates(code, answers).entropy);
}

/** Rates one guess by its plan, using only earlier clues, and by how it turned out. */
export function reviewMove(
  lexicon: Lexicon,
  openers: number[],
  clues: Clue[],
  played: Clue,
  isHard = false,
): MoveReview {
  const fits = clueChecker(clues);
  const candidateIds = lexicon.answerIds.filter((id) => fits(lexicon.codes[id]));
  if (candidateIds.length === 0) throw new Error('No listed answer fits these clues');

  const candidates = prepareCandidates(candidateIds.map((id) => lexicon.codes[id]));
  const isCandidate = new Set(candidateIds);
  const candidateCount = candidateIds.length;
  const guessesLeft = MAX_GUESSES - clues.length;
  const isFirstTurn = clues.length === 0;

  const scoreOf = (id: number, split: Pick<Split, 'entropy' | 'buckets'>) =>
    moveValue(split, { isCandidate: isCandidate.has(id), candidateCount, guessesLeft });
  const scan = (id: number) =>
    isFirstTurn
      ? scoreOf(id, { entropy: openers[id], buckets: 0 })
      : scoreOf(id, splitCandidates(lexicon.codes[id], candidates));

  // Only compare with words the player was allowed to play.
  const missedClue = isHard ? hardModeCheck(clues) : () => null;
  const isPlayable = (id: number) => missedClue(lexicon.words[id]) === null;
  const top = findBest(lexicon, isCandidate, isPlayable, scan);
  const suggest = (id: number): Suggestion => {
    const split = splitCandidates(lexicon.codes[id], candidates);
    const value = scan(id);
    return { word: lexicon.words[id], ...split, value, quality: value / top.bestValue };
  };

  const guessId = lexicon.idOf(played.guess);
  const guessCode = lexicon.codes[guessId];
  const plan = suggest(guessId);
  const fitsClues = fits(guessCode);
  const learned = whatWasLearned(clues, played);
  const remainingCount =
    played.pattern === SOLVED_PATTERN
      ? 0
      : candidateIds.filter((id) => feedback(guessCode, lexicon.codes[id]) === played.pattern)
          .length;
  const rating = classifyMove({
    isFirstTurn,
    isCandidate: isCandidate.has(guessId),
    fitsClues,
    isSafe: plan.largestMiss <= guessesLeft - 1,
    learned,
    resultShare: resultShare(candidateCount, remainingCount, guessesLeft, top.bestValue),
    candidateCount,
    guessesLeft,
    remainingCount,
    value: plan.value,
    bestValue: top.bestValue,
    bestCandidateValue: top.candidateValue,
  });

  return {
    ...rating,
    played: plan,
    best: suggest(top.bestId),
    everyday: suggest(top.everydayId),
    isUnlikelyAnswer: !isFirstTurn && fitsClues && !isCandidate.has(guessId),
    finalPair: candidateCount === 2 ? candidateIds.map((id) => lexicon.words[id]) : undefined,
    candidateCount,
    remainingCount,
    learned,
    guessesLeft,
  };
}

/** How well a guess turned out, from 0 to 1 for as good as the top move promised. */
export function resultShare(
  before: number,
  after: number,
  guessesLeft: number,
  bestValue: number,
): number {
  if (after === 0) return 1;
  // Narrowing is worth nothing with no guess left to use it, or when nothing was ruled out.
  if (guessesLeft === 1 || after === before) return 0;
  if (after === 1) return 1;
  // With two guesses left the top move is scored as a chance, not in bits.
  const promised = guessesLeft === 2 ? Math.log2(before) : bestValue;
  const share = Math.min(1, Math.log2(before / after) / promised);
  if (guessesLeft === 2) return share;
  const cut = 1 - after / before;
  const { bigCut } = THRESHOLDS;
  if (cut >= bigCut.cut - EPSILON && after <= bigCut.leaves) return 1;
  const minimum = THRESHOLDS.cutCredit.find((level) => cut >= level.cut - EPSILON);
  return Math.max(share, minimum?.credit ?? 0);
}

export function reviewGame(
  lexicon: Lexicon,
  openers: number[],
  guesses: string[],
  answer: string,
  isHard = false,
): GameReview {
  const clues = cluesOf(guesses, answer);
  const moves = clues.map((played, turn) =>
    reviewMove(lexicon, openers, clues.slice(0, turn), played, isHard),
  );
  return { moves, accuracy: gameAccuracy(moves.map((move) => move.credit)) };
}

/** Scans every playable guess. Nothing is pruned, so the best move is exact. */
function findBest(
  lexicon: Lexicon,
  isCandidate: Set<number>,
  isPlayable: (id: number) => boolean,
  scoreOf: (id: number) => number,
) {
  let bestId = 0;
  let bestValue = Number.NEGATIVE_INFINITY;
  let everydayId = 0;
  let everydayValue = Number.NEGATIVE_INFINITY;
  let candidateValue = Number.NEGATIVE_INFINITY;

  for (let id = 0; id < lexicon.words.length; id++) {
    if (!isPlayable(id)) continue;
    const value = scoreOf(id);
    if (value > bestValue + EPSILON) {
      bestValue = value;
      bestId = id;
    }
    if (lexicon.isAnswer[id] && value > everydayValue + EPSILON) {
      everydayValue = value;
      everydayId = id;
    }
    if (isCandidate.has(id) && value > candidateValue) candidateValue = value;
  }

  // When a common word is just as good, show that one instead of an obscure tie.
  if (everydayValue >= bestValue - EPSILON) bestId = everydayId;
  return { bestId, bestValue, everydayId, candidateValue };
}
