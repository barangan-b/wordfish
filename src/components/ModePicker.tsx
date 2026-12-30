const MODES = [
  { name: 'Normal', isHard: false },
  { name: 'Hard', isHard: true },
];

interface ModePickerProps {
  isHard: boolean;
  /** Set once the first guess is played, when the mode can no longer change. */
  isLocked: boolean;
  onPick: (isHard: boolean) => void;
}

export function ModePicker({ isHard, isLocked, onPick }: ModePickerProps) {
  if (isLocked) return <p className="text-lg text-muted">{isHard ? 'Hard' : 'Normal'} mode</p>;
  return (
    <fieldset className="flex border-2 border-line text-lg">
      <legend className="sr-only">Game mode</legend>
      {MODES.map((mode) => (
        <label key={mode.name} className="mode">
          <input
            type="radio"
            name="game-mode"
            className="absolute inset-0 cursor-pointer appearance-none"
            checked={isHard === mode.isHard}
            onChange={() => onPick(mode.isHard)}
          />
          {mode.name}
        </label>
      ))}
    </fieldset>
  );
}
