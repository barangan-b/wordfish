import { useEffect } from 'react';

interface TypingHandlers {
  onLetter: (letter: string) => void;
  onDelete: () => void;
  onEnter: () => void;
}

/** Lets a physical keyboard play while the board takes letters. */
export function useTyping(isActive: boolean, { onLetter, onDelete, onEnter }: TypingHandlers) {
  useEffect(() => {
    if (!isActive) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === 'Backspace') {
        onDelete();
      } else if (/^[a-z]$/i.test(event.key)) {
        // Typing returns to the game, so Enter then submits instead of pressing a focused button.
        if (event.target instanceof HTMLButtonElement) event.target.blur();
        onLetter(event.key.toLowerCase());
      } else if (event.key === 'Enter' && !event.repeat) {
        // A focused button handles its own Enter.
        if (!(event.target instanceof HTMLButtonElement)) onEnter();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });
}
