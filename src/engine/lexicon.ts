import { encodeWord } from './feedback.ts';

/** The word lists in the form the engine scans. A word's id is its place in `words`. */
export interface Lexicon {
  words: string[];
  codes: Uint8Array[];
  isAnswer: boolean[];
  answerIds: number[];
  /** Throws if the word is not an allowed guess. */
  idOf(word: string): number;
}

export function createLexicon(allowed: string[], answers: string[]): Lexicon {
  const ids = new Map(allowed.map((word, id) => [word, id]));
  const idOf = (word: string) => {
    const id = ids.get(word);
    if (id === undefined) throw new Error(`"${word}" is not in the word list`);
    return id;
  };

  const answerIds = answers.map(idOf);
  const isAnswer = allowed.map(() => false);
  for (const id of answerIds) isAnswer[id] = true;

  return { words: allowed, codes: allowed.map(encodeWord), isAnswer, answerIds, idOf };
}
