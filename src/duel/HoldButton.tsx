import { type Dispatch, type KeyboardEvent, type PointerEvent, useEffect } from 'react';
import type { PeekEvent } from './peek.ts';

interface HoldButtonProps {
  /** Whose board it shows. */
  name: string;
  isShown: boolean;
  dispatch: Dispatch<PeekEvent>;
}

const isPressKey = ({ key }: KeyboardEvent) => key === ' ' || key === 'Enter';

/** Shows the other board while it is held, or until the next tap. */
export function HoldButton({ name, isShown, dispatch }: HoldButtonProps) {
  useEffect(() => {
    // A call or an app switch takes the finger's release with it.
    const interrupt = () => dispatch({ type: 'interrupt' });
    window.addEventListener('blur', interrupt);
    document.addEventListener('visibilitychange', interrupt);
    return () => {
      window.removeEventListener('blur', interrupt);
      document.removeEventListener('visibilitychange', interrupt);
    };
  }, [dispatch]);

  const onPointerMove = ({ clientX, clientY, currentTarget, pointerId }: PointerEvent) => {
    if (!currentTarget.hasPointerCapture(pointerId)) return;
    const { left, right, top, bottom } = currentTarget.getBoundingClientRect();
    if (clientX >= left && clientX <= right && clientY >= top && clientY <= bottom) return;
    currentTarget.releasePointerCapture(pointerId);
    dispatch({ type: 'interrupt' });
  };

  return (
    <button
      type="button"
      className="hold"
      aria-pressed={isShown}
      onPointerDown={({ button, currentTarget, pointerId, timeStamp }) => {
        if (button !== 0) return;
        currentTarget.setPointerCapture(pointerId);
        dispatch({ type: 'press', at: timeStamp });
      }}
      onPointerMove={onPointerMove}
      onPointerUp={({ timeStamp }) => dispatch({ type: 'release', at: timeStamp })}
      onPointerCancel={() => dispatch({ type: 'interrupt' })}
      // Keeps focus off a clicked button, so a physical Enter still submits the guess.
      onMouseDown={(event) => event.preventDefault()}
      // A long press would open a menu on Android.
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        if (!isPressKey(event)) return;
        event.preventDefault();
        if (!event.repeat) dispatch({ type: 'press', at: event.timeStamp });
      }}
      onKeyUp={(event) => {
        if (!isPressKey(event)) return;
        event.preventDefault();
        dispatch({ type: 'release', at: event.timeStamp });
      }}
      onBlur={() => dispatch({ type: 'interrupt' })}
      onClick={({ detail }) => {
        // Fingers and mice were handled above. They count their clicks, and assistive tools don't.
        if (detail === 0) dispatch({ type: 'click' });
      }}
    >
      {isShown ? `Showing ${name}'s board` : `Hold to see ${name}'s board`}
    </button>
  );
}
