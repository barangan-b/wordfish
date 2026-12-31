import type { ReviewableGame } from '../../worker/useReviews.ts';
import type { GroupView } from '../types.ts';

export const groupGameId = (matchId: string, round: number) => `${matchId}/${round}`;

/** This player's guesses in each round that ended, ready for a review. */
export function groupGames({ id, isHard, rounds }: GroupView): ReviewableGame[] {
  return rounds.flatMap(({ number, word, mine }) =>
    word === null
      ? []
      : {
          id: groupGameId(id, number),
          answer: word,
          guesses: mine.map((guess) => guess.word ?? ''),
          isHard,
        },
  );
}
