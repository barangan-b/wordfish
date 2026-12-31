import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { refusalFor } from '../game/refusal.ts';
import { rowFromColors } from '../game/tiles.ts';
import { vibrate } from '../vibration.ts';
import type { DuelApi } from './api.ts';
import { addSample, type Phase, phaseOf, type ServerClock, serverTime } from './clock.ts';
import { type DuelState, duelReducer, startDuel } from './duelReducer.ts';
import type { DuelReply, DuelView } from './types.ts';

/** How often to try again while the server can't be reached. */
const RETRY_EVERY = 1_000;
/** How often to look at the clock. Only a new second or phase draws anything. */
const TICK = 100;
/** How long a refusal covers the hold button. */
const REFUSAL_TIME = 2_000;

export interface Duel extends DuelState {
  phase: Phase;
  /** The server no longer knows the match. */
  isGone: boolean;
  type(letter: string): void;
  erase(): void;
  vibration: boolean;
  submit(onScreen?: boolean): void;
  leave(): Promise<void>;
  ready(word: string): Promise<void>;
  rematch(): void;
}

/** Follows one match live, and sends what the player does. */
export function useDuel(api: DuelApi, initial: DuelView, vibration: boolean): Duel {
  const [state, dispatch] = useReducer(duelReducer, initial, startDuel);
  const { view, draft, isConnected, refusal, rejections } = state;
  const { id, status } = view;
  /** Before round 1, the match must not start while this player is in a chat app with the code. */
  const isStarting = status === 'waiting';
  const [now, setNow] = useState(initial.serverNow);
  const clock = useRef<ServerClock | null>(null);
  const version = useRef(view.version);
  version.current = view.version;
  /** The turn that the last guess was sent for, so pressing Enter twice sends it once. */
  const sentTurn = useRef('');
  const isOpen = useRef(true);
  const [isGone, setIsGone] = useState(false);

  /** The time on the server. The first guess is replaced by the first reply. */
  const serverNow = useCallback(() => {
    clock.current ??= { offset: initial.serverNow - Date.now(), roundTrip: Number.MAX_VALUE };
    return serverTime(clock.current, Date.now());
  }, [initial]);

  /** Sends a request. Returns null when the server didn't answer. */
  const ask = useCallback(
    async (request: () => Promise<DuelReply>): Promise<DuelReply | null> => {
      const sentAt = Date.now();
      try {
        const reply = await request();
        if (reply.match) {
          clock.current = addSample(clock.current, sentAt, Date.now(), reply.match.serverNow);
          setNow(serverNow());
        }
        dispatch({ type: 'connection', isUp: true });
        if (reply.problem === 'no-match') setIsGone(true);
        return reply;
      } catch {
        dispatch({ type: 'connection', isUp: false });
        return null;
      }
    },
    [serverNow],
  );

  const update = useCallback(
    async (request: () => Promise<DuelReply>) => {
      const reply = await ask(request);
      if (reply?.match) dispatch({ type: 'view', view: reply.match });
    },
    [ask],
  );

  useEffect(() => {
    isOpen.current = true;
    return () => {
      isOpen.current = false;
    };
  }, []);

  useEffect(
    () =>
      api.subscribe(id, {
        change(newest) {
          if (newest <= version.current) return;
          // Someone joined. A heartbeat tells the server that this player is here to start.
          const isReady = isStarting && !document.hidden;
          update(() => (isReady ? api.heartbeat(id) : api.getMatch(id)));
        },
        // Back again, something may have been missed. Gone, a request tells if the server is too.
        connection: () => update(() => api.getMatch(id)),
      }),
    [api, id, isStarting, update],
  );

  const heartbeat = view.timing.heartbeat;
  useEffect(() => {
    const beat = () => {
      if (isStarting && document.hidden) return;
      update(() => api.heartbeat(id));
    };
    beat();
    const timer = setInterval(beat, isConnected ? heartbeat : Math.min(RETRY_EVERY, heartbeat));
    window.addEventListener('online', beat);
    document.addEventListener('visibilitychange', beat);
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', beat);
      document.removeEventListener('visibilitychange', beat);
    };
  }, [api, id, isStarting, isConnected, heartbeat, update]);

  // Asks the server to call off the match once the time to get ready is up, until it has.
  useEffect(() => {
    if (view.readyBy === null) return;
    const timeLeft = view.readyBy - serverNow();
    const beat = () => {
      // Answering would say that this player is here to start.
      if (!document.hidden) update(() => api.heartbeat(id));
    };
    const timer = setTimeout(beat, timeLeft > 0 ? timeLeft + 100 : RETRY_EVERY);
    return () => clearTimeout(timer);
  }, [api, id, view, serverNow, update]);

  // Asks the server to end the round once its time is up, until it has.
  useEffect(() => {
    if (view.status !== 'playing') return;
    const endsAt = view.rounds.at(-1)?.endsAt ?? Number.POSITIVE_INFINITY;
    if (!Number.isFinite(endsAt)) return;
    const delay = Math.max(250, endsAt - serverNow() + 100);
    const timer = setTimeout(() => update(() => api.heartbeat(id)), delay);
    return () => clearTimeout(timer);
  }, [api, id, view, serverNow, update]);

  useEffect(() => {
    const timer = setInterval(() => {
      const next = serverNow();
      setNow((last) => (isSamePhase(phaseOf(view, last), phaseOf(view, next)) ? last : next));
    }, TICK);
    return () => clearInterval(timer);
  }, [view, serverNow]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a second refusal starts the wait again
  useEffect(() => {
    if (!refusal) return;
    vibrate(vibration, 'refusal');
    const timer = setTimeout(() => dispatch({ type: 'forgive' }), REFUSAL_TIME);
    return () => clearTimeout(timer);
  }, [refusal, rejections, vibration]);

  const phase = phaseOf(view, now);

  // A live update can settle the turn before its request returns.
  const pendingKey = useRef<{ round: number; turn: number } | null>(null);
  const latest = view.rounds.at(-1);
  useEffect(() => {
    const key = pendingKey.current;
    if (!key || state.sent) return;
    pendingKey.current = null;
    if (latest?.number === key.round && latest.mine.length >= key.turn && status !== 'finished') {
      vibrate(vibration, 'key');
    }
  }, [state.sent, latest, status, vibration]);

  const won = phase.kind === 'result' && view.result?.winner === 'me';
  const celebrated = useRef(initial.status === 'finished');
  useEffect(() => {
    if (!won || celebrated.current) return;
    celebrated.current = true;
    vibrate(vibration, 'win');
  }, [won, vibration]);

  const submit = async (onScreen = false) => {
    const round = view.rounds.at(-1);
    if (phase.kind !== 'playing' || !round) return;
    const turn = { round: round.number, turn: round.mine.length + 1 };
    const key = `${turn.round}/${turn.turn}`;
    if (sentTurn.current === key) return;
    const rows = round.mine.map(({ word, colors }) => rowFromColors(word ?? '', colors));
    const reason = refusalFor({ rows, draft, isHard: view.isHard });
    if (reason) {
      dispatch({ type: 'refuse', reason });
      return;
    }

    pendingKey.current = onScreen ? turn : null;
    sentTurn.current = key;
    dispatch({ type: 'send', ...turn });
    // Sent again with the same turn number until it gets through, so it can only count once.
    const send = () => api.submitGuess(id, turn.round, turn.turn, draft);
    let reply = await ask(send);
    while (!reply && isOpen.current) {
      await new Promise((done) => setTimeout(done, RETRY_EVERY));
      reply = await ask(send);
    }
    // A refused word can be corrected and sent for the same turn.
    if (sentTurn.current === key) sentTurn.current = '';
    if (reply) dispatch({ type: 'answer', reply, ...turn });
  };

  const isTyping = phase.kind === 'playing';
  return {
    ...state,
    phase,
    isGone,
    type: (letter) => isTyping && dispatch({ type: 'letter', letter }),
    erase: () => isTyping && dispatch({ type: 'delete' }),
    vibration,
    submit,
    leave: () => update(() => api.leave(id)),
    ready: (word) => update(() => api.ready(id, word)),
    rematch: () => update(() => api.rematch(id)),
  };
}

const isSamePhase = (a: Phase, b: Phase) => JSON.stringify(a) === JSON.stringify(b);
