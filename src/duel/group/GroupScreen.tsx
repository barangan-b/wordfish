import { useState } from 'react';
import { Board } from '../../components/Board.tsx';
import { Keyboard } from '../../components/Keyboard.tsx';
import { describeRow } from '../../components/Tile.tsx';
import { keyStates, type PlayedRow, rowFromColors } from '../../game/tiles.ts';
import { useTyping } from '../../game/useTyping.ts';
import { type Phase, roundClock } from '../clock.ts';
import { isDone } from '../duelReducer.ts';
import { QuestionDialog } from '../QuestionDialog.tsx';
import { Timer } from '../ScoreBar.tsx';
import type { GroupRound, GroupView } from '../types.ts';
import { useIsFlipping, useRevealedRow, useSettled } from '../useRevealedRow.ts';
import { PlayerList } from './PlayerList.tsx';
import { PlayerStrip } from './PlayerStrip.tsx';
import { Ranking } from './Ranking.tsx';
import {
  count,
  firstSolver,
  gainsIn,
  isFinished,
  ordinal,
  type Standing,
  standings,
} from './standing.ts';
import type { Group } from './useGroup.ts';

interface GroupScreenProps {
  group: Group;
  /** The round to show, which is the one that just ended for a while. */
  round: GroupRound;
  onLeave: () => void;
}

/**
 * A round. The player's own board never moves and is never covered, so everything around it has a
 * fixed place in `index.css`, whatever that place holds.
 */
export function GroupScreen({ group, round, onLeave }: GroupScreenProps) {
  const { view, phase, draft, refusal, rejections, isConnected } = group;
  const [isLeaving, setIsLeaving] = useState(false);
  const rows = round.mine.map(({ word, colors }) => rowFromColors(word ?? '', colors));
  const revealedRow = useRevealedRow(round.number, rows.length);
  const isFlipping = useIsFlipping(revealedRow);
  const others = standings(view, round);

  const isReveal = phase.kind === 'reveal';
  /** Finished, while others are still guessing. */
  const isWaiting = !isReveal && isDone(round);
  const keys = { onLetter: group.type, onDelete: group.erase, onEnter: group.submit };
  useTyping(phase.kind === 'playing' && !isWaiting && !isLeaving, keys);

  const gains = isReveal ? gainsIn(round, view.mySeat) : null;
  const message = isReveal || isWaiting ? messageFor(view, round, others, isReveal) : null;
  // Solving the word can shorten the round, which would show before the tiles do.
  const secondsLeft = useSettled(roundClock(phase, round), isFlipping && round.myPoints !== null);
  const solver = phase.kind === 'playing' && !isWaiting ? firstSolver(view, round) : null;
  const lateClass = isFlipping ? 'after-flip' : '';
  // New points and places would tell how the guess went before its tiles do.
  const list = useSettled({ players: view.players, others, gains }, isFlipping);
  /** After the last round, the result is only a moment away. */
  const isDecided = view.status === 'finished';

  return (
    <div className="group-match">
      <header className="group-top">
        <h1>
          Round {round.number} of {view.roundCount}
        </h1>
        <Timer secondsLeft={secondsLeft} />
        <button
          type="button"
          className={`min-h-11 justify-self-end pl-3 text-muted hover:text-ink ${isDecided ? 'invisible' : ''}`}
          onClick={() => setIsLeaving(true)}
        >
          Leave
        </button>
      </header>

      {message ? (
        <div className={`group-message ${lateClass}`}>
          <p>{message.main}</p>
          <p className="text-muted">{message.detail}</p>
        </div>
      ) : (
        <PlayerStrip others={others} />
      )}

      <main className="group-board">
        <Board rows={rows} draft={draft} rejections={rejections} revealedRow={revealedRow} />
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
      </main>

      <p role="status" className="group-slot">
        {refusal || (isConnected ? '' : 'Reconnecting')}
        {!refusal && isConnected && solver && (
          // `useFinishes` reads it aloud.
          <span aria-hidden="true">{solver.name} solved it</span>
        )}
        <span className="sr-only">
          {!refusal && isConnected && announcement(view, phase, round, rows)}
        </span>
      </p>

      <div className={`group-low ${message ? lateClass : ''}`}>
        {isWaiting && <PlayerStrip others={others} isLarge />}
        {gains && <Ranking players={view.players} mySeat={view.mySeat} gains={gains} />}
        {!message && (
          <Keyboard
            vibration={group.vibration && phase.kind === 'playing'}
            states={keyStates(rows)}
            {...keys}
            onEnter={() => keys.onEnter(true)}
          />
        )}
      </div>

      <PlayerList {...list} mySeat={view.mySeat} />

      <p role="status" className="sr-only">
        {useFinishes(round.number, others, isDone(round), secondsLeft)}
      </p>
      {isLeaving && !isDecided && (
        <QuestionDialog
          title="Leave the match?"
          stay="Keep playing"
          act="Leave"
          onStay={() => setIsLeaving(false)}
          onAct={onLeave}
        >
          The match goes on without you.
        </QuestionDialog>
      )}
    </div>
  );
}

