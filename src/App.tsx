import { lazy, Suspense, useEffect, useReducer, useState } from 'react';
import { HomeScreen } from './components/HomeScreen.tsx';
import { SettingsDialog } from './components/SettingsDialog.tsx';
import { newGame, SoloGame } from './components/SoloGame.tsx';
import { Water } from './components/Water.tsx';
import { duelBackend } from './duel/api.ts';
import { DuelUnavailable } from './duel/DuelUnavailable.tsx';
import { wasInDuel } from './duel/resume.ts';
import { gameReducer } from './game/gameReducer.ts';
import { loadLatestGame } from './storage/games.ts';
import { DEFAULT_SETTINGS, loadSettings, type Settings, saveSettings } from './storage/settings.ts';
import { useIsOnline } from './useIsOnline.ts';

const backend = duelBackend();

// Solo players never download the duel screens at the start. A failed download must not take solo
// play down with it.
const DuelApp = lazy(() =>
  import('./duel/DuelApp.tsx').catch(() => ({ default: DuelUnavailable })),
);

export function App() {
  // The solo game lives here, so going home and back keeps it even when it can't be saved.
  const [game, dispatch] = useReducer(gameReducer, DEFAULT_SETTINGS.hardMode, newGame);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  /** The app was closed during a duel, and opened there again by itself. */
  const [isReopened, setIsReopened] = useState(wasInDuel);
  const [screen, setScreen] = useState<'home' | 'solo' | 'duel'>(isReopened ? 'duel' : 'home');
  const [isReady, setIsReady] = useState(false);
  const [canSave, setCanSave] = useState(true);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const isOnline = useIsOnline();

  useEffect(() => {
    Promise.all([loadLatestGame(), loadSettings()])
      .then(([saved, savedSettings]) => {
        dispatch(
          saved
            ? {
                type: 'load',
                game: saved.guesses.length ? saved : { ...saved, isHard: savedSettings.hardMode },
              }
            : { type: 'mode', isHard: savedSettings.hardMode },
        );
        setSettings(savedSettings);
      })
      .catch(() => setCanSave(false))
      .finally(() => setIsReady(true));
  }, []);

  useEffect(() => {
    document.documentElement.dataset.contrast = settings.highContrast ? 'high' : 'normal';
  }, [settings.highContrast]);

  const changeSettings = (next: Settings) => {
    setSettings(next);
    saveSettings(next).catch(() => setCanSave(false));
  };

  if (!isReady) return null;
  const goHome = () => {
    setIsReopened(false);
    setScreen('home');
  };
  const openSettings = () => setIsSettingsOpen(true);

  return (
    <>
      {screen !== 'home' && <Water scene="play" />}
      {screen === 'home' && (
        <HomeScreen
          canContinue={game.status === 'playing' && game.guesses.length > 0}
          duel={isOnline ? 'ready' : 'offline'}
          onSolo={() => setScreen('solo')}
          onDuel={() => setScreen('duel')}
          onSettings={openSettings}
        />
      )}
      {screen === 'solo' && (
        <SoloGame
          game={game}
          dispatch={dispatch}
          settings={settings}
          canSave={canSave}
          isPaused={isSettingsOpen}
          onSettingsChange={changeSettings}
          onSaveFailed={() => setCanSave(false)}
          onHome={goHome}
          onSettings={openSettings}
        />
      )}
      {screen === 'duel' && (
        <Suspense>
          <DuelApp
            api={backend}
            isReopened={isReopened}
            settings={settings}
            onSettingsChange={changeSettings}
            onHome={goHome}
          />
        </Suspense>
      )}
      {isSettingsOpen && (
        <SettingsDialog
          settings={settings}
          onChange={changeSettings}
          onClose={() => setIsSettingsOpen(false)}
        />
      )}
    </>
  );
}
