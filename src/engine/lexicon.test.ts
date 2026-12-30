import { expect, test } from 'vitest';
import { createLexicon } from './lexicon.ts';

const lexicon = createLexicon(['aahed', 'crane', 'slate'], ['crane', 'slate']);

test('numbers words in list order and marks which can be answers', () => {
  expect(lexicon.words).toEqual(['aahed', 'crane', 'slate']);
  expect(lexicon.isAnswer).toEqual([false, true, true]);
  expect(lexicon.answerIds).toEqual([1, 2]);
  expect(lexicon.idOf('slate')).toBe(2);
});

test('rejects a word that is not in the list', () => {
  expect(() => lexicon.idOf('zzzzz')).toThrow('"zzzzz" is not in the word list');
});

test('rejects an answer that players could not type', () => {
  expect(() => createLexicon(['crane'], ['slate'])).toThrow('"slate" is not in the word list');
});
