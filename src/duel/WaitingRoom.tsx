import { useEffect, useState } from 'react';
import { HomeTitle } from '../components/HomeTitle.tsx';
import { Water } from '../components/Water.tsx';
import type { DuelView } from './types.ts';

interface WaitingRoomProps {
  view: DuelView;
  isExpired: boolean;
  isConnected: boolean;
  /** Replaces an expired code. Says why if that failed. */
  onRenew: () => Promise<string>;
  onCancel: () => void;
  onHome: () => void;
}

/** Before round 1: the code to send, or a wait for a player who is away. */
export function WaitingRoom(props: WaitingRoomProps) {
  const { view, isExpired, isConnected, onRenew, onCancel, onHome } = props;
  const { them, code, isHard } = view;
  const [problem, setProblem] = useState('');
  const renew = async () => {
    setProblem('');
    setProblem(await onRenew());
  };

  // Reaches a host who is in another tab or app.
  useEffect(() => {
    if (!them) return;
    const title = document.title;
    document.title = `${them.name} is here`;
    return () => {
      document.title = title;
    };
  }, [them]);

  return (
    <div className="mx-auto min-h-dvh max-w-[26rem] px-4 pb-4">
      <Water scene="quiet" />
      <header className="-ml-2 py-2">
        <HomeTitle onHome={onHome} />
      </header>
      <main className="flex flex-col items-center gap-3 text-center">
        <h2 className="text-3xl font-semibold">Private room</h2>
        <p className="text-muted">{isHard ? 'Hard' : 'Normal'} mode</p>
        {!them && code && <RoomCode code={code} isExpired={isExpired} onRenew={renew} />}
        <p role="status" className="text-xl">
          {isConnected ? problem || waitingFor(view, isExpired) : 'Reconnecting'}
        </p>
        <button type="button" className="action" onClick={onCancel}>
          Cancel
        </button>
      </main>
    </div>
  );
}

function waitingFor({ them }: DuelView, isExpired: boolean): string {
  if (them) return `Waiting for ${them.name}${them.isAway ? ' to come back' : ''}`;
  return isExpired ? 'That code has expired' : 'Waiting for your friend';
}

interface RoomCodeProps {
  code: string;
  isExpired: boolean;
  onRenew: () => void;
}

function RoomCode({ code, isExpired, onRenew }: RoomCodeProps) {
  const [isCopied, setIsCopied] = useState(false);
  useEffect(() => {
    if (!isCopied) return;
    const timer = setTimeout(() => setIsCopied(false), 2_000);
    return () => clearTimeout(timer);
  }, [isCopied]);

  // Browsers only offer these on a secure address. The code can always be selected by hand.
  const canCopy = Boolean(navigator.clipboard);
  const canShare = Boolean(navigator.share);
  const share = () =>
    navigator
      .share({ text: `Duel me on Wordfish. The code is ${code}`, url: location.origin })
      // Closing the share sheet counts as a failure too.
      .catch(() => {});

  return (
    <>
      <p
        data-testid="room-code"
        className={`select-all text-6xl font-semibold tracking-[0.15em] ${isExpired ? 'text-muted line-through' : ''}`}
      >
        {code}
      </p>
      {isExpired ? (
        <button type="button" className="action action-main" onClick={onRenew}>
          Get a new code
        </button>
      ) : (
        <div className="flex gap-3">
          {canCopy && (
            <button
              type="button"
              className="action action-main min-w-28"
              onClick={() => navigator.clipboard.writeText(code).then(() => setIsCopied(true))}
            >
              {isCopied ? 'Copied' : 'Copy'}
            </button>
          )}
          {canShare && (
            <button type="button" className="action" onClick={share}>
              Share
            </button>
          )}
        </div>
      )}
    </>
  );
}
