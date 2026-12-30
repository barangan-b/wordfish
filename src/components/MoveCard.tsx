import { describeMove } from '../review/describeMove.ts';
import type { ReviewState } from '../worker/useReviews.ts';
import { BadgeIcon } from './BadgeIcon.tsx';
import { WordRow } from './WordRow.tsx';

interface MoveCardProps {
  number: number;
  guess: string;
  answer: string;
  review: ReviewState;
}

export function MoveCard({ number, guess, answer, review }: MoveCardProps) {
  const isSolved = guess === answer;
  return (
    <li className="flex flex-col gap-3 border-2 border-line bg-panel p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <WordRow
          label={`Guess ${number}`}
          word={guess}
          answer={answer}
          className="[--tile:min(11vw,42px)]"
        />
        <CardHeadline review={review} isSolved={isSolved} />
      </div>
      {typeof review === 'object' && (
        <dl>
          {describeMove(review, isSolved).rows.map(({ label, value, badge }) => (
            <div key={label} className="flex justify-between gap-4 border-t border-line py-1.5">
              <dt className="text-muted">{label}</dt>
              <dd className="flex shrink-0 items-center gap-2">
                {badge && <BadgeIcon badge={badge} size={22} />}
                {value}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </li>
  );
}

function CardHeadline({ review, isSolved }: { review: ReviewState; isSolved: boolean }) {
  if (review === 'pending') return <p className="text-xl text-muted">Analyzing</p>;
  if (review === 'failed') return <p className="text-xl">Couldn't analyze this guess</p>;
  return (
    <h3 className="flex items-center gap-2 text-2xl font-semibold">
      {!isSolved && <BadgeIcon badge={review.badge} size={30} />}
      {describeMove(review, isSolved).headline}
    </h3>
  );
}
