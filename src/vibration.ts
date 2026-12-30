const cues = { key: 10, refusal: [20, 45, 20], win: [40, 60, 80] };

export function vibrate(enabled: boolean, cue: keyof typeof cues) {
  if (!enabled || typeof navigator.vibrate !== 'function') return;
  try {
    navigator.vibrate(cues[cue]);
  } catch {
    // A device can block vibration even when the browser exposes it.
  }
}
