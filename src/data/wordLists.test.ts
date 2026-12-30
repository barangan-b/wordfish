import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import allowed from './allowed_guesses.json' with { type: 'json' };
import answers from './answers.json' with { type: 'json' };

const blocked = readFileSync(
  new URL('../../scripts/wordlists/blocked_answers.txt', import.meta.url),
  'utf8',
)
  .split(/\s+/)
  .filter(Boolean);

test('no blocked word can be the secret word, but each is still a valid guess', () => {
  expect(blocked.length).toBeGreaterThan(50);
  expect(blocked.filter((word) => answers.includes(word))).toEqual([]);
  expect(blocked.filter((word) => !allowed.includes(word))).toEqual([]);
});
