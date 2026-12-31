import { useEffect, useRef } from 'react';
import { closeIfOutside } from '../components/closeIfOutside.ts';

interface LeaveDialogProps {
  /** The player who wins if you leave. */
  name: string;
  onStay: () => void;
  onLeave: () => void;
}

export function LeaveDialog({ name, onStay, onLeave }: LeaveDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape already closes it
    <dialog
      ref={dialog}
      aria-labelledby="leave-title"
      onClose={onStay}
      onClick={closeIfOutside}
      className="m-auto w-[min(92vw,24rem)] border-2 border-line bg-panel p-5 text-ink backdrop:bg-black/60"
    >
      <h2 id="leave-title" className="text-3xl font-semibold">
        Leave the duel?
      </h2>
      <p className="pt-1 pb-5 text-xl text-muted">{name} gets the win.</p>
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          className="action action-main"
          // Closing it, and not just removing it, puts the focus back where it was.
          onClick={() => dialog.current?.close()}
        >
          Keep playing
        </button>
        <button type="button" className="action" onClick={onLeave}>
          Leave
        </button>
      </div>
    </dialog>
  );
}
