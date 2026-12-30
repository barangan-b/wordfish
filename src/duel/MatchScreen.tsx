import { useEffect, useReducer, useState } from 'react';
import { Board } from '../components/Board.tsx';
import { ColorBoard } from '../components/ColorBoard.tsx';
import { Keyboard } from '../components/Keyboard.tsx';
import { describeRow } from '../components/Tile.tsx';
import { keyStates, type PlayedRow, rowFromColors } from '../game/tiles.ts';
import { useTyping } from '../game/useTyping.ts';
import type { Phase } from './clock.ts';
import { HoldButton } from './HoldButton.tsx';
import { LeaveDialog } from './LeaveDialog.tsx';
import { NOT_PEEKING, peekReducer } from './peek.ts';
import { roundWinnerText } from './resultText.ts';
import { ScoreBar } from './ScoreBar.tsx';
import type { DuelPlayer, DuelRound } from './types.ts';
import type { Duel } from './useDuel.ts';

interface MatchScreenProps {
  duel: Duel;
  them: DuelPlayer;
  /** The round being counted down to, played or revealed. */
  round: DuelRound;
  onLeave: () => void;
}

export function MatchScreen({ duel, them, round, onLeave }: MatchScreenProps) {
  const { view, phase, draft, refusal, rejections, isConnected } = duel;
  const [peek, dispatchPeek] = useReducer(peekReducer, NOT_PEEKING);
  const [isLeaving, setIsLeaving] = useState(false);
  const rows = round.mine.map(({ word, colors }) => rowFromColors(word ?? '', colors));
  const revealedRow = useRevealedRow(round.number, rows.length);

  const isRevealing = phase.kind === 'reveal';
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the round changes or ends
  useEffect(() => dispatchPeek({ type: 'interrupt' }), [round.number, isRevealing]);

  /** Every key brings back the board it plays on. */
  const onOwnBoard =
    <T extends unknown[]>(act: (...args: T) => void) =>
    (...args: T) => {
      dispatchPeek({ type: 'type' });
      act(...args);
    };
  const keys = {
    onLetter: onOwnBoard(duel.type),
    onDelete: onOwnBoard(duel.erase),
    onEnter: onOwnBoard(duel.submit),
  };
  useTyping(phase.kind === 'playing' && !isLeaving, keys);
  /** After the last point, the result is only a moment away. */
  const isDecided = view.status === 'finished';

  const roundSeconds = Math.round((round.endsAt - round.startsAt) / 1000);
  let secondsLeft = 0;
  if (phase.kind === 'countdown') secondsLeft = roundSeconds;
  else if (phase.kind === 'playing' || phase.kind === 'spent') secondsLeft = phase.secondsLeft;
  else if (round.endedAt !== null) {
    // Stops where it was when someone got the word.
    secondsLeft = Math.max(0, Math.ceil((round.endsAt - round.endedAt) / 1000));
  }

  return (
    <div className="duel mx-auto flex min-h-dvh flex-col px-2 pb-2">
      <h1 className="sr-only">Duel with {them.name}</h1>
      <ScoreBar
        mine={{
          name: 'You',
          score: view.me.score,
          guessCount: round.mine.length,
          status: isConnected ? undefined : 'Reconnecting',
        }}
        theirs={{
          name: them.name,
          score: them.score,
          guessCount: round.theirs.length,
          status: them.isAway ? 'Lost connection' : undefined,
        }}
        secondsLeft={secondsLeft}
        round={round.number}
      >
        <button
          type="button"
          className={`min-h-7 px-3 text-muted hover:text-ink ${isDecided ? 'invisible' : ''}`}
          onClick={() => setIsLeaving(true)}
        >
          Leave
        </button>
      </ScoreBar>
      <main className="duel-main">
        <div className="duel-boards" data-peeking={peek.isShown}>
          <div className="duel-mine">
            <Board rows={rows} draft={draft} rejections={rejections} revealedRow={revealedRow} />
          </div>
          <div className="duel-theirs">
            <ColorBoard name={them.name} guesses={round.theirs} />
          </div>
          {phase.kind === 'countdown' && (
            <p
              key={phase.seconds}
              aria-hidden="true"
              data-testid="countdown"
              className="duel-countdown"
            >
              {phase.seconds}
            </p>
          )}
        </div>
        <div className="duel-controls">
          <div className="duel-slot" data-refused={refusal !== ''}>
            <HoldButton name={them.name} isShown={peek.isShown} dispatch={dispatchPeek} />
            <p role="status" className="text-xl">
              {refusal}
              <span className="sr-only">
                {!refusal && announcement(phase, rows, round.number, them.name)}
              </span>
            </p>
          </div>
          <div className="duel-keys">
            {phase.kind === 'reveal' || phase.kind === 'spent' ? (
              <RoundMessage phase={phase} name={them.name} />
            ) : (
              <Keyboard
                vibration={duel.vibration && phase.kind === 'playing'}
                states={keyStates(rows)}
                {...keys}
                onEnter={() => keys.onEnter(true)}
              />
            )}
          </div>
        </div>
      </main>
      <p role="status" className="sr-only">
        {connectionText(isConnected, them)}
      </p>
      {isLeaving && !isDecided && (
        <LeaveDialog name={them.name} onStay={() => setIsLeaving(false)} onLeave={onLeave} />
      )}
    </div>
  );
}

/** Reads a lost connection to screen readers. */
function connectionText(isConnected: boolean, them: DuelPlayer): string {
  if (!isConnected) return 'Reconnecting';
  return them.isAway ? `${them.name} lost connection` : '';
}

/** Takes the keyboard's place when there is nothing to type. */
function RoundMessage({ phase, name }: { phase: Phase; name: string }) {
  const isReveal = phase.kind === 'reveal';
  return (
    <section
      aria-label="Round"
      className="flex h-full w-full max-w-lg flex-col items-center justify-center border-2 border-line bg-panel px-4 text-center"
    >
      <h2 className="text-3xl font-semibold">
        {isReveal ? roundWinnerText(phase.round, name) : 'Out of guesses'}
      </h2>
      <p className="text-xl text-muted">
        {isReveal ? (
          <>
            The word was <span className="text-ink">{phase.round.word?.toUpperCase()}</span>
          </>
        ) : (
          `${name} is still playing`
        )}
      </p>
    </section>
  );
}

/** Reads your latest guess, and how the round went, to screen readers. */
function announcement(phase: Phase, rows: PlayedRow[], round: number, name: string): string {
  if (phase.kind === 'countdown') return `Round ${round} is about to start`;
  if (phase.kind === 'reveal') {
    return `${roundWinnerText(phase.round, name)}. The word was ${phase.round.word?.toUpperCase()}.`;
  }
  const row = rows.at(-1);
  const letters = row ? describeRow(row) : `Round ${round} has started`;
  return phase.kind === 'spent' ? `${letters}. Out of guesses. ${name} is still playing.` : letters;
}

/** The row to flip: one that was just played, and not those already there after a reload. */
function useRevealedRow(round: number, count: number): number {
  const [seen, setSeen] = useState({ round, count, revealed: -1 });
  if (seen.round === round && seen.count === count) return seen.revealed;
  const revealed = seen.round === round && count > seen.count ? count - 1 : -1;
  setSeen({ round, count, revealed });
  return revealed;
}
