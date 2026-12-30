import { useId } from 'react';

interface ChoicesProps<T> {
  /** Names the group for screen readers. */
  legend: string;
  options: { value: T; label: string }[];
  value: T;
  onPick: (value: T) => void;
}

/** A row of choices, of which one is picked. */
export function Choices<T extends string | number | boolean>({
  legend,
  options,
  value,
  onPick,
}: ChoicesProps<T>) {
  const name = useId();
  return (
    <fieldset className="flex flex-wrap border-2 border-line text-lg">
      <legend className="sr-only">{legend}</legend>
      {options.map((option) => (
        <label key={option.label} className="mode">
          <input
            type="radio"
            name={name}
            className="absolute inset-0 cursor-pointer appearance-none"
            checked={option.value === value}
            onChange={() => onPick(option.value)}
          />
          {option.label}
        </label>
      ))}
    </fieldset>
  );
}
