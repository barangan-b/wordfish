import { describe, expect, test } from 'vitest';
import allowed from '../data/allowed_guesses.json' with { type: 'json' };
import answers from '../data/answers.json' with { type: 'json' };
import openers from '../data/turn1_scores.json' with { type: 'json' };
import { gameAccuracy } from './accuracy.ts';
import { type Clue, cluesOf } from './clues.ts';
import { prepareCandidates, splitCandidates } from './entropy.ts';
import { encodeWord, feedback } from './feedback.ts';
import { hardModeCheck } from './hardMode.ts';
import { createLexicon } from './lexicon.ts';
import { openerEntropies, resultShare, reviewGame, reviewMove } from './review.ts';

const lexicon = createLexicon(allowed, answers);
const clue = (guess: string, answer: string): Clue => ({
  guess,
  pattern: feedback(encodeWord(guess), encodeWord(answer)),
});
/** Clues that leave exactly the eight _IGHT answers, after this many guesses. */
const ightTrap = (turnsPlayed: number) =>
  Array.from({ length: turnsPlayed }, () => clue('bight', 'light'));
const review = (clues: Clue[], guess: string, answer = 'sight') =>
  reviewMove(lexicon, openers, clues, clue(guess, answer));

describe('opener table', () => {
  test('has one score per allowed guess, in list order', () => {
    expect(openers).toHaveLength(allowed.length);
    const all = prepareCandidates(answers.map(encodeWord));
    for (const word of ['aahed', 'crane', 'raise', 'fuzzy']) {
      const { entropy } = splitCandidates(encodeWord(word), all);
      expect(openers[lexicon.idOf(word)]).toBeCloseTo(entropy, 4);
    }
  });

  test('is what openerEntropies produces', () => {
    const small = createLexicon(['crane', 'fight', 'light'], ['fight', 'light']);
    expect(openerEntropies(small)).toEqual([0, 1, 1]);
  });
});

describe('opening move', () => {
  test('compares against every answer with six guesses left', () => {
    expect(review([], 'crane')).toMatchObject({
      candidateCount: answers.length,
      guessesLeft: 6,
      badge: 'book',
      credit: 1,
    });
  });

  test('suggests the strongest opener', () => {
    expect(review([], 'crane').best.word).toBe('soare');
  });

  test.each(['raise', 'house', 'adieu', 'world', 'candy', 'audio', 'light'])(
    'counts %s as Book, because it is a good start',
    (opener) => {
      expect(review([], opener)).toMatchObject({ badge: 'book', credit: 1 });
    },
  );

  test.each(['queen', 'pizza', 'fuzzy'])('does not count %s as Book', (opener) => {
    expect(review([], opener).badge).not.toBe('book');
  });
});

describe('the _IGHT trap', () => {
  test.each([
    ['with plenty of guesses', 1],
    ['with two guesses left', 4],
  ])('rewards the escape word and punishes guessing one by one, %s', (_label, turnsPlayed) => {
    const clues = ightTrap(turnsPlayed);
    expect(review(clues, 'ferns')).toMatchObject({ badge: 'brilliant', candidateCount: 8 });
    expect(review(clues, 'light').badge).toBe('blunder');
  });

  test('flips on the last guess, when only a possible answer can win', () => {
    expect(review(ightTrap(5), 'light')).toMatchObject({ badge: 'best', guessesLeft: 1 });
    expect(review(ightTrap(5), 'ferns').badge).toBe('blunder');
  });

  test('goes easy on a word that fits but is not a listed answer', () => {
    expect(review(ightTrap(1), 'dight')).toMatchObject({ badge: 'inaccuracy', credit: 0.6 });
  });
});

describe('suggestions', () => {
  test('always include a word from the answer list', () => {
    const { best, everyday } = review(ightTrap(1), 'light');
    expect(answers).not.toContain(best.word);
    expect(answers).toContain(everyday.word);
    expect(best.quality).toBe(1);
    expect(everyday.quality).toBeCloseTo(0.83, 2);
  });

  test('are the same word when an everyday word ties an obscure one', () => {
    // FERNS and INFER both separate all four answers, but only INFER is a common word here.
    const everydayWords = ['eight', 'fight', 'infer', 'night', 'right'];
    const small = createLexicon(
      ['eight', 'ferns', 'fight', 'infer', 'night', 'right'],
      everydayWords,
    );
    const { best, everyday, candidateCount } = reviewMove(
      small,
      [],
      ightTrap(1),
      clue('ferns', 'fight'),
    );
    expect(candidateCount).toBe(4);
    expect(best.word).toBe('infer');
    expect(everyday.word).toBe('infer');
  });

  test('score the played word on the same scale', () => {
    const { played, quality } = review(ightTrap(1), 'light');
    expect(played.word).toBe('light');
    expect(played.quality).toBe(quality);
    expect(played.buckets).toBe(2);
  });
});

