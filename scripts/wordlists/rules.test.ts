import { describe, expect, test } from 'vitest';
import { buildWordLists, type WordSources, wordListVersion } from './rules.ts';

const build = (sources: Partial<WordSources>) =>
  buildWordLists({ enable: [], scowl: [], extraGuesses: [], blockedAnswers: [], ...sources });

describe('allowed guesses', () => {
  test('combine ENABLE, SCOWL and extra guesses, sorted without duplicates', () => {
    const { allowed } = build({
      enable: ['crane', 'aahed'],
      scowl: [
        { word: 'crane', tier: 10 },
        { word: 'cyber', tier: 60 },
      ],
      extraGuesses: ['salet'],
    });
    expect(allowed).toEqual(['aahed', 'crane', 'cyber', 'salet']);
  });

  test('keep only five lowercase letters', () => {
    const { allowed } = build({ enable: ['crane', 'cranes', 'cat', "can't", 'Paris', 'élans'] });
    expect(allowed).toEqual(['crane']);
  });

  test('exclude SCOWL tiers above 70, which carry stricter terms', () => {
    const { allowed } = build({
      scowl: [
        { word: 'cyber', tier: 70 },
        { word: 'zzzzz', tier: 80 },
      ],
    });
    expect(allowed).toEqual(['cyber']);
  });
});

describe('answers', () => {
  test('need to be common in SCOWL and present in ENABLE', () => {
    const { answers } = build({
      enable: ['crane', 'aahed', 'elfin'],
      scowl: [
        { word: 'crane', tier: 35 },
        { word: 'elfin', tier: 40 },
        { word: 'cyber', tier: 20 },
      ],
    });
    expect(answers).toEqual(['crane']);
  });

  test.each([
    ['plural in -s', 'books', 'book'],
    ['plural in -es', 'boxes', 'box'],
    ['plural in -ies', 'skies', 'sky'],
    ['past tense in -ed', 'acted', 'act'],
    ['past tense of a word ending in e', 'baked', 'bake'],
  ])('drop a %s', (_label, word, base) => {
    const { answers, allowed } = build({ enable: [word, base], scowl: [{ word, tier: 10 }] });
    expect(answers).toEqual([]);
    expect(allowed).toEqual([word]);
  });

  test.each(['glass', 'bleed'])('keep %s, which only looks inflected', (word) => {
    const { answers } = build({ enable: [word, 'glas'], scowl: [{ word, tier: 10 }] });
    expect(answers).toEqual([word]);
  });

  test('leave out blocked words but still accept them as guesses', () => {
    const { answers, allowed } = build({
      enable: ['liker'],
      scowl: [{ word: 'liker', tier: 35 }],
      blockedAnswers: ['liker'],
    });
    expect(answers).toEqual([]);
    expect(allowed).toEqual(['liker']);
  });
});

describe('word list version', () => {
  const lists = { answers: ['crane'], allowed: ['crane', 'salet'] };

  test('stays the same for the same lists', () => {
    expect(wordListVersion(lists)).toBe(wordListVersion(structuredClone(lists)));
    expect(wordListVersion(lists)).toMatch(/^[0-9a-f]{8}$/);
  });

  test('changes when either list changes', () => {
    const version = wordListVersion(lists);
    expect(wordListVersion({ ...lists, answers: ['salet'] })).not.toBe(version);
    expect(wordListVersion({ ...lists, allowed: ['crane'] })).not.toBe(version);
  });
});
