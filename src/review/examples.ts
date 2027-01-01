import type { Badge } from '../engine/classifier.ts';

interface Example {
  answer: string;
  guesses: string[];
  ratings: Badge[];
  turn: number;
  before: number;
  after: number;
  why: string;
}

/** The example game for a badge. The two modes share no words, so switching always shows a new one. */
export const exampleFor = (badge: Badge, isHard: boolean): Example =>
  (isHard ? hardExamples : normalExamples)[badge];

/** The explained guess skips clues, which Hard mode doesn't allow. */
const normalExamples: Record<Badge, Example> = {
  book: {
    answer: 'cloud',
    guesses: ['raise', 'cloud'],
    ratings: ['book', 'great'],
    turn: 1,
    before: 2000,
    after: 137,
    why: 'None of the letters are in the word, but that still rules out most of the answers.',
  },
  brilliant: {
    answer: 'grain',
    guesses: ['stare', 'blind', 'grain'],
    ratings: ['book', 'brilliant', 'best'],
    turn: 2,
    before: 29,
    after: 1,
    why: 'BLIND skips the A and R you found, so it can’t win. But it tests five new letters. Now only GRAIN fits.',
  },
  great: {
    answer: 'vodka',
    guesses: ['stare', 'milky', 'vodka'],
    ratings: ['book', 'great', 'best'],
    turn: 2,
    before: 100,
    after: 1,
    why: 'MILKY skips the A you found and tests five new letters. Now only VODKA fits.',
  },
  best: {
    answer: 'sixty',
    guesses: ['adieu', 'month', 'sixty'],
    ratings: ['book', 'best', 'best'],
    turn: 2,
    before: 94,
    after: 4,
    why: 'MONTH skips the I you found and tests five new letters. Now only 4 words fit.',
  },
  good: {
    answer: 'chair',
    guesses: ['least', 'shown', 'chair'],
    ratings: ['book', 'good', 'best'],
    turn: 2,
    before: 47,
    after: 5,
    why: 'SHOWN skips the A you found to test new letters. But S was already out. DROWN tests five new ones, and would have left only 3 words.',
  },
  inaccuracy: {
    answer: 'knead',
    guesses: ['least', 'storm', 'knead'],
    ratings: ['book', 'inaccuracy', 'great'],
    turn: 2,
    before: 67,
    after: 19,
    why: 'STORM skips the A and E you found, which is fine. But S and T were already out. CANDY would have left only 2 words.',
  },
  mistake: {
    answer: 'trend',
    guesses: ['raise', 'shrub', 'trend'],
    ratings: ['book', 'mistake', 'great'],
    turn: 2,
    before: 85,
    after: 51,
    why: 'SHRUB skips the E you found, and S was already out. COUNT tests five new letters, and would have left only TREND.',
  },
  blunder: {
    answer: 'fault',
    guesses: ['raise', 'geese', 'fault'],
    ratings: ['book', 'blunder', 'great'],
    turn: 2,
    before: 73,
    after: 61,
    why: 'GEESE uses E three times, and S. Both were already out, so G is the only new letter.',
  },
};

/** The explained guess uses every clue found so far, as Hard mode asks. */
const hardExamples: Record<Badge, Example> = {
  book: {
    answer: 'heart',
    guesses: ['slate', 'heart'],
    ratings: ['book', 'best'],
    turn: 1,
    before: 2000,
    after: 6,
    why: 'SLATE finds A, T and E. In Hard mode, your next guess must use all three.',
  },
  brilliant: {
    answer: 'dusky',
    guesses: ['crane', 'spoil', 'midst', 'dusky'],
    ratings: ['book', 'best', 'brilliant', 'best'],
    turn: 3,
    before: 8,
    after: 1,
    why: 'MIDST uses the S you found. It can’t win, because I was already out. But it tests D, M and T in one go. Now only DUSKY fits.',
  },
  great: {
    answer: 'surly',
    guesses: ['arise', 'story', 'surly'],
    ratings: ['book', 'great', 'best'],
    turn: 2,
    before: 23,
    after: 1,
    why: 'STORY uses the R and S you found, and tests three new letters. Now only SURLY fits.',
  },
  best: {
    answer: 'wharf',
    guesses: ['slate', 'drank', 'wharf'],
    ratings: ['book', 'best', 'best'],
    turn: 2,
    before: 47,
    after: 5,
    why: 'DRANK keeps A in the right spot and tests four new letters. Now only 5 words fit.',
  },
  good: {
    answer: 'furry',
    guesses: ['crate', 'worth', 'furry'],
    ratings: ['book', 'good', 'best'],
    turn: 2,
    before: 60,
    after: 8,
    why: 'WORTH uses the R you found, and gets it in the right spot. But T was already out. SORRY would have left only 2 words.',
  },
  inaccuracy: {
    answer: 'spray',
    guesses: ['arise', 'grass', 'spray'],
    ratings: ['book', 'inaccuracy', 'best'],
    turn: 2,
    before: 19,
    after: 8,
    why: 'GRASS uses the A, R and S you found. But R and S go back to spots that were already wrong. STRAP moves all three, and would have left only SPRAY.',
  },
  mistake: {
    answer: 'gamut',
    guesses: ['roast', 'draft', 'gamut'],
    ratings: ['book', 'mistake', 'great'],
    turn: 2,
    before: 27,
    after: 18,
    why: 'DRAFT uses the A and T you found. But A goes back to a spot that was already wrong, and R was already out. HAUNT would have left only GAMUT.',
  },
  blunder: {
    answer: 'broad',
    guesses: ['crate', 'crack', 'broad'],
    ratings: ['book', 'blunder', 'great'],
    turn: 2,
    before: 12,
    after: 12,
    why: 'CRACK uses the R and A you found. But A goes back to a spot that was already wrong, and C was already out. It doesn’t rule out any answers.',
  },
};
