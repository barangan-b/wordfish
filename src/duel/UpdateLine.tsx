import { useState } from 'react';
import { updateNow, useIsUpdateReady } from '../updates.ts';
import { TOO_OLD } from './problems.ts';

interface UpdateLineProps {
  /** The server refused this version. */
  isTooOld: boolean;
  name: string;
  code: string;
}

const TEXTS = {
  updating: 'Updating',
  busy: 'Finish your game in the other window first',
  failed: "Couldn't update. Check your connection.",
};

/** Offers a new version of the app. */
export function UpdateLine({ isTooOld, name, code }: UpdateLineProps) {
  const isReady = useIsUpdateReady();
  const [state, setState] = useState<'idle' | keyof typeof TEXTS>('idle');
  const isShown = isReady || isTooOld;
  const text = state === 'idle' ? (isTooOld ? TOO_OLD : 'New version ready') : TEXTS[state];

  const update = async () => {
    if (state === 'updating') return;
    setState('updating');
    setState(await updateNow(name, code));
  };

  return (
    <div className={isShown ? 'flex flex-wrap items-center justify-between gap-3 py-2' : ''}>
      <p role="status" className="flex-1 basis-40">
        {isShown && text}
      </p>
      {isShown && (
        <button type="button" className="action" onClick={update}>
          Update
        </button>
      )}
    </div>
  );
}
