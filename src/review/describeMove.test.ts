import { describe, expect, test } from 'vitest';
import allowed from '../data/allowed_guesses.json' with { type: 'json' };
import answers from '../data/answers.json' with { type: 'json' };
import openers from '../data/turn1_scores.json' with { type: 'json' };
import { createLexicon } from '../engine/lexicon.ts';
import { reviewGame } from '../engine/review.ts';
import { BADGE_NAMES, describeMove, explainRating } from './describeMove.ts';

const lexicon = createLexicon(allowed, answers);
const movesOf = (answer: string, ...guesses: string[]) =>
  reviewGame(lexicon, openers, guesses, answer).moves;
const rowsOf = (...args: Parameters<typeof describeMove>) =>
  Object.fromEntries(describeMove(...args).rows.map(({ label, value }) => [label, value]));

describe('a normal turn', () => {
  const [stare, humid] = movesOf('light', 'stare', 'humid');

  test('says what happened, then names one stronger word in plain terms', () => {
    expect(describeMove(humid, false)).toEqual({
      headline: 'Good',
      isSolved: false,
      rows: [
        { label: 'Possible answers', value: '86 before, 14 after' },
        { label: 'Your guess', value: 'Found a new clue' },
        { label: 'Better guess', value: 'POINT, would leave about 3' },
      ],
    });
  });

  test('suggests nothing better after a Book or Great move', () => {
    const [candy, sower] = movesOf('siren', 'candy', 'sower');
    for (const move of [stare, candy, sower]) {
      expect(['book', 'great']).toContain(move.badge);
      expect(rowsOf(move, false)).not.toHaveProperty('Better guess');
    }
  });

  test('still suggests a better start after a weak opener', () => {
    const [fuzzy] = movesOf('light', 'fuzzy');
    expect(rowsOf(fuzzy, false)['Better guess']).toBe('RAISE, would leave about 34');
  });

  test('suggests nothing that would usually have left as many answers', () => {
    const lucky = { ...humid, remainingCount: 3 };
    expect(rowsOf(lucky, false)).not.toHaveProperty('Better guess');
  });

  test('suggests the top move when the player already beat every everyday word', () => {
    const strong = { ...humid, played: { ...humid.played, value: humid.everyday.value } };
    expect(rowsOf(strong, false)['Better guess']).toMatch(/^CHINO, /);
  });

  test('leads with Solved on the winning guess and keeps only the rating and count', () => {
    const [, , light] = movesOf('light', 'stare', 'night', 'light');
    expect(describeMove(light, true)).toEqual({
      headline: 'Solved',
      isSolved: true,
      rows: [
        { label: 'Rating', value: 'Best', badge: 'best' },
        { label: 'Possible answers', value: '4 before this guess' },
      ],
    });
  });
});

describe('the rare badges say why', () => {
  test('Great shows how far the list was cut', () => {
    const [, sower] = movesOf('siren', 'candy', 'sower');
    expect(describeMove(sower, false)).toEqual({
      headline: 'Great',
      isSolved: false,
      rows: [
        { label: 'Why it’s Great', value: 'Cut 149 answers to 1' },
        { label: 'Your guess', value: 'Found a new clue' },
      ],
    });
  });

  test('Great on a winning guess shows how many answers it was solved from', () => {
    const [, light] = movesOf('light', 'stare', 'light');
    expect(describeMove(light, true).rows).toEqual([
      { label: 'Rating', value: 'Great', badge: 'great' },
      { label: 'Why it’s Great', value: 'Solved from 86 answers' },
    ]);
  });

  test('Brilliant explains the sacrifice', () => {
    const [, ferns] = movesOf('sight', 'bight', 'ferns');
    expect(describeMove(ferns, false)).toEqual({
      headline: 'Brilliant',
      isSolved: false,
      rows: [
        { label: 'Why it’s Brilliant', value: 'Gave up a win now to learn more' },
        { label: 'Possible answers', value: '8 before, 1 after' },
        { label: 'Your guess', value: 'Found a new clue' },
      ],
    });
  });

  test('other badges need no reason', () => {
    const [stare, night] = movesOf('light', 'stare', 'night');
    for (const move of [stare, night]) {
      expect(
        describeMove(move, false)
          .rows.map(({ label }) => label)
          .join(),
      ).not.toContain('Why');
    }
  });
});

describe('what the guess taught', () => {
  const lesson = (kind: 'found' | 'ruledOut' | 'nothing', lettersRuledOut: number) => {
    const [, night] = movesOf('light', 'stare', 'night');
    return rowsOf({ ...night, learned: { kind, lettersRuledOut } }, false)['Your guess'];
  };
  test('is said in one short line', () => {
    expect(lesson('found', 2)).toBe('Found a new clue');
    expect(lesson('ruledOut', 5)).toBe('Ruled out 5 letters');
    expect(lesson('ruledOut', 1)).toBe('Ruled out 1 letter');
    expect(lesson('ruledOut', 0)).toBe('Ruled out a spot');
    expect(lesson('nothing', 0)).toBe('No new clue');
  });
});