/** What takes the place of the strip once the player is done, and between rounds. */
function messageFor(view: GroupView, round: GroupRound, others: Standing[], isReveal: boolean) {
  if (isReveal) {
    const isLast = round.number >= view.roundCount || view.status === 'finished';
    return {
      main: `The word was ${round.word?.toUpperCase()}`,
      detail: isLast ? 'That was the last round' : `Round ${round.number + 1} is next`,
    };
  }
  const guessing = others.filter(({ state }) => state === 'guessing').length;
  const { myPoints } = round;
  const before = round.boards.filter(({ points }) => (points ?? 0) > (myPoints ?? 0)).length;
  return {
    main:
      myPoints === null
        ? 'Out of guesses'
        : `Solved in ${round.mine.length}. You came ${ordinal(before + 1)}: +${count(myPoints, 'point')}`,
    detail: guessing === 0 ? 'The round is ending' : `Waiting for ${count(guessing, 'player')}`,
  };
}

/** Reads your latest guess, and how the round went, to screen readers. */
function announcement(
  { players, mySeat }: GroupView,
  phase: Phase<GroupRound>,
  round: GroupRound,
  rows: PlayedRow[],
): string {
  if (phase.kind === 'countdown') return `Round ${round.number} is about to start`;
  if (phase.kind === 'reveal') {
    const me = players.find(({ seat }) => seat === mySeat);
    const won = count(round.myPoints ?? 0, 'point');
    const place = me && `You're ${ordinal(me.place)} with ${count(me.score, 'point')}.`;
    return `The word was ${round.word?.toUpperCase()}. You won ${won}. ${place}`;
  }
  const row = rows.at(-1);
  return row ? describeRow(row) : `Round ${round.number} has started`;
}

/** Who has just finished. Every guess of nine players would drown out the player's own. */
function useFinishes(
  round: number,
  others: Standing[],
  amDone: boolean,
  secondsLeft: number,
): string {
  const finished = others.filter(isFinished);
  const key = `${round} ${finished.map(({ player }) => player.seat)}`;
  const [seen, setSeen] = useState({ key, round, finished, text: '' });
  if (seen.key === key) return seen.text;

  const before = seen.round === round ? seen.finished : [];
  const total = finished.length + (amDone ? 1 : 0);
  const news = finished
    .filter(({ player }) => !before.some((other) => other.player.seat === player.seat))
    .map(({ player: { name }, state }) =>
      state === 'solved' ? `${name} solved it.` : `${name} is out of guesses.`,
    );
  const isSolved = (some: Standing[]) => some.some(({ state }) => state === 'solved');
  const isLastCall = !amDone && !isSolved(before) && isSolved(finished);
  const hurry = isLastCall ? ` ${count(secondsLeft, 'second')} left.` : '';
  const text =
    news.length > 0
      ? `${news.join(' ')}${hurry} ${total} of ${others.length + 1} have finished.`
      : '';
  setSeen({ key, round, finished, text });
  return text;
}
