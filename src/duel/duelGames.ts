import type { ReviewableGame } from '../worker/useReviews.ts';
import type { DuelView, Side } from './types.ts';

export const duelGameId = (matchId: string, round: number, side: Side) =>
  `${matchId}/${round}/${side}`;

/** Both players' guesses in each round that ended, ready for a review. */
export function duelGames({ id, isHard, rounds }: DuelView): ReviewableGame[] {
  return rounds.flatMap(({ number, word, mine, theirs }) => {
    if (word === null) return [];
    const gameOf = (side: Side, guesses: typeof mine): ReviewableGame => ({
      id: duelGameId(id, number, side),
      answer: word,
      guesses: guesses.map((guess) => guess.word ?? ''),
      isHard,
    });
    return [gameOf('me', mine), gameOf('them', theirs)];
  });
}