test('explains a word that fits every clue but is not a likely answer', () => {
  const [, dight, light] = movesOf('light', 'bight', 'dight', 'light');
  expect(rowsOf(dight, false)['About your guess']).toBe('Real word, but never the answer');
  expect(rowsOf(light, true)).not.toHaveProperty('About your guess');
});

test('explains why a clue earned Good and either 50/50 choice earns Best', () => {
  const moves = movesOf('float', 'cloud', 'atone', 'bloat', 'gloat', 'float');
  expect(explainRating(moves[2])).toContain('enough guesses to try every answer left');
  expect(explainRating(moves[3])).toContain('either one gets Best');
  expect(explainRating(moves[4])).toContain('only word that still fit');
});

test('says when a guess did not settle which of two words is right', () => {
  const [, , alone] = movesOf('float', 'cloud', 'atone', 'alone');
  expect(alone.badge).toBe('mistake');
  expect(explainRating(alone)).toBe(
    'Only FLOAT and GLOAT still fit. ALONE didn’t show which one was right.',
  );
});

test('shows both equally strong choices when BLOAT leaves both answers', () => {
  const move = movesOf('float', 'cloud', 'atone', 'bloat', 'float')[2];
  expect(move.badge).toBe('good');
  const rows = rowsOf(move, false);
  expect(rows['It had to be']).toBe('FLOAT or GLOAT');
  expect(rows).not.toHaveProperty('Better guess');
});

describe('when guesses run out', () => {
  const trap = movesOf('light', 'bight', 'eight', 'fight', 'might', 'night', 'right');

  test('shows the chance to win with two guesses left', () => {
    // Five answers left, and NIGHT only separates itself from the rest: 2 of 5.
    expect(rowsOf(trap[4], false)['Your guess']).toBe('40% chance to win');
    expect(rowsOf(trap[4], false)['Better guess']).toMatch(/^[A-Z]{5}, 100% chance to win$/);
  });

  test('names the same better word on the card and in the explanation', () => {
    for (const move of trap.slice(1, 5)) {
      const word = rowsOf(move, false)['Better guess'].slice(0, 5);
      expect(explainRating(move)).toContain(`${word} `);
    }
  });

  test('says only whether the word could win on the last guess', () => {
    const rows = rowsOf(trap[5], false);
    expect(rows['Possible answers']).toBe('4 before, 3 after');
    expect(rows['Your guess']).toBe('Could have won');
    expect(rows).not.toHaveProperty('Better guess');
  });

  test('says a word could not win on the last guess', () => {
    const last = movesOf('light', 'bight', 'eight', 'fight', 'might', 'night', 'ferns')[5];
    expect(rowsOf(last, false)['Your guess']).toBe('Could not win');
    expect(rowsOf(last, false)['Better guess']).toMatch(/^[A-Z]IGHT, could have won$/);
  });
});

describe('when only one likely answer is left', () => {
  const moves = movesOf('siren', 'candy', 'sower', 'plumb', 'fight', 'plumb', 'plumb');

  test('names it once and says what the guess taught', () => {
    expect(describeMove(moves[2], false).rows).toEqual([
      { label: 'Possible answers', value: 'Only SIREN was left' },
      { label: 'Your guess', value: 'Ruled out 5 letters' },
    ]);
    expect(rowsOf(moves[3], false)['Your guess']).toBe('Found a new clue');
    expect(rowsOf(moves[4], false)['Your guess']).toBe('No new clue');
  });
  test('says a wasted last guess could not win', () => {
    expect(rowsOf(moves[5], false)['Your guess']).toBe('Could not win');
  });
});

test('no card ever mentions bits', () => {
  for (const guesses of [
    ['fuzzy', 'mummy', 'puppy'],
    ['stare', 'night'],
  ]) {
    for (const move of movesOf('light', ...guesses)) {
      expect(JSON.stringify(describeMove(move, false))).not.toMatch(/\bbits?\b/i);
    }
  }
});

test('every badge has a name', () => {
  expect(BADGE_NAMES).toEqual({
    brilliant: 'Brilliant',
    great: 'Great',
    best: 'Best',
    book: 'Book',
    good: 'Good',
    inaccuracy: 'Inaccuracy',
    mistake: 'Mistake',
    blunder: 'Blunder',
  });
});

test('a card about the other player never says "your"', () => {
  const moves = [
    ...movesOf('light', 'stare', 'humid', 'fuzzy', 'fuzzy', 'fight', 'light'),
    ...movesOf('siren', 'candy', 'sower'),
    { ...movesOf('light', 'stare')[0], isUnlikelyAnswer: true },
  ];
  const words = moves.flatMap((move) =>
    [true, false].map((isSolved) => JSON.stringify(describeMove(move, isSolved, true))),
  );
  expect(words.join(' ')).toContain('Their guess');
  expect(words.join(' ')).toContain('About their guess');
  expect(words.join(' ')).not.toMatch(/your/i);
});
