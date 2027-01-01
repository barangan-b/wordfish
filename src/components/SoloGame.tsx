import { type Dispatch, useMemo, useState } from 'react';
import { createGame, type GameAction, type GameState, gameReducer } from '../game/gameReducer.ts';
import { newId } from '../game/newId.ts';
import { refusalFor } from '../game/refusal.ts';
import { keyStates, type PlayedRow, playedRows } from '../game/tiles.ts';
import { useTyping } from '../game/useTyping.ts';
import { pickAnswer, pickOtherAnswer } from '../game/words.ts';
import { saveGame } from '../storage/games.ts';
import type { Settings } from '../storage/settings.ts';
import { vibrate } from '../vibration.ts';
import { useReviews } from '../worker/useReviews.ts';
import { Board } from './Board.tsx';
import { ConfirmDialog } from './ConfirmDialog.tsx';
import { HomeTitle } from './HomeTitle.tsx';
import { Keyboard } from './Keyboard.tsx';
import { ModePicker } from './ModePicker.tsx';
import { ResultPanel, resultTitle } from './ResultPanel.tsx';
import { ReviewScreen } from './ReviewScreen.tsx';
import { describeRow } from './Tile.tsx';

interface SoloGameProps {
  game: GameState;
  dispatch: Dispatch<GameAction>;
  settings: Settings;
  canSave: boolean;
  /** Something is open on top, so typing isn't meant for the board. */
  isPaused: boolean;
  onSettingsChange: (settings: Settings) => void;
  onSaveFailed: () => void;
  onHome: () => void;
  onSettings: () => void;
}

export const newGame = (isHard: boolean) => createGame(pickAnswer(), newId(), Date.now(), isHard);

