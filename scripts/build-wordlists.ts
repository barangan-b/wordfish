import { readFileSync, writeFileSync } from 'node:fs';
import { buildWordLists, type ScowlWord, wordListVersion } from './wordlists/rules.ts';

const TIERS = [10, 20, 35, 40, 50, 55, 60, 70];
const root = new URL('../', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), 'utf8');
const readLines = (path: string) => read(path).split(/\s+/).filter(Boolean);

const scowl: ScowlWord[] = TIERS.flatMap((tier) =>
  ['english', 'american'].flatMap((dialect) => {
    const words: string[] = JSON.parse(
      read(`node_modules/wordlist-english/${dialect}-words-${tier}.json`),
    );
    return words.map((word) => ({ word, tier }));
  }),
);

const lists = buildWordLists({
  enable: readLines('scripts/wordlists/enable1.txt'),
  scowl,
  extraGuesses: readLines('scripts/wordlists/extra_guesses.txt'),
  blockedAnswers: readLines('scripts/wordlists/blocked_answers.txt'),
});

const { answers, allowed } = lists;
const version = wordListVersion(lists);

writeFileSync(new URL('src/data/answers.json', root), `${JSON.stringify(answers)}\n`);
writeFileSync(new URL('src/data/allowed_guesses.json', root), `${JSON.stringify(allowed)}\n`);
writeFileSync(new URL('src/data/version.json', root), `${JSON.stringify(version)}\n`);
console.log(`Version ${version}: ${answers.length} answers, ${allowed.length} allowed guesses`);
