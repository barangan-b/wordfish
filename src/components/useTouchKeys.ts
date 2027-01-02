import { useEffect, useRef } from 'react';

/** Makes the keys answer a finger like a phone's own keyboard. They type as soon as they are touched,
    because a browser drops the click when thumbs overlap or slip, and a touch that lands beside a key
    counts for the closest one. A mouse and a screen reader still click. */
export function useTouchKeys() {
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const keyboard = ref.current;
    if (!keyboard) return;
    const pressed = new Map<number, HTMLButtonElement>();

    const onStart = (event: TouchEvent) => {
      // No click may follow. It would type twice, or press what takes the keyboard's place.
      event.preventDefault();
      for (const touch of event.changedTouches) {
        const key = closestKey(keyboard, touch);
        if (!key) continue;
        pressed.set(touch.identifier, key);
        key.dataset.pressed = 'true';
        key.click();
      }
    };
    const onEnd = (event: TouchEvent) => {
      for (const { identifier } of event.changedTouches) {
        const key = pressed.get(identifier);
        pressed.delete(identifier);
        if (key && ![...pressed.values()].includes(key)) delete key.dataset.pressed;
      }
    };

    // React listens passively, which can't hold back the click.
    keyboard.addEventListener('touchstart', onStart, { passive: false });
    keyboard.addEventListener('touchend', onEnd);
    keyboard.addEventListener('touchcancel', onEnd);
    return () => {
      keyboard.removeEventListener('touchstart', onStart);
      keyboard.removeEventListener('touchend', onEnd);
      keyboard.removeEventListener('touchcancel', onEnd);
    };
  }, []);

  return ref;
}

function closestKey(keyboard: HTMLElement, { clientX, clientY }: Touch) {
  let closest: HTMLButtonElement | undefined;
  let shortest = Number.POSITIVE_INFINITY;
  for (const key of keyboard.querySelectorAll('button')) {
    const { left, right, top, bottom } = key.getBoundingClientRect();
    const distance = Math.hypot(
      Math.max(left - clientX, 0, clientX - right),
      Math.max(top - clientY, 0, clientY - bottom),
    );
    if (distance < shortest) {
      shortest = distance;
      closest = key;
    }
  }
  return closest;
}