export function SoloGame({
  game,
  dispatch,
  settings,
  canSave,
  isPaused,
  onSettingsChange,
  onSaveFailed,
  onHome,
  onSettings,
}: SoloGameProps) {
  const [isReviewing, setIsReviewing] = useState(false);
  const [refusal, setRefusal] = useState('');
  const [revealedRow, setRevealedRow] = useState(-1);
  /** The question that is open, if any. */
  const [asking, setAsking] = useState<'reset' | 'giveUp' | null>(null);

  const { id, answer, guesses, isHard } = game;
  const rows = useMemo(() => playedRows(guesses, answer), [guesses, answer]);
  // Typing doesn't change these, so it doesn't look for new guesses to analyze either.
  const reviewable = useMemo(
    () => [{ id, answer, guesses, isHard }],
    [id, answer, guesses, isHard],
  );
  const reviews = useReviews(reviewable).get(id) ?? [];

  const edit = (action: GameAction) => {
    setRefusal('');
    dispatch(action);
  };

  const submit = (onScreen = false) => {
    const problem = refusalFor({ rows, draft: game.draft, isHard });
    const action: GameAction = { type: 'submit', isAllowed: problem === null, now: Date.now() };
    const next = gameReducer(game, action);
    dispatch(action);
    if (next.guesses.length > game.guesses.length) {
      if (next.status === 'won') vibrate(settings.vibration, 'win');
      else if (onScreen) vibrate(settings.vibration, 'key');
      setRevealedRow(game.guesses.length);
      saveGame(next).catch(onSaveFailed);
    } else if (next !== game) {
      vibrate(settings.vibration, 'refusal');
      setRefusal(problem ?? '');
    }
  };

  /** Also remembers the pick, so the next game starts in the same mode. */
  const pickMode = (isHard: boolean) => {
    dispatch({ type: 'mode', isHard });
    onSettingsChange({ ...settings, hardMode: isHard });
  };

  const playAgain = () => {
    setRevealedRow(-1);
    setIsReviewing(false);
    dispatch({ type: 'load', game: newGame(settings.hardMode) });
  };

  const reset = () => {
    const next = createGame(pickOtherAnswer(answer), newId(), Date.now(), isHard);
    setRevealedRow(-1);
    edit({ type: 'load', game: next });
    saveGame(next).catch(onSaveFailed);
  };

  const giveUp = () => {
    const action: GameAction = { type: 'giveUp', now: Date.now() };
    edit(action);
    saveGame(gameReducer(game, action)).catch(onSaveFailed);
  };

  useTyping(!isPaused && !asking && game.status === 'playing', {
    onLetter: (letter) => edit({ type: 'letter', letter }),
    onDelete: () => edit({ type: 'delete' }),
    onEnter: submit,
  });

  const isStarted = game.guesses.length > 0;

  return (
    <div className="app mx-auto flex min-h-dvh max-w-[33rem] flex-col px-2 pb-3">
      <header className="solo-header grid items-center py-2">
        <HomeTitle onHome={onHome} />
        <div className="solo-options">
          <ModePicker isHard={game.isHard} isLocked={isStarted} onPick={pickMode} />
          {isStarted && game.status === 'playing' && (
            <>
              <button type="button" className="game-option" onClick={() => setAsking('reset')}>
                <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4">
                  <path
                    d="M4 4v6h6M4 10a8.5 8.5 0 1 1 1 7"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    fill="none"
                  />
                </svg>
                Reset
              </button>
              <button type="button" className="game-option" onClick={() => setAsking('giveUp')}>
                Give up
              </button>
            </>
          )}
        </div>
        <button
          type="button"
          className="min-h-11 justify-self-end text-xl text-muted hover:text-ink"
          onClick={onSettings}
        >
          Settings
        </button>
      </header>
      {asking === 'reset' && (
        <ConfirmDialog
          title="Reset this game?"
          note="You'll start over with a new word. This won't count as a loss."
          action="New word"
          onConfirm={reset}
          onClose={() => setAsking(null)}
        />
      )}
      {asking === 'giveUp' && (
        <ConfirmDialog
          title="Give up?"
          note="You'll see the secret word, and this game will end."
          action="Show the word"
          onConfirm={giveUp}
          onClose={() => setAsking(null)}
        />
      )}
      {!canSave && (
        <p className="bg-panel px-3 py-2 text-center">This browser can't save your game</p>
      )}
      {isReviewing ? (
        <main className="flex flex-col items-center py-3">
          <ReviewScreen game={game} reviews={reviews} onPlayAgain={playAgain} />
        </main>
      ) : (
        <main
          data-win={game.status === 'won' && revealedRow >= 0}
          className="game flex grow flex-col items-center justify-between gap-3"
        >
          <div className="flex grow flex-col items-center justify-center gap-2">
            <Board
              rows={rows}
              draft={game.draft}
              rejections={game.rejections}
              revealedRow={revealedRow}
            />
            <p aria-live="polite" className="min-h-7 text-xl">
              {refusal || (game.isHard && !isStarted && 'Reuse every letter you find')}
              <span className="sr-only">{!refusal && announcement(game, rows)}</span>
            </p>
          </div>
          {game.status === 'playing' ? (
            <Keyboard
              states={keyStates(rows)}
              onLetter={(letter) => edit({ type: 'letter', letter })}
              onDelete={() => edit({ type: 'delete' })}
              vibration={settings.vibration}
              onEnter={() => submit(true)}
            />
          ) : (
            <ResultPanel
              celebrate={game.status === 'won' && revealedRow >= 0}
              game={game}
              onReview={() => {
                setRevealedRow(-1);
                setIsReviewing(true);
              }}
              onPlayAgain={playAgain}
            />
          )}
        </main>
      )}
    </div>
  );
}

/** Reads the latest guess, and the result, to screen readers. */
function announcement(game: GameState, rows: PlayedRow[]): string {
  const row = rows.at(-1);
  if (!row) return '';
  const letters = describeRow(row);
  if (game.status === 'playing') return letters;
  return `${letters}. ${resultTitle(game)}. The word was ${game.answer.toUpperCase()}.`;
}
