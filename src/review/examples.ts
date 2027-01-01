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

/** The example game for a badge. In Hard mode, every guess in it follows the Hard rules. */
export const exampleFor = (badge: Badge, isHard: boolean): Example =>
  (isHard && hardExamples[badge]) || examples[badge];

const examples: Record<Badge, Example> = {
  book: {
    answer: 'light',
    guesses: ['crane', 'light'],
    ratings: ['book', 'great'],
    turn: 1,
    before: 2000,
    after: 216,
    why: 'No letter is in the word, but that still rules out most of the answers.',
  },
  brilliant: {
    answer: 'dusky',
    guesses: ['crane', 'spoil', 'midst', 'dusky'],
    ratings: ['book', 'best', 'brilliant', 'best'],
    turn: 3,
    before: 8,
    after: 1,
    why: 'MIDST can’t be the answer, because I is already out. But it tests D, M and T in one go. Now only DUSKY fits.',
  },
  great: {
    answer: 'plate',
    guesses: ['crane', 'slate', 'plate'],
    ratings: ['book', 'great', 'best'],
    turn: 2,
    before: 39,
    after: 1,
    why: 'SLATE gets the last four letters right. Now only PLATE fits.',
  },
  best: {
    answer: 'light',
    guesses: ['stare', 'point', 'light'],
    ratings: ['book', 'best', 'best'],
    turn: 2,
    before: 86,
    after: 6,
    why: 'POINT moves the T to the right spot and tests four new letters. Now only 6 words fit.',
  },
  good: {
    answer: 'light',
    guesses: ['stare', 'humid', 'light'],
    ratings: ['book', 'good', 'great'],
    turn: 2,
    before: 86,
    after: 14,
    why: 'HUMID finds H and I, but it doesn’t use the T you found. POINT does, and would have left only 6 words.',
  },
  inaccuracy: {
    answer: 'light',
    guesses: ['stare', 'fuzzy', 'light'],
    ratings: ['book', 'inaccuracy', 'great'],
    turn: 2,
    before: 86,
    after: 40,
    why: 'FUZZY rules out about half of the words. But it doesn’t use the T you found, and it has Z twice.',
  },
  mistake: {
    answer: 'float',
    guesses: ['cloud', 'atone', 'alone', 'float'],
    ratings: ['book', 'best', 'mistake', 'best'],
    turn: 3,
    before: 2,
    after: 2,
    why: 'The word was FLOAT or GLOAT. ALONE can’t tell you which one.',
  },
  blunder: {
    answer: 'light',
    guesses: ['crane', 'creek', 'light'],
    ratings: ['book', 'blunder', 'great'],
    turn: 2,
    before: 216,
    after: 202,
    why: 'You already knew that C, R and E are not in the word. CREEK uses them again and tests only one new letter, K.',
  },
};

/** For the games above that break the Hard rules. */
const hardExamples: Partial<Record<Badge, Example>> = {
  good: {
    answer: 'bread',
    guesses: ['stare', 'later', 'bread'],
    ratings: ['book', 'good', 'great'],
    turn: 2,
    before: 38,
    after: 11,
    why: 'LATER tries A, R and E in new spots. But T was already out, so L is the only new letter. PALER tests P as well.',
  },
  inaccuracy: {
    answer: 'light',
    guesses: ['stare', 'sweet', 'light'],
    ratings: ['book', 'inaccuracy', 'great'],
    turn: 2,
    before: 86,
    after: 30,
    why: 'SWEET gets T in the right spot. But S and E were already out, so W is the only new letter. POINT tests four new ones, and would have left only 6 words.',
  },
  mistake: {
    answer: 'frost',
    guesses: ['crane', 'brand', 'frost'],
    ratings: ['book', 'mistake', 'great'],
    turn: 2,
    before: 44,
    after: 28,
    why: 'BRAND keeps R in the right spot. But A and N were already out, so it barely helps. TROOP would have left only 3 words.',
  },
};
