import { useCallback, useEffect, useState } from 'react';
import type { Settings } from '../storage/settings.ts';
import type { DuelApi } from './api.ts';
import { DuelMatch } from './DuelMatch.tsx';
import { NO_ANSWER } from './problems.ts';
import { rememberDuel, wasInDuel } from './resume.ts';
import { StartScreen } from './StartScreen.tsx';
import type { DuelView } from './types.ts';

interface DuelAppProps {
  api: DuelApi;
  settings: Settings;
  onSettingsChange: (settings: Settings) => void;
  onHome: () => void;
}

/** Everything behind the Duel button. */
export default function DuelApp({ api, settings, onSettingsChange, onHome }: DuelAppProps) {
  const [match, setMatch] = useState<DuelView | null>(null);
  const [isLooking, setIsLooking] = useState(true);
  /** Something to say on the start screen. */
  const [notice, setNotice] = useState('');

  const open = useCallback((next: DuelView | null) => {
    rememberDuel(next !== null);
    setMatch(next);
  }, []);

  // Looks for a match that was still going when the app was closed.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only when the duel screens open
  useEffect(() => {
    let isGone = false;
    const isReturning = wasInDuel();
    api
      .current()
      .then(({ match: current }) => {
        if (isGone) return;
        open(current);
        // The app opened here by itself, and there is nothing to return to.
        if (!current && isReturning) onHome();
      })
      .catch(() => !isGone && setNotice(NO_ANSWER))
      .finally(() => !isGone && setIsLooking(false));
    return () => {
      isGone = true;
    };
  }, [api, open]);

  if (isLooking) return <p className="p-6 text-center text-xl text-muted">Connecting</p>;

  if (!match) {
    return (
      <StartScreen
        api={api}
        name={settings.duelName}
        notice={notice}
        onMatch={(next, name) => {
          setNotice('');
          onSettingsChange({ ...settings, duelName: name });
          open(next);
        }}
        onHome={onHome}
      />
    );
  }

  return (
    <DuelMatch
      // Each match starts with a clean slate.
      key={match.id}
      api={api}
      initial={match}
      onMatch={open}
      onExit={(reason = '') => {
        setNotice(reason);
        open(null);
      }}
      onHome={() => {
        open(null);
        onHome();
      }}
    />
  );
}
