import allowed from '../data/allowed_guesses.json' with { type: 'json' };
import answers from '../data/answers.json' with { type: 'json' };
import openers from '../data/turn1_scores.json' with { type: 'json' };
import type { Clue } from '../engine/clues.ts';
import { createLexicon } from '../engine/lexicon.ts';
import { type MoveReview, reviewMove } from '../engine/review.ts';

export interface AnalyzerRequest {
  id: number;
  clues: Clue[];
  played: Clue;
  isHard: boolean;
}

export type AnalyzerResponse = { id: number; review: MoveReview } | { id: number; error: string };

const lexicon = createLexicon(allowed, answers);

self.onmessage = ({ data }: MessageEvent<AnalyzerRequest>) => {
  const { id, clues, played, isHard } = data;
  let response: AnalyzerResponse;
  try {
    response = { id, review: reviewMove(lexicon, openers, clues, played, isHard) };
  } catch (error) {
    response = { id, error: String(error) };
  }
  self.postMessage(response);
};
