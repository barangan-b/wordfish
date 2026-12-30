import { useEffect, useRef } from 'react';
import type { Settings } from '../storage/settings.ts';
import { Credits } from './Credits.tsx';

interface SettingsDialogProps {
  settings: Settings;
  onChange: (settings: Settings) => void;
  onClose: () => void;
}

const THEMES = [
  { highContrast: false, name: 'Green and yellow', note: 'The classic colors' },
  {
    highContrast: true,
    name: 'White and blue',
    note: 'Easier to tell apart if you are color-blind',
  },
];

export function SettingsDialog({ settings, onChange, onClose }: SettingsDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  const close = () => {
    dialog.current?.close();
    onClose();
  };

  return (
    <dialog
      ref={dialog}
      aria-labelledby="settings-title"
      onClose={onClose}
      className="m-auto max-h-[85dvh] w-[min(92vw,30rem)] overflow-y-auto border-2 border-line bg-panel p-5 text-ink backdrop:bg-black/60"
    >
      <h2 id="settings-title" className="text-3xl font-semibold">
        Settings
      </h2>
      <fieldset className="pb-4">
        <legend className="pt-5 text-2xl">Tile colors</legend>
        {THEMES.map(({ highContrast, name, note }) => (
          <label key={name} className="flex cursor-pointer items-center gap-3 pt-3">
            <input
              type="radio"
              name="tile-colors"
              className="size-6 shrink-0"
              aria-label={name}
              checked={settings.highContrast === highContrast}
              onChange={() => onChange({ ...settings, highContrast })}
            />
            <span className="flex-1 leading-tight">
              <span className="block text-xl">{name}</span>
              <span className="text-muted">{note}</span>
            </span>
            <span
              aria-hidden="true"
              className="sample"
              data-contrast={highContrast ? 'high' : 'normal'}
            >
              <span className="tile" data-state="correct">
                A
              </span>
              <span className="tile" data-state="present">
                B
              </span>
            </span>
          </label>
        ))}
      </fieldset>
      {typeof navigator.vibrate === 'function' && (
        <label className="flex items-center gap-3 mb-4 min-h-11 text-xl cursor-pointer">
          <input
            type="checkbox"
            className="size-6"
            checked={settings.vibration}
            onChange={(e) => onChange({ ...settings, vibration: e.currentTarget.checked })}
          />
          Vibration
        </label>
      )}
      <Credits />
      <button type="button" className="action mt-5" onClick={close}>
        Close
      </button>
    </dialog>
  );
}
