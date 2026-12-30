import { useEffect, useReducer, useState } from 'react';
import { Board } from './components/Board.tsx';
import { Keyboard } from './components/Keyboard.tsx';
import { ModePicker } from './components/ModePicker.tsx';
import { ResultPanel, resultTitle } from './components/ResultPanel.tsx';
import { ReviewScreen } from './components/ReviewScreen.tsx';
import { SettingsDialog } from './components/SettingsDialog.tsx';
import { STATE_LABELS } from './components/Tile.tsx';
import { createGame, type GameAction, type GameState, gameReducer } from './game/gameReducer.ts';
import { refusalFor } from './game/refusal.ts';
import { keyStates, tileStates } from './game/tiles.ts';
import { pickAnswer } from './game/words.ts';
import { loadLatestGame, saveGame } from './storage/games.ts';
import { DEFAULT_SETTINGS, loadSettings, type Settings, saveSettings } from './storage/settings.ts';
import { useReviews } from './worker/useReviews.ts';

const newGame = (isHard: boolean) =>
  createGame(pickAnswer(), crypto.randomUUID(), Date.now(), isHard);

export function App() {
  const [game, dispatch] = useReducer(gameReducer, DEFAULT_SETTINGS.hardMode, newGame);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [isReady, setIsReady] = useState(false);
  const [canSave, setCanSave] = useState(true);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isReviewing, setIsReviewing] = useState(false);
  const [refusal, setRefusal] = useState('');
  const [revealedRow, setRevealedRow] = useState(-1);

  const reviews = useReviews(game);

  useEffect(() => {
    Promise.all([loadLatestGame(), loadSettings()])
      .then(([saved, savedSettings]) => {
        dispatch(
          saved ? { type: 'load', game: saved } : { type: 'mode', isHard: savedSettings.hardMode },
        );
        setSettings(savedSettings);
      })
      .catch(() => setCanSave(false))
      .finally(() => setIsReady(true));
  }, []);

  useEffect(() => {
    document.documentElement.dataset.contrast = settings.highContrast ? 'high' : 'normal';
  }, [settings.highContrast]);

  const edit = (action: GameAction) => {
    setRefusal('');
    dispatch(action);
  };

  const submit = () => {
    const problem = refusalFor(game);
    const action: GameAction = { type: 'submit', isAllowed: problem === null, now: Date.now() };
    const next = gameReducer(game, action);
    dispatch(action);
    if (next.guesses.length > game.guesses.length) {
      setRevealedRow(game.guesses.length);
      saveGame(next).catch(() => setCanSave(false));
    } else if (next !== game) {
      setRefusal(problem ?? '');
    }
  };

  const changeSettings = (next: Settings) => {
    setSettings(next);
    saveSettings(next).catch(() => setCanSave(false));
  };

  /** Also remembers the pick, so the next game starts in the same mode. */
  const pickMode = (isHard: boolean) => {
    dispatch({ type: 'mode', isHard });
    changeSettings({ ...settings, hardMode: isHard });
  };

  const playAgain = () => {
    setRevealedRow(-1);
    setIsReviewing(false);
    dispatch({ type: 'load', game: newGame(settings.hardMode) });
  };

  const isTyping = isReady && !isSettingsOpen && game.status === 'playing';
  useEffect(() => {
    if (!isTyping) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === 'Backspace') {
        edit({ type: 'delete' });
      } else if (/^[a-z]$/i.test(event.key)) {
        // Typing returns to the game, so Enter then submits instead of pressing a focused button.
        if (event.target instanceof HTMLButtonElement) event.target.blur();
        edit({ type: 'letter', letter: event.key.toLowerCase() });
      } else if (event.key === 'Enter' && !event.repeat) {
        // A focused button handles its own Enter.
        if (!(event.target instanceof HTMLButtonElement)) submit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  if (!isReady) return null;
  const isStarted = game.guesses.length > 0;

  return (
    <div className="app mx-auto flex min-h-dvh max-w-[33rem] flex-col px-2 pb-3">
      <header className="flex items-center justify-between py-2">
        <h1 className="text-3xl font-semibold">Wordfish</h1>
        <ModePicker isHard={game.isHard} isLocked={isStarted} onPick={pickMode} />
        <button
          type="button"
          className="min-h-11 pl-3 text-xl text-muted hover:text-ink"
          onClick={() => setIsSettingsOpen(true)}
        >
          Settings
        </button>
      </header>
      {!canSave && (
        <p className="bg-panel px-3 py-2 text-center">Progress won't be saved in this browser</p>
      )}
      {isReviewing ? (
        <main className="flex flex-col items-center py-3">
          <ReviewScreen game={game} reviews={reviews} onPlayAgain={playAgain} />
        </main>
      ) : (
        <main className="game flex grow flex-col items-center justify-between gap-3">
          <div className="flex grow flex-col items-center justify-center gap-2">
            <Board game={game} revealedRow={revealedRow} />
            <p aria-live="polite" className="min-h-7 text-xl">
              {refusal || (game.isHard && !isStarted && 'You must use every clue you find')}
              <span className="sr-only">{!refusal && announcement(game)}</span>
            </p>
          </div>
          {game.status === 'playing' ? (
            <Keyboard
              states={keyStates(game.guesses, game.answer)}
              onLetter={(letter) => edit({ type: 'letter', letter })}
              onDelete={() => edit({ type: 'delete' })}
              onEnter={submit}
            />
          ) : (
            <ResultPanel
              game={game}
              onReview={() => setIsReviewing(true)}
              onPlayAgain={playAgain}
            />
          )}
        </main>
      )}
      {isSettingsOpen && (
        <SettingsDialog
          settings={settings}
          onChange={changeSettings}
          onClose={() => setIsSettingsOpen(false)}
        />
      )}
    </div>
  );
}

/** Reads the latest guess, and the result, to screen readers. */
function announcement(game: GameState): string {
  const guess = game.guesses.at(-1);
  if (!guess) return '';
  const letters = tileStates(guess, game.answer)
    .map((state, i) => `${guess[i].toUpperCase()} ${STATE_LABELS[state]}`)
    .join(', ');
  if (game.status === 'playing') return letters;
  return `${letters}. ${resultTitle(game)}. The word was ${game.answer.toUpperCase()}.`;
}
