import { useId, useState } from 'react';
import type { PlayedRow } from '../game/tiles.ts';
import { BADGE_NAMES, describeMove, explainRating } from '../review/describeMove.ts';
import type { ReviewState } from '../worker/useReviews.ts';
import { BadgeIcon } from './BadgeIcon.tsx';
import { WordRow } from './WordRow.tsx';

interface MoveCardProps {
  number: number;
  row: PlayedRow;
  isSolved: boolean;
  review: ReviewState;
  /** The guess was made by a duel opponent. */
  isTheirs?: boolean;
}

export function MoveCard({ number, row, isSolved, review, isTheirs }: MoveCardProps) {
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  const rating = typeof review === 'object' && (
    <button
      type="button"
      aria-controls={id}
      aria-expanded={expanded}
      className="flex min-h-11 items-center gap-1.5 cursor-pointer hover:underline"
      onClick={() => setExpanded(!expanded)}
    >
      <BadgeIcon badge={review.badge} size={isSolved ? 22 : 30} />
      {BADGE_NAMES[review.badge]}
      <svg
        aria-hidden="true"
        width="14"
        height="14"
        viewBox="0 0 16 16"
        className={expanded ? 'rotate-180' : ''}
      >
        <path d="M2 5l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2" />
      </svg>
    </button>
  );
  return (
    <li className="rating flex flex-col gap-3 border-2 border-line bg-panel p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <WordRow
          label={`Guess ${number}`}
          word={row.word}
          states={row.states}
          className="[--tile:min(11vw,42px)]"
        />
        {review === 'pending' ? (
          <p className="text-xl text-muted">Analyzing</p>
        ) : review === 'failed' ? (
          <p className="text-xl">Couldn't analyze this guess</p>
        ) : (
          <h3 className="text-2xl font-semibold">{isSolved ? 'Solved' : rating}</h3>
        )}
      </div>
      {typeof review === 'object' && (
        <dl>
          {describeMove(review, isSolved, isTheirs).rows.map(({ label, value, badge }) => (
            <div
              key={label}
              className="flex items-center justify-between gap-4 border-t border-line py-1.5"
            >
              <dt className="shrink-0 text-muted">{label}</dt>
              <dd className="text-right">{badge ? rating : value}</dd>
            </div>
          ))}
        </dl>
      )}
      {typeof review === 'object' && (
        <div id={id} hidden={!expanded} className="border-l-2 border-line pl-3 leading-snug">
          <p className="font-semibold">Why {BADGE_NAMES[review.badge]}?</p>
          <p className="text-muted">{explainRating(review)}</p>
        </div>
      )}
    </li>
  );
}
