import { describe, expect, test } from 'vitest';
import { classifyMove, type MoveFacts } from './classifier.ts';

/** An ordinary turn: a clue-breaking word that is nowhere near the best move. */
const facts = (overrides: Partial<MoveFacts>): MoveFacts => ({
  isFirstTurn: false,
  isCandidate: false,
  fitsClues: false,
  isSafe: false,
  learned: { kind: 'nothing', lettersRuledOut: 0 },
  resultShare: 0,
  candidateCount: 10,
  guessesLeft: 4,
  remainingCount: 5,
  value: 1,
  bestValue: 3,
  bestCandidateValue: 3,
  ...overrides,
});
const badge = (overrides: Partial<MoveFacts>) => classifyMove(facts(overrides)).badge;

describe('Book', () => {
  test('is any good first guess', () => {
    expect(badge({ isFirstTurn: true, value: 0.75, bestValue: 1 })).toBe('book');
    expect(badge({ isFirstTurn: true, value: 0.74, bestValue: 1 })).toBe('inaccuracy');
  });
  test('does not depend on luck', () => {
    const weak = { isFirstTurn: true, value: 0.5, bestValue: 1 };
    expect(badge({ ...weak, resultShare: 0.75 })).toBe('good');
  });
  test('is only for the first guess', () => {
    expect(badge({ value: 0.8, bestValue: 1 })).toBe('good');
  });
});

describe('Brilliant', () => {
  const sacrifice = { value: 3, bestValue: 3, bestCandidateValue: 2.5 };

  test('is a best move that gives up the win and leads every answer by half a bit', () => {
    expect(badge(sacrifice)).toBe('brilliant');
  });
  test('needs the full lead', () => {
    expect(badge({ ...sacrifice, bestCandidateValue: 2.51 })).toBe('best');
  });
  test('needs a guess that breaks a clue', () => {
    expect(badge({ ...sacrifice, fitsClues: true })).toBe('best');
  });
  test('needs at least four possible answers', () => {
    expect(badge({ ...sacrifice, candidateCount: 4 })).toBe('brilliant');
    expect(badge({ ...sacrifice, candidateCount: 3 })).toBe('best');
  });
  test('uses a 20-point lead in solve chance with two guesses left', () => {
    const late = { guessesLeft: 2, value: 0.75, bestValue: 0.75 };
    expect(badge({ ...late, bestCandidateValue: 0.55 })).toBe('brilliant');
    expect(badge({ ...late, bestCandidateValue: 0.56 })).toBe('best');
  });
});

describe('Great', () => {
  const cut = { candidateCount: 10, remainingCount: 1, resultShare: 1 };

  test('cuts ten or more possible answers to one', () => {
    expect(classifyMove(facts(cut))).toMatchObject({ badge: 'great', credit: 1 });
    expect(badge({ ...cut, candidateCount: 9 })).toBe('best');
    expect(badge({ ...cut, remainingCount: 2, resultShare: 0.7 })).toBe('inaccuracy');
  });
  test('or solves the word from ten or more, even on the last guess', () => {
    expect(badge({ ...cut, remainingCount: 0 })).toBe('great');
    expect(badge({ ...cut, remainingCount: 0, guessesLeft: 1 })).toBe('great');
  });
  test('is not earned by narrowing the list when no guess is left to use it', () => {
    expect(badge({ ...cut, guessesLeft: 1, resultShare: 0, bestValue: 1, value: 0 })).toBe(
      'blunder',
    );
  });
  test('is not earned by a lucky first guess', () => {
    expect(badge({ ...cut, isFirstTurn: true })).toBe('best');
  });
  test('gives way to Brilliant', () => {
    expect(badge({ ...cut, value: 3, bestCandidateValue: 2.5 })).toBe('brilliant');
  });
});

