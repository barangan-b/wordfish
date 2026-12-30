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
}

export function ModePicker({ isHard, isLocked, onPick }: ModePickerProps) {
  if (isLocked) return <p className="text-lg text-muted">{isHard ? 'Hard' : 'Normal'} mode</p>;
  return <Choices legend="Game mode" options={MODES} value={isHard} onPick={onPick} />;
}
