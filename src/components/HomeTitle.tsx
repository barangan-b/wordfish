import { useEffect, useRef } from 'react';

/** The title of every screen but home, which leads back there. */
export function HomeTitle({ onHome }: { onHome: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  // Starts keyboard and screen reader users at the top of the new screen. The button itself isn't
  // focused, because Enter must keep submitting guesses.
  useEffect(() => heading.current?.focus(), []);
  return (
    <h1
      ref={heading}
      tabIndex={-1}
      className="text-2xl font-semibold outline-none min-[360px]:text-3xl"
    >
      <button type="button" className="flex min-h-11 items-center gap-1.5" onClick={onHome}>
        <svg aria-hidden="true" viewBox="0 0 10 16" className="h-4 text-muted">
          <path d="M8 2 2 8l6 6" fill="none" stroke="currentColor" strokeWidth="2.5" />
        </svg>
        Wordfish
      </button>
    </h1>
  );
}
