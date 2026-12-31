import { useEffect, useState } from 'react';

interface RoomCodeProps {
  code: string;
  isExpired: boolean;
}

/** The code to send, with the one button that suits the device. */
export function RoomCode({ code, isExpired }: RoomCodeProps) {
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
    <div className="flex min-h-14 shrink-0 flex-wrap items-center justify-between gap-3">
      <div>
        <p
          data-testid="room-code"
          className={`select-all text-5xl leading-none font-semibold tracking-[0.12em] ${isExpired ? 'text-muted line-through' : ''}`}
        >
          {code}
        </p>
        <p role="status" className="empty:hidden">
          {isExpired && 'That code has expired'}
        </p>
      </div>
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
