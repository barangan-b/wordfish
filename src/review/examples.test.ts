import { expect, test } from 'vitest';
import allowed from '../data/allowed_guesses.json' with { type: 'json' };
import answers from '../data/answers.json' with { type: 'json' };
import openers from '../data/turn1_scores.json' with { type: 'json' };
import { cluesOf } from '../engine/clues.ts';
import { hardModeCheck } from '../engine/hardMode.ts';
import { createLexicon } from '../engine/lexicon.ts';
import { reviewGame } from '../engine/review.ts';
import { examples } from './examples.ts';

const lexicon = createLexicon(allowed, answers);
for (const [badge, example] of Object.entries(examples)) {
  test(`the ${badge} example matches a real game`, () => {
    const { guesses, answer, hard, ratings, turn, before, after } = example;
    expect(answers).toContain(answer);
    expect(guesses.at(-1)).toBe(answer);
    const clues = cluesOf(guesses, answer);
    guesses.forEach((guess, index) => {
      expect(allowed).toContain(guess);
      if (hard) expect(hardModeCheck(clues.slice(0, index))(guess)).toBeNull();
    });
    const { moves } = reviewGame(lexicon, openers, guesses, answer, hard);
    expect(moves.map((move) => move.badge)).toEqual(ratings);
    expect(moves[turn - 1]).toMatchObject({ badge, candidateCount: before, remainingCount: after });
  });
}
