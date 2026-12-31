import { useEffect, useRef, useState } from 'react';

/** How long a row takes to flip, and what waited for it to appear. As in `index.css`. */
const FLIP_TIME = 1_400;

/** The row to flip: one that was just played, and not those already there after a reload. */
export function useRevealedRow(round: number, count: number): number {
  const [seen, setSeen] = useState({ round, count, revealed: -1 });
  if (seen.round === round && seen.count === count) return seen.revealed;
  const revealed = seen.round === round && count > seen.count ? count - 1 : -1;
  setSeen({ round, count, revealed });
  return revealed;
}

/** Whether a row is still flipping, so that nothing else may give its colors away. */
export function useIsFlipping(revealedRow: number): boolean {
  const [doneRow, setDoneRow] = useState(-1);
  useEffect(() => {
    const timer = setTimeout(() => setDoneRow(revealedRow), revealedRow < 0 ? 0 : FLIP_TIME);
    return () => clearTimeout(timer);
  }, [revealedRow]);
  return revealedRow >= 0 && doneRow !== revealedRow;
}

/** What to show meanwhile: the value from before the row began to flip. */
export function useSettled<T>(value: T, isFlipping: boolean): T {
  const settled = useRef(value);
  useEffect(() => {
    if (!isFlipping) settled.current = value;
  });
  return isFlipping ? settled.current : value;
}