describe('Best', () => {
  test('allows up to 5% below the top move', () => {
    expect(badge({ value: 0.95, bestValue: 1, bestCandidateValue: 1 })).toBe('best');
    expect(badge({ value: 0.94, bestValue: 1, bestCandidateValue: 1 })).toBe('good');
  });
  test('is earned by a guess that turned out as well as the top move', () => {
    expect(classifyMove(facts({ value: 1, resultShare: 1 }))).toMatchObject({
      badge: 'best',
      credit: 1,
    });
  });
});

describe('results', () => {
  test('raise the rating when the guess helped more than planned', () => {
    expect(classifyMove(facts({ value: 1, resultShare: 0.8 }))).toMatchObject({
      badge: 'good',
      credit: 0.8,
    });
  });
  test('never lower it when a good plan was unlucky', () => {
    expect(badge({ value: 2.5, resultShare: 0.1 })).toBe('good');
  });
  test('do not turn an ordinary guess into a Brilliant or Great one', () => {
    expect(badge({ value: 1, bestCandidateValue: 1, resultShare: 1 })).toBe('best');
  });
});

describe('quality bands', () => {
  test.each([
    [0.75, 'good'],
    [0.74, 'inaccuracy'],
    [0.55, 'inaccuracy'],
    [0.54, 'mistake'],
    [0.35, 'mistake'],
    [0.34, 'blunder'],
    [0, 'blunder'],
  ])('quality %d is %s', (value, expected) => {
    expect(badge({ value, bestValue: 1, bestCandidateValue: 1 })).toBe(expected);
  });

  test('report quality as a share of the best move', () => {
    expect(classifyMove(facts({ value: 1.5, bestValue: 3 })).quality).toBe(0.5);
  });
});

describe('fairness cap', () => {
  const unlisted = { fitsClues: true, isCandidate: false, value: 0, bestValue: 1 };

  test('rates a fitting but unlisted word no worse than Inaccuracy', () => {
    expect(classifyMove(facts(unlisted))).toEqual({ badge: 'inaccuracy', quality: 0, credit: 0.6 });
  });
  test('does not protect listed answers', () => {
    expect(badge({ ...unlisted, isCandidate: true })).toBe('blunder');
  });
  test('does not apply to openers, when there are no clues to fit', () => {
    expect(badge({ ...unlisted, isFirstTurn: true, guessesLeft: 6 })).toBe('blunder');
  });
  test('does not lower a better badge', () => {
    expect(classifyMove(facts({ ...unlisted, value: 0.9 }))).toMatchObject({
      badge: 'good',
      credit: 0.9,
    });
  });
});

describe('safe moves', () => {
  const wasted = { isSafe: true, value: 0, bestValue: 1 };

  test.each([
    ['found', 0, 'good', 0.75],
    ['ruledOut', 5, 'good', 0.75],
    ['ruledOut', 3, 'good', 0.75],
    ['ruledOut', 2, 'inaccuracy', 0.6],
    ['ruledOut', 0, 'inaccuracy', 0.6],
    ['nothing', 0, 'mistake', 0.4],
  ] as const)('that %s, with %i letters ruled out, are at least %s', (...row) => {
    const [kind, lettersRuledOut, expected, credit] = row;
    expect(classifyMove(facts({ ...wasted, learned: { kind, lettersRuledOut } }))).toEqual({
      badge: expected,
      quality: 0,
      credit,
    });
  });
  test('can blunder when they are not safe, whatever they taught', () => {
    const learned = { kind: 'found', lettersRuledOut: 4 } as const;
    expect(badge({ ...wasted, isSafe: false, learned })).toBe('blunder');
  });
  test('keep a better badge', () => {
    expect(badge({ ...wasted, value: 0.9 })).toBe('good');
  });
});

describe('credit', () => {
  test('is full for a near-tie with the best move', () => {
    expect(classifyMove(facts({ value: 2.9 })).credit).toBe(1);
  });
  test('is full for a Book opener', () => {
    expect(classifyMove(facts({ isFirstTurn: true, value: 0.8, bestValue: 1 })).credit).toBe(1);
  });
  test('is the quality for other moves', () => {
    expect(classifyMove(facts({ value: 1.5 })).credit).toBe(0.5);
  });
});
