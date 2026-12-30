import { afterAll, beforeAll, expect, test } from 'vitest';
import allowed from '../../src/data/allowed_guesses.json' with { type: 'json' };
import answers from '../../src/data/answers.json' with { type: 'json' };
import { cluesOf } from '../../src/engine/clues.ts';
import { encodeWord, feedback } from '../../src/engine/feedback.ts';
import { hardModeCheck } from '../../src/engine/hardMode.ts';
import { createDuelDatabase, type DuelDatabase } from '../local/database.ts';

let db: DuelDatabase;
beforeAll(async () => {
  db = await createDuelDatabase();
}, 30_000);
afterAll(() => db.close());

const pick = (words: string[]) => words[Math.floor(Math.random() * words.length)];

/** The engine's pattern number as the five digits the server sends. */
const digits = (pattern: number) =>
  Array.from({ length: 5 }, (_, i) => Math.floor(pattern / 3 ** i) % 3).join('');

async function expectSameColors(pairs: { guess: string; answer: string }[]) {
  const { rows } = await db.sql.query<{ colors: string }>(
    `select duel.score(guess, answer) as colors
     from unnest($1::text[], $2::text[]) with ordinality as pairs (guess, answer, n) order by n`,
    [pairs.map(({ guess }) => guess), pairs.map(({ answer }) => answer)],
  );
  const expected = pairs.map(({ guess, answer }) =>
    digits(feedback(encodeWord(guess), encodeWord(answer))),
  );
  expect(rows.map(({ colors }) => colors)).toEqual(expected);
}

test('the server colors random guesses like the solo game', async () => {
  await expectSameColors(
    Array.from({ length: 10_000 }, () => ({ guess: pick(allowed), answer: pick(answers) })),
  );
}, 30_000);

test('the server colors every pattern the words can make like the solo game', async () => {
  const examples = new Map<number, { guess: string; answer: string }>();
  const answerCodes = answers.map((answer) => ({ answer, code: encodeWord(answer) }));
  for (const guess of allowed) {
    const guessCode = encodeWord(guess);
    for (const { answer, code } of answerCodes) {
      const pattern = feedback(guessCode, code);
      if (!examples.has(pattern)) examples.set(pattern, { guess, answer });
    }
  }
  expect(examples.size).toBeGreaterThan(200);
  await expectSameColors([...examples.values()]);
}, 60_000);

test('the server applies hard mode like the solo game', async () => {
  const cases = Array.from({ length: 5_000 }, () => {
    const answer = pick(answers);
    const earlier = Array.from({ length: 1 + Math.floor(Math.random() * 5) }, () => pick(allowed));
    const clues = cluesOf(earlier, answer);
    const check = hardModeCheck(clues);
    // A random word nearly always breaks the rule, so look for one that keeps it half the time.
    const tries = Array.from({ length: 300 }, () => pick(allowed));
    const kept = Math.random() < 0.5 ? tries.find((word) => !check(word)) : undefined;
    const guess = kept ?? pick(allowed);
    return {
      guess,
      earlier,
      colors: clues.map(({ pattern }) => digits(pattern)),
      breaks: check(guess) !== null,
    };
  });
  const { rows } = await db.sql.query<{ breaks: boolean }>(
    `select duel.breaks_hard_mode(
       c->>'guess',
       array(select jsonb_array_elements_text(c->'earlier')),
       array(select jsonb_array_elements_text(c->'colors'))
     ) as breaks
     from jsonb_array_elements($1::jsonb) with ordinality as cases (c, n) order by n`,
    [JSON.stringify(cases)],
  );
  const wrong = cases.filter(({ breaks }, i) => rows[i].breaks !== breaks);
  expect(wrong).toEqual([]);
  expect(cases.filter(({ breaks }) => breaks).length).toBeGreaterThan(500);
  expect(cases.filter(({ breaks }) => !breaks).length).toBeGreaterThan(500);
}, 60_000);
