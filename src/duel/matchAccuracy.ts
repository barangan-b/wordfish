import { gameAccuracy } from '../engine/accuracy.ts';
import type { ReviewState } from '../worker/useReviews.ts';

/** One player's accuracy over all their guesses in a match, or null if they made none. */
export function matchAccuracy(rounds: ReviewState[][]): number | 'pending' | 'failed' | null {
  const credits: number[] = [];
  let isFailed = false;
  for (const review of rounds.flat()) {
    if (review === 'pending') return 'pending';
    if (review === 'failed') isFailed = true;
    else credits.push(review.credit);
  }
  if (isFailed) return 'failed';
  return credits.length > 0 ? gameAccuracy(credits) : null;
}
