import type { Badge } from '../engine/classifier.ts';

interface Example {
  answer: string;
  guesses: string[];
  ratings: Badge[];
  turn: number;
  before: number;
  after: number;
  why: string;
  hard?: boolean;
}

export const examples: Record<Badge, Example> = {
  book: {
    answer: 'light',
    guesses: ['crane', 'light'],
    ratings: ['book', 'great'],
    turn: 1,
    before: 2000,
    after: 216,
    why: 'Even with five gray tiles, CRANE rules out most of the list in one go.',
  },
  brilliant: {
    answer: 'dusky',
    hard: true,
    guesses: ['crane', 'spoil', 'midst', 'dusky'],
    ratings: ['book', 'best', 'brilliant', 'best'],
    turn: 3,
    before: 8,
    after: 1,
    why: 'Hard mode requires S. MIDST keeps it and reuses I, which you know is out. Testing D, M and T this way leaves only DUSKY.',
  },
  great: {
    answer: 'plate',
    guesses: ['crane', 'slate', 'plate'],
    ratings: ['book', 'great', 'best'],
    turn: 2,
    before: 39,
    after: 1,
    why: 'SLATE locks in the last four letters. Only PLATE fits all the clues.',
  },
  best: {
    answer: 'light',
    guesses: ['stare', 'point', 'light'],
    ratings: ['book', 'best', 'best'],
    turn: 2,
    before: 86,
    after: 6,
    why: 'STARE found T. POINT puts it in the right spot and tests four new letters. Only six answers fit.',
  },
  good: {
    answer: 'light',
    guesses: ['stare', 'humid', 'light'],
    ratings: ['book', 'good', 'great'],
    turn: 2,
    before: 86,
    after: 14,
    why: 'HUMID finds H and I, but skips the T from STARE. Trying POINT here would also test where T goes and leave just six answers.',
  },
  inaccuracy: {
    answer: 'light',
    guesses: ['stare', 'fuzzy', 'light'],
    ratings: ['book', 'inaccuracy', 'great'],
    turn: 2,
    before: 86,
    after: 40,
    why: 'FUZZY cuts the list in half, but it skips the T you found and tests Z twice.',
  },
  mistake: {
    answer: 'float',
    guesses: ['cloud', 'atone', 'alone', 'float'],
    ratings: ['book', 'best', 'mistake', 'best'],
    turn: 3,
    before: 2,
    after: 2,
    why: 'ALONE repeats letters you already tested. It tells you nothing new about FLOAT or GLOAT.',
  },
  blunder: {
    answer: 'light',
    guesses: ['crane', 'creek', 'light'],
    ratings: ['book', 'blunder', 'great'],
    turn: 2,
    before: 216,
    after: 202,
    why: 'CRANE ruled out C, R and E. CREEK spends four tiles on those letters and tests only K.',
  },
};
