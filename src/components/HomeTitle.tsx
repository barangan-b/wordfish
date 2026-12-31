import { useEffect, useRef } from 'react';

/** Keep the page heading available without repeating the visible title. */
export function HomeTitle({ onHome }: { onHome: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  // Starts keyboard and screen reader users at the top of the new screen. The button itself isn't
  // focused, because Enter must keep submitting guesses.
  useEffect(() => heading.current?.focus(), []);
  return (
    <h1 ref={heading} tabIndex={-1} aria-label="Wordfish" className="outline-none">
      <button
        type="button"
        aria-label="Back to home"
        className="back grid size-11 place-items-center rounded-full"
        onClick={onHome}
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className="size-6">
          <path
            d="M11 4 3 12l8 8M4 12h17"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
          />
        </svg>
      </button>
    </h1>
  );
}
