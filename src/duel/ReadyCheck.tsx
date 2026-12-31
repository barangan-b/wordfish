import { useEffect, useState } from 'react';
import { Keyboard } from '../components/Keyboard.tsx';
import { WordRow } from '../components/WordRow.tsx';
import { playedRows, type TileState } from '../game/tiles.ts';
import { useTyping } from '../game/useTyping.ts';
import type { DuelPlayer, DuelView } from './types.ts';

interface ReadyCheckProps {
  vibration: boolean;
  onReady: (word: string) => Promise<unknown>;
  view: DuelView;
  them: DuelPlayer;
  /** How long strangers still have to get ready. Null among friends. */
  secondsLeft: number | null;
  isConnected: boolean;
  onCancel: () => void;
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
export function ReadyCheck(props: ReadyCheckProps) {
  const { view, them, onReady, onCancel, vibration, isConnected, secondsLeft } = props;
  /** Said once, because a screen reader would talk over the typing if it counted down. */
  const [timeToSay] = useState(secondsLeft);
  const [draft, setDraft] = useState('');
  const [hint, setHint] = useState(TYPE_READY);
  const [isSending, setIsSending] = useState(false);
  const { me } = view;

  // Reaches a player who is in another tab or app.
  const { name } = them;
  useEffect(() => {
    const title = document.title;
    document.title = `${name} is here`;
    return () => {
      document.title = title;
    };
  }, [name]);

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
