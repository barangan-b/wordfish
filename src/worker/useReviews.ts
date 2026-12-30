import { useEffect, useRef, useState } from 'react';
import { cluesOf } from '../engine/clues.ts';
import type { MoveReview } from '../engine/review.ts';
import type { GameState } from '../game/gameReducer.ts';
import { analyzeMove } from './analyzer.ts';

export type ReviewState = MoveReview | 'pending' | 'failed';

/** Analyzes each guess as it is played. Returns one entry per guess. */
export function useReviews({ id, answer, guesses, isHard }: GameState): ReviewState[] {
  // Keyed by game and turn, so a late result can never land in another game.
  const [results, setResults] = useState<Record<string, ReviewState>>({});
  const requested = useRef(new Set<string>());

  useEffect(() => {
    const clues = cluesOf(guesses, answer);
    clues.forEach((played, turn) => {
      const key = `${id}/${turn}`;
      if (requested.current.has(key)) return;
      requested.current.add(key);
      analyzeMove(clues.slice(0, turn), played, isHard)
        .catch((): ReviewState => 'failed')
        .then((result) => setResults((previous) => ({ ...previous, [key]: result })));
    });
  }, [id, answer, guesses, isHard]);

  return guesses.map((_, turn) => results[`${id}/${turn}`] ?? 'pending');
}
