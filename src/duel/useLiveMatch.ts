import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { refusalFor } from '../game/refusal.ts';
import { rowFromColors } from '../game/tiles.ts';
import { vibrate } from '../vibration.ts';
import type { DuelApi } from './api.ts';
import { addSample, type Phase, type ServerClock, serverTime } from './clock.ts';
import { type DuelState, duelReducer, isDone, startDuel } from './duelReducer.ts';
import type { ChangeMessage, DuelReply, LiveView } from './types.ts';

/** How often to try again while the server can't be reached. */
export const RETRY_EVERY = 1_000;
/** How often to look at the clock. Only a new second or phase draws anything. */
const TICK = 100;
/** How long a refusal covers the hold button. */
const REFUSAL_TIME = 2_000;

/** What a kind of match does its own way. Must stay the same between renders. */
export interface MatchKind<V extends LiveView> {
  viewIn(reply: DuelReply): V | null | undefined;
  phaseOf(view: V, now: number): Phase<V['rounds'][number]>;
  /** Shows a live message without asking the server, or returns null if that takes a request. */
  apply?(view: V, message: ChangeMessage): V | null;
  /** The match starts by itself once every app has answered, so nobody answers unseen. */
  startsWhenSeen?: boolean;
}

export interface LiveMatch<V extends LiveView> extends DuelState<V> {
  phase: Phase<V['rounds'][number]>;
  /** The server no longer knows the match. */
  isGone: boolean;
  type(letter: string): void;
  erase(): void;
  vibration: boolean;
  submit(onScreen?: boolean): void;
  /** Sends a request, and shows the match in its reply. Null when the server didn't answer. */
  update(request: () => Promise<DuelReply>): Promise<DuelReply | null>;
  /** The time on the server. */
  serverNow(): number;
}

interface LiveMatchOptions<V extends LiveView> {
  api: DuelApi;
  initial: V;
  vibration: boolean;
  kind: MatchKind<V>;
  onReply?: (reply: DuelReply) => void;
}

/** Follows one match live, and sends the player's guesses. */
export function useLiveMatch<V extends LiveView>(options: LiveMatchOptions<V>): LiveMatch<V> {
  const { api, initial, vibration, kind } = options;
  const [state, dispatch] = useReducer(duelReducer<V>, initial, startDuel<V>);
  const { view, draft, isConnected, refusal, rejections } = state;
  const { id, status } = view;
  /** Before round 1, the match must not start while this player is in a chat app with the code. */
  const isStarting = kind.startsWhenSeen === true && status === 'waiting';
  const [now, setNow] = useState(initial.serverNow);
  const clock = useRef<ServerClock | null>(null);
  const newest = useRef(view);
  newest.current = view;
  const onReply = useRef(options.onReply);
  onReply.current = options.onReply;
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
        const seen = kind.viewIn(reply);
        if (seen) {
          clock.current = addSample(clock.current, sentAt, Date.now(), seen.serverNow);
          setNow(serverNow());
        }
        dispatch({ type: 'connection', isUp: true });
        if (reply.problem === 'no-match') setIsGone(true);
        onReply.current?.(reply);
        return reply;
      } catch {
        dispatch({ type: 'connection', isUp: false });
        return null;
      }
    },
    [kind, serverNow],
  );

  const update = useCallback(
    async (request: () => Promise<DuelReply>) => {
      const reply = await ask(request);
      const seen = reply && kind.viewIn(reply);
      if (seen) dispatch({ type: 'view', view: seen });
      return reply;
    },
    [ask, kind],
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
        change(message) {
          const seen = newest.current;
          if (message.version <= seen.version) return;
          const next = kind.apply?.(seen, message);
          if (next === seen) return;
          if (next) {
            // Another message may come before this one is drawn.
            newest.current = next;
            dispatch({ type: 'view', view: next });
            return;
          }
          // Someone joined. A heartbeat tells the server that this player is here to start.
          const isReady = isStarting && !document.hidden;
          update(() => (isReady ? api.heartbeat(id) : api.getMatch(id)));
        },
        // Back again, something may have been missed. Gone, a request tells if the server is too.
        connection: () => update(() => api.getMatch(id)),
      }),
    [api, id, isStarting, kind, update],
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
      setNow((last) => (isSame(kind.phaseOf(view, last), kind.phaseOf(view, next)) ? last : next));
    }, TICK);
    return () => clearInterval(timer);
  }, [kind, view, serverNow]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a second refusal starts the wait again
  useEffect(() => {
    if (!refusal) return;
    vibrate(vibration, 'refusal');
    const timer = setTimeout(() => dispatch({ type: 'forgive' }), REFUSAL_TIME);
    return () => clearTimeout(timer);
  }, [refusal, rejections, vibration]);

  const phase = kind.phaseOf(view, now);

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

  // In a group, the round goes on without a player who is done.
  const isTyping = phase.kind === 'playing' && !isDone(latest);
  const submit = async (onScreen = false) => {
    const round = view.rounds.at(-1);
    if (!isTyping || !round) return;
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
    if (!reply) return;
    const answer = { match: kind.viewIn(reply) ?? null, problem: reply.problem };
    dispatch({ type: 'answer', reply: answer, ...turn });
  };

  return {
    ...state,
    phase,
    isGone,
    type: (letter) => isTyping && dispatch({ type: 'letter', letter }),
    erase: () => isTyping && dispatch({ type: 'delete' }),
    vibration,
    submit,
    update,
    serverNow,
  };
}

/** Celebrates a win once, unless the app was opened after it. */
export function useWinVibration(won: boolean, initial: LiveView, vibration: boolean): void {
  const celebrated = useRef(initial.status === 'finished');
  useEffect(() => {
    if (!won || celebrated.current) return;
    celebrated.current = true;
    vibrate(vibration, 'win');
  }, [won, vibration]);
}

const isSame = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
