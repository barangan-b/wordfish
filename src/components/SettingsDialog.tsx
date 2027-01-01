import { useEffect, useRef, useState } from 'react';
import allowed from '../data/allowed_guesses.json' with { type: 'json' };
import answers from '../data/answers.json' with { type: 'json' };
import type { Badge } from '../engine/classifier.ts';
import { playedRows } from '../game/tiles.ts';
import { BADGE_NAMES } from '../review/describeMove.ts';
import { exampleFor } from '../review/examples.ts';
import type { Settings } from '../storage/settings.ts';
import { BadgeIcon } from './BadgeIcon.tsx';
import { Credits } from './Credits.tsx';
import { closeIfOutside } from './closeIfOutside.ts';
import { ModePicker } from './ModePicker.tsx';
import { WordRow } from './WordRow.tsx';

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

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape already closes it
    <dialog
      ref={dialog}
      aria-labelledby="settings-title"
      onClose={onClose}
      onClick={closeIfOutside}
      className="m-auto max-h-[85dvh] w-[min(92vw,30rem)] overflow-y-auto overscroll-contain scroll-pt-20 border-2 border-line bg-panel px-5 pb-5 text-ink backdrop:bg-black/60"
    >
      <header className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-panel py-3">
        <h2 id="settings-title" className="text-3xl font-semibold">
          Settings
        </h2>
        <button type="button" className="action" onClick={() => dialog.current?.close()}>
          Close
        </button>
      </header>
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
      <label className="mb-4 flex cursor-pointer items-center gap-3">
        <input
          type="checkbox"
          className="size-6 shrink-0"
          checked={settings.enterOnRight}
          onChange={(e) => onChange({ ...settings, enterOnRight: e.currentTarget.checked })}
        />
        <span className="leading-tight">
          <span className="block text-xl">Swap Enter and Delete</span>
          <span className="text-muted">Delete on the left, Enter on the right</span>
        </span>
      </label>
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
      <WordLists isHard={settings.hardMode} />
      <Credits />
    </dialog>
  );
}

const MOVE_GUIDE = {
  book: 'A strong first word.',
  brilliant:
    'With 4 or more possible answers, you played a word that couldn’t win. But it helped far more than trying to win.',
  great: 'There were 10 or more possible answers. You won, or left just one with a guess to spare.',
  best: 'One of the strongest guesses, or the winning word. If only two words are left, either one counts.',
  good: 'A helpful guess, but not the strongest.',
  inaccuracy: 'It helped a little. Another word would have helped more.',
  mistake: 'It barely helped.',
  blunder: 'A wasted guess, like playing the same wrong word again on your last try.',
} satisfies Record<Badge, string>;

function GameExample({ badge, isHard }: { badge: Badge; isHard: boolean }) {
  const { answer, guesses, ratings, turn, before, after, why } = exampleFor(badge, isHard);
  return (
    <details name="badge-example">
      <summary className="cursor-pointer py-3 text-ink">
        See example<span className="sr-only"> for {BADGE_NAMES[badge]}</span>
      </summary>
      <div className="mb-2 border-l-2 border-line pl-2">
        <p>
          The answer is <strong className="text-ink">{answer.toUpperCase()}</strong>
        </p>
        <ol className="my-3 space-y-1.5">
          {playedRows(guesses, answer).map((row, i) => (
            <li
              key={row.word}
              className={i + 1 === turn ? 'bg-line/40 text-ink font-semibold' : ''}
            >
              <div className="flex items-center gap-2 flex-wrap py-1">
                <WordRow
                  label={`Guess ${i + 1}: ${row.word.toUpperCase()}`}
                  {...row}
                  className="[--tile:clamp(19px,6vw,30px)] gap-1"
                />
                <span className="flex items-center gap-1">
                  <BadgeIcon badge={ratings[i]} size={18} />
                  {BADGE_NAMES[ratings[i]]}
                </span>
              </div>
            </li>
          ))}
        </ol>
        <p className="text-ink">
          {guesses[turn - 1].toUpperCase()} · Possible answers: {before.toLocaleString('en-US')}{' '}
          before, {after} after
        </p>
        <p className="mt-1">{why}</p>
      </div>
    </details>
  );
}

function WordLists({ isHard }: { isHard: boolean }) {
  /** Only for the badge examples. Starts on the player's own mode. */
  const [isHardShown, setIsHardShown] = useState(isHard);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  return (
    <details onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer py-2 text-xl">Words and badges</summary>
      <p className="text-muted">
        The answer is always a common word. You can guess rare words too.
      </p>
      <details className="my-3 border-y border-line">
        <summary className="cursor-pointer py-3 text-xl">What the badges mean</summary>
        <p className="text-muted">
          Every guess gets a badge. Smart guesses score well, and so do lucky ones.
        </p>
        <div className="examples-mode">
          <span aria-hidden="true">Examples for</span>
          <ModePicker
            legend="Examples for"
            isHard={isHardShown}
            isLocked={false}
            onPick={setIsHardShown}
          />
        </div>
        <p className="pt-2 text-muted">
          {isHardShown
            ? 'Your next guess must use the clues you found.'
            : 'You can skip the clues you found.'}
        </p>
        <dl className="py-3 space-y-3">
          {(Object.keys(MOVE_GUIDE) as Badge[]).map((badge) => (
            <div key={badge}>
              <dt className="flex items-center gap-2 font-semibold">
                <BadgeIcon badge={badge} size={22} />
                {BADGE_NAMES[badge]}
              </dt>
              <dd className="leading-snug text-muted">
                <p className="pl-[30px]">{MOVE_GUIDE[badge]}</p>
                <GameExample badge={badge} isHard={isHardShown} />
              </dd>
            </div>
          ))}
        </dl>
      </details>
      <label className="block">
        Find a word
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="block w-full min-h-11 border border-line bg-panel px-3 my-2"
          placeholder="Type a word or part of one"
        />
      </label>
      {open && (
        <>
          <WordList title="Words you can guess" words={allowed} query={query} />
          <WordList title="Words that can be the answer" words={answers} query={query} />
        </>
      )}
    </details>
  );
}

function WordList({ title, words, query }: { title: string; words: string[]; query: string }) {
  const search = query.trim().toLowerCase();
  const matches = search ? words.filter((word) => word.includes(search)) : words;
  return (
    <details>
      <summary className="cursor-pointer py-2 text-lg">
        {title} ({matches.length.toLocaleString('en-US')})
      </summary>
      <section
        aria-label={title}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: Keyboard users need to scroll the word list.
        tabIndex={0}
        className="max-h-44 overflow-y-auto text-muted leading-loose"
      >
        {matches.length ? matches.join(' ').toUpperCase() : 'No matches'}
      </section>
    </details>
  );
}
