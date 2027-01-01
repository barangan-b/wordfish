import { Choices } from './Choices.tsx';

const MODES = [
  { label: 'Normal', value: false },
  { label: 'Hard', value: true },
];

interface ModePickerProps {
  isHard: boolean;
  /** Set once the first guess is played, when the mode can no longer change. */
  isLocked: boolean;
  onPick: (isHard: boolean) => void;
  /** Names the choice for screen readers. */
  legend?: string;
}

export function ModePicker({ isHard, isLocked, onPick, legend = 'Game mode' }: ModePickerProps) {
  if (isLocked) {
    return (
      <p className="text-lg text-muted">
        {isHard ? 'Hard' : 'Normal'}
        <span className="max-[400px]:sr-only"> mode</span>
      </p>
    );
  }
  return <Choices legend={legend} options={MODES} value={isHard} onPick={onPick} />;
}