describe('reviewGame', () => {
  test('judges a real game by what each guess achieved', () => {
    // A real game: SOWER cut 149 answers to 1. PLUMB ruled out five letters. FIGHT found the I.
    const guesses = ['candy', 'sower', 'plumb', 'fight', 'siren'];
    const { moves, accuracy } = reviewGame(lexicon, openers, guesses, 'siren');
    expect(moves.map((move) => [move.candidateCount, move.remainingCount, move.badge])).toEqual([
      [2000, 149, 'book'],
      [149, 1, 'great'],
      [1, 1, 'good'],
      [1, 1, 'good'],
      [1, 0, 'best'],
    ]);
    expect(accuracy).toBe(90);
  });

  test('a guess that solves the word is never worse than Best', () => {
    const { moves } = reviewGame(lexicon, openers, ['stare', 'night', 'light'], 'light');
    expect(moves[2]).toMatchObject({ candidateCount: 4, badge: 'best', credit: 1 });
  });

  test('a big list cut to a single digit is Best', () => {
    // A real hard mode game, where SOWER left nine of 453 answers.
    const { moves } = reviewGame(lexicon, openers, ['candy', 'sower'], 'motto', true);
    expect(moves[1]).toMatchObject({ candidateCount: 453, remainingCount: 9, badge: 'best' });
  });

  test('a guess that cut the list by most of its size is at least Good', () => {
    const { moves } = reviewGame(lexicon, openers, ['sidle', 'quell'], 'revue');
    expect(moves[1]).toMatchObject({ candidateCount: 100, remainingCount: 18, badge: 'good' });
  });

  test('a guess that cut the list in half is at least Inaccuracy', () => {
    const { moves } = reviewGame(lexicon, openers, ['probe', 'dance', 'blare'], 'laugh');
    expect(moves[2]).toMatchObject({ candidateCount: 23, remainingCount: 9, badge: 'inaccuracy' });
  });

  test('narrowing the list is worth nothing on the last guess', () => {
    const guesses = ['bight', 'bight', 'bight', 'bight', 'bight', 'ferns'];
    const { moves } = reviewGame(lexicon, openers, guesses, 'sight');
    expect(moves[5]).toMatchObject({ candidateCount: 8, remainingCount: 1, badge: 'blunder' });
  });

  test('still calls it a blunder to miss the last chance with one answer left', () => {
    const guesses = ['candy', 'sower', 'plumb', 'fight', 'plumb', 'fight'];
    const { moves } = reviewGame(lexicon, openers, guesses, 'siren');
    expect(moves[4].badge).toBe('mistake');
    expect(moves[5].badge).toBe('blunder');
  });

  test('reviews a win move by move', () => {
    const { moves, accuracy } = reviewGame(lexicon, openers, ['crane', 'light'], 'light');
    expect(moves.map((move) => move.guessesLeft)).toEqual([6, 5]);
    expect(moves[1].candidateCount).toBeLessThan(answers.length);
    expect(accuracy).toBe(gameAccuracy(moves.map((move) => move.credit)));
  });

  test('scores a loss the same way', () => {
    const guesses = ['bight', 'eight', 'fight', 'might', 'night', 'right'];
    const { moves, accuracy } = reviewGame(lexicon, openers, guesses, 'light');
    expect(moves).toHaveLength(6);
    expect(moves.map((move) => move.candidateCount).slice(1)).toEqual([8, 7, 6, 5, 4]);
    expect(moves[1].badge).toBe('blunder');
    expect(moves[5].badge).toBe('best');
    expect(accuracy).toBe(gameAccuracy(moves.map((move) => move.credit)));
  });

  test('rates a move without knowing the answer', () => {
    // LIGHT and FIGHT look identical after CRANE, so the next move must be rated identically.
    const secondMove = (answer: string) =>
      reviewGame(lexicon, openers, ['crane', 'moist'], answer).moves[1];
    expect(secondMove('light').played.word).toBe('moist');
    expect(secondMove('light')).toEqual(secondMove('fight'));
  });

  test('explains clues that no listed answer fits', () => {
    const impossible = [{ guess: 'crane', pattern: 242 }, clue('crane', 'light')];
    expect(() => review(impossible, 'light')).toThrow('No listed answer fits these clues');
  });
});

describe('resultShare', () => {
  // [answers before, answers after, guesses left, best move's value, share]
  test.each([
    [100, 0, 1, 5, 1],
    [100, 1, 3, 5, 1],
    [100, 9, 3, 5, 1],
    [90, 9, 3, 5, 1],
    [89, 9, 3, 5, 0.75],
    [1000, 10, 3, 9, 0.75],
    [100, 20, 3, 5, 0.75],
    [100, 50, 3, 5, 0.6],
    [100, 51, 3, 5, Math.log2(100 / 51) / 5],
    [100, 100, 3, 5, 0],
    [100, 10, 1, 1, 0],
  ])('%i answers to %i with %i guesses left', (before, after, guessesLeft, bestValue, share) => {
    expect(resultShare(before, after, guessesLeft, bestValue)).toBeCloseTo(share, 9);
  });

  test('has no minimum with two guesses left, when several answers can still lose the game', () => {
    expect(resultShare(100, 20, 2, 0.5)).toBeCloseTo(Math.log2(5) / Math.log2(100), 9);
  });
});

describe('hard mode', () => {
  const trap = ['bight', 'fight', 'light', 'sight'];

  test('does not blame the player for a trap they cannot escape', () => {
    const normal = reviewGame(lexicon, openers, trap, 'sight').moves;
    const hard = reviewGame(lexicon, openers, trap, 'sight', true).moves;
    expect(normal[1].badge).toBe('blunder');
    expect(hard[1]).toMatchObject({ badge: 'best', credit: 1 });
  });

  test('only ever suggests words the player could have played', () => {
    for (const [answer, ...guesses] of [
      ['sight', ...trap],
      ['siren', 'candy', 'nosed', 'risen'],
      ['geese', 'elves', 'these'],
    ]) {
      const clues = cluesOf(guesses, answer);
      reviewGame(lexicon, openers, guesses, answer, true).moves.forEach((move, turn) => {
        const check = hardModeCheck(clues.slice(0, turn));
        expect(check(move.best.word), move.best.word).toBeNull();
        expect(check(move.everyday.word), move.everyday.word).toBeNull();
      });
    }
  });
});
