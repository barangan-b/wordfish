import { createHash } from 'node:crypto';

export interface ScowlWord {
  word: string;
  /** How common the word is: 10 is the most common, 70 is rare. */
  tier: number;
}

export interface WordSources {
  enable: string[];
  scowl: ScowlWord[];
  extraGuesses: string[];
  blockedAnswers: string[];
}

const MAX_ANSWER_TIER = 35;
/** Higher tiers can include sources with stricter license terms. */
const MAX_GUESS_TIER = 70;

const isPlayable = (word: string) => /^[a-z]{5}$/.test(word);

/** True for simple plurals, -s verb forms and -ed past tenses of a known word. */
function isInflected(word: string, known: Set<string>): boolean {
  if (/[^s]s$/.test(word) && known.has(word.slice(0, -1))) return true;
  if (word.endsWith('es') && known.has(word.slice(0, -2))) return true;
  if (word.endsWith('ies') && known.has(`${word.slice(0, -3)}y`)) return true;
  return word.endsWith('ed') && (known.has(word.slice(0, -2)) || known.has(word.slice(0, -1)));
}

export interface WordLists {
  answers: string[];
  allowed: string[];
}

export function buildWordLists(sources: WordSources): WordLists {
  const scowl = sources.scowl.filter(({ tier }) => tier <= MAX_GUESS_TIER);
  const enable = new Set(sources.enable);
  const known = new Set([...enable, ...scowl.map(({ word }) => word)]);
  const blocked = new Set(sources.blockedAnswers);

  const allowed = new Set([...known, ...sources.extraGuesses].filter(isPlayable));
  const answers = new Set(
    scowl
      .filter(({ tier }) => tier <= MAX_ANSWER_TIER)
      .map(({ word }) => word)
      .filter(
        (word) =>
          isPlayable(word) && enable.has(word) && !blocked.has(word) && !isInflected(word, known),
      ),
  );

  return { answers: [...answers].sort(), allowed: [...allowed].sort() };
}

/** Saved with each game, because changing either list changes old reviews. */
export function wordListVersion({ answers, allowed }: WordLists): string {
  return createHash('sha256')
    .update(JSON.stringify([answers, allowed]))
    .digest('hex')
    .slice(0, 8);
}
