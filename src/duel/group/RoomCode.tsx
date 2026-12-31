import { useEffect, useState } from 'react';

interface RoomCodeProps {
  code: string;
  isExpired: boolean;
  /** Only for the host. */
  onNewCode?: () => void;
}

/** The code to send, with the one button that suits the device. */
export function RoomCode({ code, isExpired, onNewCode }: RoomCodeProps) {
  const [isCopied, setIsCopied] = useState(false);
  useEffect(() => {
    if (!isCopied) return;
    const timer = setTimeout(() => setIsCopied(false), 2_000);
    return () => clearTimeout(timer);
  }, [isCopied]);

  // Browsers only offer these on a secure address. The code can always be selected by hand.
  const canCopy = Boolean(navigator.clipboard);
  // A phone's share sheet can copy too. On a computer, copying is the shorter way.
  const isPhone = matchMedia('(pointer: coarse)').matches;
  const canShare = Boolean(navigator.share) && (isPhone || !canCopy);
  const share = () =>
    navigator
      .share({
        text: `Play Wordfish with me. The code is ${code}`,
        url: new URL(`/?join=${code}`, location.origin).href,
      })
      // Closing the share sheet counts as a failure too.
      .catch(() => {});

  return (
    <div className="flex min-h-16 shrink-0 flex-wrap items-center justify-between gap-x-2">
      <div>
        <div className="flex items-center gap-1">
          <p
            data-testid="room-code"
            className={`select-all text-[2.75rem] leading-none font-semibold tracking-[0.12em] ${isExpired ? 'text-muted line-through' : ''}`}
          >
            {code}
          </p>
          {!isExpired && onNewCode && (
            <button
              type="button"
              aria-label="New code"
              title="New code"
              className="grid size-11 place-items-center text-muted"
              onClick={onNewCode}
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5">
                <path
                  d="M20 12a8 8 0 1 1-2.6-5.9M20 3v5h-5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                />
              </svg>
            </button>
          )}
        </div>
        <p role="status" className="empty:hidden">
          {isExpired && 'That code has expired'}
        </p>
      </div>
      {isExpired && onNewCode && (
        <button type="button" className="action action-main" onClick={onNewCode}>
          New code
        </button>
      )}
      {!isExpired && canShare && (
        <button type="button" className="action" onClick={share}>
          Share
        </button>
      )}
      {!isExpired && canCopy && !canShare && (
        <button
          type="button"
          className="action min-w-24"
          onClick={() => navigator.clipboard.writeText(code).then(() => setIsCopied(true))}
        >
          {isCopied ? 'Copied' : 'Copy'}
        </button>
      )}
    </div>
  );
}
