import { type ReactNode, useState } from 'react';
import { MAX_GUESSES } from '../game/gameReducer.ts';

/** Points that win a match. */
const TARGET = 5;
const DOTS = Array.from({ length: TARGET }, (_, i) => i);

export interface ScoreSide {
  name: string;
  score: number;
  guessCount: number;
  /** Takes the place of the guess count, for example when the connection is lost. */
  status?: string;
}

interface ScoreBarProps {
  mine: ScoreSide;
  theirs: ScoreSide;
  secondsLeft: number;
  round: number;
  /** The Leave button. */
  children: ReactNode;
}

export function ScoreBar({ mine, theirs, secondsLeft, round, children }: ScoreBarProps) {
  return (
    <header className="score-bar">
      <Side side={mine} />
      <div className="flex flex-col items-center">
        <Timer secondsLeft={secondsLeft} />
        <p className="leading-6">Round {round}</p>
        {children}
      </div>
      <Side side={theirs} isTheirs />
    </header>
  );
}

export function Timer({ secondsLeft }: { secondsLeft: number }) {
  return (
    // A timer isn't read aloud every second, unlike other live text.
    <p role="timer" className="text-3xl leading-8 font-semibold tabular-nums">
      {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, '0')}
    </p>
  );
}

function Side({ side, isTheirs = false }: { side: ScoreSide; isTheirs?: boolean }) {
  const { name, score, guessCount, status } = side;
  const [shown, setShown] = useState({ score, newDot: -1 });
  if (shown.score !== score)
    setShown({ score, newDot: score === shown.score + 1 ? score - 1 : -1 });
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset is for form controls, not a score
    <div
      role="group"
      aria-label={name}
      className={`flex min-w-0 flex-col ${isTheirs ? 'items-end text-right' : 'items-start'}`}
    >
      <p className="max-w-full truncate text-2xl leading-8 font-semibold">{name}</p>
      {/* Fills from the outer edge inward on both sides. */}
      <div
        role="img"
        aria-label={score === 1 ? '1 point' : `${score} points`}
        className={`flex h-6 items-center gap-1.5 ${isTheirs ? 'flex-row-reverse' : ''}`}
      >
        {DOTS.map((i) => (
          <span key={i} className="dot" data-new={i === shown.newDot} data-filled={i < score} />
        ))}
      </div>
      <p className="leading-7 whitespace-nowrap text-muted">
        {status ?? `${guessCount} of ${MAX_GUESSES} guesses`}
      </p>
    </div>
  );
}
