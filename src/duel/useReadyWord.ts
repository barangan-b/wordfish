import { useState } from 'react';
import { playedRows, type TileState } from '../game/tiles.ts';
import { useTyping } from '../game/useTyping.ts';

const READY = 'ready';
export const TYPE_READY = 'Type READY and press Enter';

/** Colors each letter as it is typed, the way a whole guess would be. */
function liveColors(typed: string): TileState[] {
  // The rules color whole words, so the rest is filled with a letter that isn't in READY.
  const [{ states }] = playedRows([typed.padEnd(READY.length, 'z')], READY);
  return states.slice(0, typed.length);
}

interface ReadyWordOptions {
  isReady: boolean;
  /** Something else is asking for the keyboard. */
  isPaused?: boolean;
  onReady: (word: string) => Promise<unknown>;
}

/** Typing READY, before a duel or in a group's room. */
export function useReadyWord({ isReady, isPaused = false, onReady }: ReadyWordOptions) {
  const [draft, setDraft] = useState('');
  const [hint, setHint] = useState(TYPE_READY);
  const [isSending, setIsSending] = useState(false);

  const isLocked = isReady || isSending;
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
  useTyping(!isLocked && !isPaused, keys);

  // Nothing is typed after a reload.
  const word = isReady ? READY : draft;
  return {
    word,
    states: liveColors(word),
    hint: isSending ? 'Getting ready' : hint,
    isLocked,
    keys,
  };
}
