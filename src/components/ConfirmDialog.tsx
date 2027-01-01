import { useEffect, useRef } from 'react';
import { closeIfOutside } from './closeIfOutside.ts';

interface ConfirmDialogProps {
  title: string;
  note: string;
  /** What the button that goes ahead says. */
  action: string;
  onConfirm: () => void;
  onClose: () => void;
}

/** Asks before something that can't be undone. Cancel comes first, so a stray Enter is harmless. */
export function ConfirmDialog({ title, note, action, onConfirm, onClose }: ConfirmDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape already closes it
    <dialog
      ref={dialog}
      aria-labelledby="confirm-title"
      aria-describedby="confirm-note"
      onClose={onClose}
      onClick={closeIfOutside}
      className="m-auto w-[min(92vw,24rem)] rounded-lg border-2 border-line bg-panel p-5 text-ink backdrop:bg-black/60"
    >
      <h2 id="confirm-title" className="text-3xl font-semibold">
        {title}
      </h2>
      <p id="confirm-note" className="pt-1 pb-5 text-xl text-muted">
        {note}
      </p>
      <div className="flex flex-wrap gap-3">
        <button type="button" className="action" onClick={() => dialog.current?.close()}>
          Cancel
        </button>
        <button
          type="button"
          className="action action-main"
          onClick={() => {
            dialog.current?.close();
            onConfirm();
          }}
        >
          {action}
        </button>
      </div>
    </dialog>
  );
}
