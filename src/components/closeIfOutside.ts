import type { MouseEvent } from 'react';

/** Closes a popup after a click beside it. Safari before 27.3 doesn't know `closedby`. */
export function closeIfOutside({
  currentTarget,
  clientX,
  clientY,
  target,
}: MouseEvent<HTMLDialogElement>) {
  // A click on a button inside, which a keyboard can make too, is not for the popup itself.
  if (target !== currentTarget) return;
  const { left, right, top, bottom } = currentTarget.getBoundingClientRect();
  const isInside = clientX >= left && clientX <= right && clientY >= top && clientY <= bottom;
  if (!isInside) currentTarget.close();
}
