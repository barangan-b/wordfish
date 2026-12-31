import { useEffect, useState } from 'react';
import { HomeTitle } from '../components/HomeTitle.tsx';
import { Keyboard } from '../components/Keyboard.tsx';
import { Water } from '../components/Water.tsx';
import { WordRow } from '../components/WordRow.tsx';
import { playedRows, type TileState } from '../game/tiles.ts';
import { useTyping } from '../game/useTyping.ts';
import type { DuelPlayer, DuelView } from './types.ts';

interface WaitingRoomProps {
  vibration: boolean;
  onReady: (word: string) => Promise<unknown>;
  view: DuelView;
  isExpired: boolean;
  /** How long strangers still have to get ready. Null among friends. */
  secondsLeft: number | null;
  isConnected: boolean;
  /** Replaces an expired code. Says why if that failed. */
  onRenew: () => Promise<string>;
  onCancel: () => void;
  onHome: () => void;
}

/** Before round 1: the code to send, then the ready check once both are in the room. */
export function WaitingRoom(props: WaitingRoomProps) {
  const { view, isExpired, isConnected, onRenew, onCancel, onHome } = props;
  const { them, code, isHard } = view;
  const [problem, setProblem] = useState('');
  const renew = async () => {
    setProblem('');
    setProblem(await onRenew());
  };

  // Reaches a host who is in another tab or app.
  const friend = them?.name;
  useEffect(() => {
    if (!friend) return;
    const title = document.title;
    document.title = `${friend} is here`;
    return () => {
      document.title = title;
    };
  }, [friend]);

  if (them) return <ReadyCheck {...props} />;

  return (
    <div className="mx-auto min-h-dvh max-w-[26rem] px-4 pb-4">
      <Water scene="quiet" />
      <header className="-ml-2 py-2">
        <HomeTitle onHome={onHome} />
      </header>
      <main className="flex flex-col items-center gap-3 text-center">
        <h2 className="text-3xl font-semibold">Private room</h2>
        <p className="text-muted">{isHard ? 'Hard' : 'Normal'} mode</p>
        {code && <RoomCode code={code} isExpired={isExpired} onRenew={renew} />}
        <p role="status" className="text-xl">
          {isConnected
            ? problem || (isExpired ? 'That code has expired' : 'Waiting for your friend')
            : 'Reconnecting'}
        </p>
        <button type="button" className="action" onClick={onCancel}>
          Cancel
        </button>
      </main>
    </div>
  );
}

const READY = 'ready';
const TYPE_READY = 'Type READY and press Enter';

/** Colors each letter as it is typed, the way a whole guess would be. */
function liveColors(typed: string): TileState[] {
  // The rules color whole words, so the rest is filled with a letter that isn't in READY.
  const [{ states }] = playedRows([typed.padEnd(READY.length, 'z')], READY);
  return states.slice(0, typed.length);
}

/** Both players type READY, so nobody is caught out by round 1. */
function ReadyCheck(props: WaitingRoomProps) {
  const { view, onReady, onCancel, vibration, isConnected, secondsLeft } = props;
  /** Said once, because a screen reader would talk over the typing if it counted down. */
  const [timeToSay] = useState(secondsLeft);
  const [draft, setDraft] = useState('');
  const [hint, setHint] = useState(TYPE_READY);
  const [isSending, setIsSending] = useState(false);
  const { me, them } = view;
  const isLocked = me.isReady || isSending;
  const edit = (change: (word: string) => string) => {
    if (isLocked) return;
    setHint(TYPE_READY);
    setDraft(change);
  };
  const keys = {
    onLetter: (letter: string) => edit((word) => (word.length === 5 ? word : word + letter)),
    onDelete: () => edit((word) => word.slice(0, -1)),
    onEnter: async () => {
      if (isLocked) return;
      if (draft !== READY) {
        setHint('Try again. Type READY.');
        setDraft('');
        return;
      }
      setIsSending(true);
      await onReady(draft);
      // Only seen if the server didn't answer. Otherwise the player is ready by now.
      setHint('Press Enter to try again');
      setIsSending(false);
    },
  };
  useTyping(!isLocked, keys);

  if (!them) return null;
  // Nothing is typed after a reload.
  const word = me.isReady ? READY : draft;
  let status = hint;
  if (!isConnected) status = 'Reconnecting';
  else if (me.isReady) status = `Waiting for ${them.name}${them.isAway ? ' to come back' : ''}`;
  else if (isSending) status = 'Getting ready';

  return (
    <main className="ready-check mx-auto flex min-h-dvh max-w-lg flex-col gap-3 px-2 py-3 text-center">
      <header className="flex w-full items-center justify-between">
        <span className="text-xl text-muted">{view.isHard ? 'Hard' : 'Normal'} mode</span>
        <button type="button" className="action" onClick={onCancel}>
          Cancel
        </button>
      </header>
      <div className="ready-main flex w-full grow flex-col items-center gap-3">
        <div className="flex w-full grow flex-col items-center justify-center gap-3">
          <h2 className="text-3xl font-semibold">Get ready</h2>
          <WordRow label="Ready check" word={word} states={liveColors(word)} />
          <p role="status" className="text-xl">
            {status}
            {timeToSay !== null && status === TYPE_READY && (
              <span className="sr-only">. You have {timeToSay} seconds.</span>
            )}
          </p>
          {secondsLeft !== null && (
            <p aria-hidden="true" className="text-muted">
              {secondsLeft} {secondsLeft === 1 ? 'second' : 'seconds'} left
            </p>
          )}
          <div className="my-2 grid w-full grid-cols-2 items-end gap-3" aria-live="polite">
            <Readiness player={me} label={`${me.name} (you)`} />
            <Readiness player={them} label={them.name} />
          </div>
        </div>
        {/* Keeps its space, so the tiles don't jump. */}
        <div className={`w-full max-w-lg ${isLocked ? 'invisible' : ''}`}>
          <Keyboard {...keys} states={NO_CLUES} vibration={vibration} />
        </div>
      </div>
    </main>
  );
}

const NO_CLUES = new Map<string, TileState>();

function Readiness({ player, label }: { player: DuelPlayer; label: string }) {
  const { isReady, isAway } = player;
  const color = isReady && !isAway ? 'correct' : 'present';
  let text = isReady ? 'Ready' : 'Getting ready';
  if (isAway) text = 'Away';
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset is for form controls
    <div role="group" aria-label={label} className="min-w-0">
      <p className="break-all text-xl">{label}</p>
      <p
        className="mt-1 border-2 px-2 py-1 font-semibold"
        style={{
          background: `var(--${color})`,
          color: `var(--on-${color})`,
          borderColor: isReady && !isAway ? 'var(--correct)' : 'var(--present-edge)',
        }}
      >
        {text}
      </p>
    </div>
  );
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
      .share({
        text: `Duel me on Wordfish. The code is ${code}`,
        url: new URL(`/?join=${code}`, location.origin).href,
      })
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
