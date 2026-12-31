import { useEffect, useState } from 'react';
import { Keyboard } from '../components/Keyboard.tsx';
import { WordRow } from '../components/WordRow.tsx';
import type { TileState } from '../game/tiles.ts';
import type { DuelPlayer, DuelView } from './types.ts';
import { TYPE_READY, useReadyWord } from './useReadyWord.ts';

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

/** Both players type READY, so nobody is caught out by round 1. */
export function ReadyCheck(props: ReadyCheckProps) {
  const { view, them, onReady, onCancel, vibration, isConnected, secondsLeft } = props;
  /** Said once, because a screen reader would talk over the typing if it counted down. */
  const [timeToSay] = useState(secondsLeft);
  const { me } = view;
  const { word, states, hint, isLocked, keys } = useReadyWord({ isReady: me.isReady, onReady });

  // Reaches a player who is in another tab or app.
  const { name } = them;
  useEffect(() => {
    const title = document.title;
    document.title = `${name} is here`;
    return () => {
      document.title = title;
    };
  }, [name]);

  let status = hint;
  if (!isConnected) status = 'Reconnecting';
  else if (me.isReady) status = `Waiting for ${them.name}${them.isAway ? ' to come back' : ''}`;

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
          <WordRow label="Ready check" word={word} states={states} className="ready-word" />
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
