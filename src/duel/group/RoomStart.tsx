import { Keyboard } from '../../components/Keyboard.tsx';
import { WordRow } from '../../components/WordRow.tsx';
import type { TileState } from '../../game/tiles.ts';
import type { GroupPlayer } from '../types.ts';
import { useReadyWord } from '../useReadyWord.ts';
import type { Group } from './useGroup.ts';

interface RoomStartProps {
  group: Group;
  vibration: boolean;
  /** Why the last request was turned down. */
  problem: string;
  /** While a question is open. */
  isPaused: boolean;
  onStart: () => void;
}

const NO_CLUES = new Map<string, TileState>();

/** Everyone types READY here. After that, the host gets Start, and the others wait for it. */
export function RoomStart({ group, vibration, problem, isPaused, onStart }: RoomStartProps) {
  const { view, isConnected, ready } = group;
  const { players, hostSeat, mySeat } = view;
  const isReady = players.some((player) => player.seat === mySeat && player.isReady);
  const { word, states, hint, isLocked, keys } = useReadyWord({
    isReady,
    isPaused,
    onReady: ready,
  });

  const others = players.filter(({ seat }) => seat !== mySeat);
  const canStart =
    isReady && hostSeat === mySeat && others.some((other) => other.isReady && !other.isAway);
  let status = hint;
  if (!isConnected) status = 'Reconnecting';
  else if (isReady && hostSeat !== mySeat) status = 'Waiting for the host to start';
  else if (canStart) status = whoIsLate(others);
  else if (isReady)
    status = whoIsLate(others.filter(({ isAway }) => !isAway)) || 'Waiting for players';

  return (
    <div className="room-start">
      <p role="status" className="empty:hidden">
        {problem}
      </p>
      <p role="status" className="text-xl empty:hidden">
        {status}
      </p>
      {!isReady && (
        <>
          <WordRow label="Ready check" word={word} states={states} className="ready-word" />
          {/* Keeps its space, so nothing jumps if READY has to be sent again. */}
          <div className={`w-full max-w-lg ${isLocked ? 'invisible' : ''}`}>
            <Keyboard {...keys} states={NO_CLUES} vibration={vibration} />
          </div>
        </>
      )}
      {canStart && isConnected && (
        <button type="button" className="action action-main w-full" onClick={onStart}>
          Start
        </button>
      )}
    </div>
  );
}

/** Tells the host who would be caught out by a start now. Empty if nobody would. */
function whoIsLate(players: GroupPlayer[]): string {
  const names = players.filter(({ isReady }) => !isReady).map(({ name }) => name);
  if (names.length === 0) return '';
  if (names.length === 1) return `${names[0]} isn't ready yet`;
  if (names.length === 2) return `${names[0]} and ${names[1]} aren't ready yet`;
  return `${names.length} players aren't ready yet`;
}
