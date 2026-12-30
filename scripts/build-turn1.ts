import { writeFileSync } from 'node:fs';
import allowed from '../src/data/allowed_guesses.json' with { type: 'json' };
import answers from '../src/data/answers.json' with { type: 'json' };
import { createLexicon } from '../src/engine/lexicon.ts';
import { openerEntropies } from '../src/engine/review.ts';

const DECIMALS = 5;
const scores = openerEntropies(createLexicon(allowed, answers)).map((entropy) =>
  Number(entropy.toFixed(DECIMALS)),
);

writeFileSync(
  new URL('../src/data/turn1_scores.json', import.meta.url),
  `${JSON.stringify(scores)}\n`,
);
console.log(`${scores.length} opener scores`);
