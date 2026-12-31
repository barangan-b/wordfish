import { useEffect, useRef, useState } from 'react';
import { Water } from '../../components/Water.tsx';
import { NO_ANSWER, problemText } from '../problems.ts';
import { QuestionDialog } from '../QuestionDialog.tsx';
import type { DuelReply, GroupPlayer, GroupView } from '../types.ts';
import { RoomCode } from './RoomCode.tsx';
import { RoomStart } from './RoomStart.tsx';
import type { Group } from './useGroup.ts';

interface GroupRoomProps {
  vibration: boolean;
  group: Group;
  isExpired: boolean;
  onLeave: () => void;
}

/** Before round 1: who is here and ready, and the code that lets in more. */
export function GroupRoom({ vibration, group, isExpired, onLeave }: GroupRoomProps) {
  const { view } = group;
  const { code, players, hostSeat, mySeat, maxPlayers, isHard } = view;
  const isHost = hostSeat === mySeat;
  const [problem, setProblem] = useState('');
  const [asked, setAsked] = useState<GroupPlayer | null>(null);
  const news = useNews(view);

  // Starts keyboard and screen reader users at the top of the new screen.
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);

  // Reaches a host who is in another tab or app.
  const { arrived } = news;
  useEffect(() => {
    if (!arrived) return;
    const title = document.title;
    document.title = `${arrived} is here`;
    return () => {
      document.title = title;
    };
  }, [arrived]);

  const run = async (request: Promise<DuelReply | null>) => {
    setProblem('');
    const reply = await request;
    if (!reply) setProblem(NO_ANSWER);
    else if (reply.problem) setProblem(problemText(reply.problem));
  };
  /** Someone who left meanwhile can't be removed any more. */
  const isAskedHere = players.some((each) => isSamePlayer(each, asked));

  return (
    <div className="room mx-auto px-4 pb-4">
      <Water scene="quiet" />
      <header className="flex items-center justify-between">
        <h1 ref={heading} tabIndex={-1} className="text-xl text-muted outline-none">
          <span className="sr-only">Room, </span>
          {isHard ? 'Hard' : 'Normal'} mode
        </h1>
        <button type="button" className="-mr-3 min-h-11 px-3 text-xl text-muted" onClick={onLeave}>
          Leave
        </button>
      </header>
      <main className="room-main">
        <div className="room-who">
          {code && <RoomCode code={code} isExpired={isExpired} />}
          <div className="flex min-h-11 shrink-0 items-center justify-between gap-3">
            <p className="text-muted">
              {players.length} of {maxPlayers} players
            </p>
            {isHost && (
              <button
                type="button"
                className={isExpired ? 'action action-main' : '-mr-3 min-h-11 px-3 text-muted'}
                onClick={() => run(group.newCode())}
              >
                New code
              </button>
            )}
          </div>
          <ul aria-label="Players" className="room-players">
            {players.map((player) => (
              <li
                key={`${player.seat} ${player.name}`}
                className="flex min-h-11 min-w-0 items-center justify-between gap-1 border-b border-line"
              >
                <span className="min-w-0 leading-tight [overflow-wrap:anywhere]">
                  <span className={player.isAway ? 'text-muted' : ''}>
                    {player.name}
                    {player.seat === mySeat && ' (you)'}
                  </span>
                  <Presence player={player} />
                </span>
                {player.seat === hostSeat && <span className="text-muted">Host</span>}
                {isHost && player.seat !== mySeat && (
                  <button
                    type="button"
                    aria-label={`Remove ${player.name}`}
                    className="room-remove"
                    onClick={() => setAsked(player)}
                  >
                    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5">
                      <path
                        d="M5 5l14 14M19 5L5 19"
                        strokeLinecap="round"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.5"
                      />
                    </svg>
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
        <RoomStart
          group={group}
          vibration={vibration}
          problem={problem}
          isPaused={asked !== null && isAskedHere}
          onStart={() => run(group.start())}
        />
      </main>
      <p role="status" className="sr-only">
        {news.text}
      </p>
      {asked && isAskedHere && (
        <QuestionDialog
          title={`Remove ${asked.name}?`}
          stay="Stay"
          act="Remove"
          onStay={() => setAsked(null)}
          onAct={() => run(group.remove(asked))}
        />
      )}
    </div>
  );
}

/** Below a player's name. Someone who isn't there can't be counted on, ready or not. */
function Presence({ player: { isAway, isReady } }: { player: GroupPlayer }) {
  if (isAway) return <span className="block text-base text-muted">Away</span>;
  if (!isReady) return null;
  return (
    <span className="flex items-center gap-1 text-base text-(--correct) [overflow-wrap:normal]">
      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4 shrink-0">
        <path d="M4 13l5 5L20 6" fill="none" stroke="currentColor" strokeWidth="4" />
      </svg>
      Ready
    </span>
  );
}

/** A seat can be taken again, and a name isn't enough either once two players have the same. */
const isSamePlayer = (a: GroupPlayer, b: GroupPlayer | null) =>
  a.seat === b?.seat && a.name === b.name;

interface News {
  /** The last player who came in and is still here. */
  arrived: string;
  /** For screen readers. */
  text: string;
}

/** Who came, went and got ready since this screen opened. */
function useNews({ players, hostSeat, mySeat }: GroupView): News {
  const [seen, setSeen] = useState({ players, hostSeat, arrived: '', text: '' });
  if (seen.players === players && seen.hostSeat === hostSeat) return seen;

  const without = (some: GroupPlayer[], others: GroupPlayer[]) =>
    some.filter((one) => !others.some((other) => isSamePlayer(one, other))).map(({ name }) => name);
  const joined = without(players, seen.players);
  const left = without(seen.players, players);
  const isNew = ({ seat, name, isReady }: GroupPlayer) =>
    isReady &&
    seat !== mySeat &&
    seen.players.some((other) => other.seat === seat && other.name === name && !other.isReady);
  const parts = [
    ...joined.map((name) => `${name} joined.`),
    ...left.map((name) => `${name} left.`),
    ...players.filter(isNew).map(({ name }) => `${name} is ready.`),
  ];
  if (hostSeat === mySeat && seen.hostSeat !== mySeat) parts.push("You're the host now.");
  const next = {
    players,
    hostSeat,
    arrived: joined.at(-1) ?? (left.includes(seen.arrived) ? '' : seen.arrived),
    // A heartbeat without news must not have the last ones read again.
    text: parts.join(' ') || seen.text,
  };
  setSeen(next);
  return next;
}
