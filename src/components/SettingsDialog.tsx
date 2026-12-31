import { useEffect, useRef, useState } from 'react';
import allowed from '../data/allowed_guesses.json' with { type: 'json' };
import answers from '../data/answers.json' with { type: 'json' };
import type { Badge } from '../engine/classifier.ts';
import { playedRows } from '../game/tiles.ts';
import { BADGE_NAMES } from '../review/describeMove.ts';
import { examples } from '../review/examples.ts';
import type { Settings } from '../storage/settings.ts';
import { BadgeIcon } from './BadgeIcon.tsx';
import { Credits } from './Credits.tsx';
import { closeIfOutside } from './closeIfOutside.ts';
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
      <WordLists />
      <Credits />
    </dialog>
  );
}

const MOVE_GUIDE = {
  book: 'Start with a word that usually rules out lots of answers.',
  brilliant:
    'With 4+ answers left, use a turn to test letters. This must help far more than trying any possible answer.',
  great: 'Go from 10 or more answers to a win, or leave just one with a turn to spare.',
  best: 'Make one of the strongest guesses. Either answer in a 50/50 counts.',
  good: 'Find a new clue while you still have time to try every answer left.',
  inaccuracy: 'You made some progress, but another guess could have helped more.',
  mistake: 'Your guess did little to narrow down the answers or help you win.',
  blunder: 'You wasted a turn, like repeating a wrong guess on your last try.',
} satisfies Record<Badge, string>;

function GameExample({ badge }: { badge: Badge }) {
  const { answer, hard, guesses, ratings, turn, before, after, why } = examples[badge];
  return (
    <details name="badge-example">
      <summary className="cursor-pointer py-3 text-ink">
        See example<span className="sr-only"> for {BADGE_NAMES[badge]}</span>
      </summary>
      <div className="mb-2 border-l-2 border-line pl-2">
        <p>
          {hard ? 'Hard' : 'Normal'} mode · Secret word{' '}
          <strong className="text-ink">{answer.toUpperCase()}</strong>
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
          {guesses[turn - 1].toUpperCase()} · Possible answers {before.toLocaleString('en-US')} →{' '}
          {after}
        </p>
        <p className="mt-1">{why}</p>
      </div>
    </details>
  );
}

function WordLists() {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  return (
    <details onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer py-2 text-xl">Word lists and grading</summary>
      <p className="text-muted">
        Accepted guesses are words you can play. Only words on the secret list can be the answer.
      </p>
      <details className="my-3 border-y border-line">
        <summary className="cursor-pointer py-3 text-xl">How to get each badge</summary>
        <p className="text-muted">
          You get credit for a smart guess or a helpful result, whichever scores higher.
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
                <GameExample badge={badge} />
              </dd>
            </div>
          ))}
        </dl>
      </details>
      <label className="block">
        Search both lists
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="block w-full min-h-11 border border-line bg-panel px-3 my-2"
          placeholder="Enter a word or part of one"
        />
      </label>
      {open && (
        <>
          <WordList title="Accepted guesses" words={allowed} query={query} />
          <WordList title="Secret words" words={answers} query={query} />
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
