import { type ReactNode, useEffect, useRef } from 'react';
import { closeIfOutside } from '../components/closeIfOutside.ts';

interface QuestionDialogProps {
  title: string;
  /** What happens if the player goes on. */
  children?: ReactNode;
  /** The button that changes nothing. */
  stay: string;
  /** The button that goes on. */
  act: string;
  onStay: () => void;
  onAct: () => void;
}

/** Asks before something that can't be undone. */
export function QuestionDialog({ title, children, stay, act, onStay, onAct }: QuestionDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape already closes it
    <dialog
      ref={dialog}
      aria-labelledby="question-title"
      onClose={onStay}
      onClick={closeIfOutside}
      className="m-auto w-[min(92vw,24rem)] border-2 border-line bg-panel p-5 text-ink backdrop:bg-black/60"
    >
      <h2 id="question-title" className="break-words text-3xl font-semibold">
        {title}
      </h2>
      {children && <p className="pt-1 text-xl text-muted">{children}</p>}
      <div className="flex flex-wrap gap-3 pt-5">
        <button
          type="button"
          className="action action-main"
          // Closing it, and not just removing it, puts the focus back where it was.
          onClick={() => dialog.current?.close()}
        >
          {stay}
        </button>
        <button
          type="button"
          className="action"
          onClick={() => {
            dialog.current?.close();
            onAct();
          }}
        >
          {act}
        </button>
      </div>
    </dialog>
  );
}
