import { useEffect, useRef, useState } from 'react';
import { cluesOf } from '../engine/clues.ts';
import type { MoveReview } from '../engine/review.ts';
import { analyzeMove } from './analyzer.ts';

export type ReviewState = MoveReview | 'pending' | 'failed';

export interface ReviewableGame {
  id: string;
  answer: string;
  guesses: string[];
  isHard: boolean;
}

/** Analyzes each guess as it is played. Returns one entry per guess, by game ID. */
export function useReviews(games: ReviewableGame[]): Map<string, ReviewState[]> {
  // Keyed by game and turn, so a late result can never land in another game.
  const [results, setResults] = useState<Record<string, ReviewState>>({});
  const requested = useRef(new Set<string>());

  useEffect(() => {
    for (const { id, answer, guesses, isHard } of games) {
      const clues = cluesOf(guesses, answer);
      clues.forEach((played, turn) => {
        const key = `${id}/${turn}`;
        if (requested.current.has(key)) return;
        requested.current.add(key);
        analyzeMove(clues.slice(0, turn), played, isHard)
          .catch((): ReviewState => 'failed')
          .then((result) => setResults((previous) => ({ ...previous, [key]: result })));
      });
    }
  }, [games]);

  return new Map(
    games.map(({ id, guesses }) => [
      id,
      guesses.map((_, turn) => results[`${id}/${turn}`] ?? 'pending'),
    ]),
  );
}
