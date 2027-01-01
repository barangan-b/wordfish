import { describe, expect, test } from 'vitest';
import allowed from '../data/allowed_guesses.json' with { type: 'json' };
import answers from '../data/answers.json' with { type: 'json' };
import openers from '../data/turn1_scores.json' with { type: 'json' };
import type { Badge } from '../engine/classifier.ts';
import { cluesOf } from '../engine/clues.ts';
import { hardModeCheck } from '../engine/hardMode.ts';
import { createLexicon } from '../engine/lexicon.ts';
import { reviewGame } from '../engine/review.ts';
import { BADGE_NAMES } from './describeMove.ts';
import { exampleFor } from './examples.ts';

const lexicon = createLexicon(allowed, answers);
const badges = Object.keys(BADGE_NAMES) as Badge[];

describe.each([
  { mode: 'Normal', isHard: false },
  { mode: 'Hard', isHard: true },
])('in $mode mode', ({ isHard }) => {
  test.each(badges)('the %s example matches a real game', (badge) => {
    const { guesses, answer, ratings, turn, before, after } = exampleFor(badge, isHard);
    expect(answers).toContain(answer);
    expect(guesses.at(-1)).toBe(answer);
    const clues = cluesOf(guesses, answer);
    guesses.forEach((guess, index) => {
      expect(allowed).toContain(guess);
      if (isHard) expect(hardModeCheck(clues.slice(0, index))(guess)).toBeNull();
    });
    // Each set shows what its mode allows. The first guess has no clues to use or skip yet.
    const found = clues.slice(0, turn - 1);
    if (turn > 1 && isHard) expect(found.some(({ pattern }) => pattern > 0)).toBe(true);
    if (turn > 1 && !isHard) expect(hardModeCheck(found)(guesses[turn - 1])).not.toBeNull();
    const { moves } = reviewGame(lexicon, openers, guesses, answer, isHard);
    expect(moves.map((move) => move.badge)).toEqual(ratings);
    expect(moves[turn - 1]).toMatchObject({ badge, candidateCount: before, remainingCount: after });
  });
});

test('the two modes share no words', () => {
  const words = (isHard: boolean) => badges.flatMap((badge) => exampleFor(badge, isHard).guesses);
  const normal = new Set(words(false));
  expect(words(true).filter((word) => normal.has(word))).toEqual([]);
});
