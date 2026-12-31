import { useEffect, useRef, useState } from 'react';
import { HomeTitle } from '../components/HomeTitle.tsx';
import { Water } from '../components/Water.tsx';
import type { DuelApi } from './api.ts';
import { NO_ANSWER, problemText } from './problems.ts';
import { rememberDuel } from './resume.ts';
import { type DuelView, isSearch } from './types.ts';

/** How often to try again while the server can't be reached. */
const RETRY_EVERY = 1_000;
/** After this long without anyone, there are probably few players around. */
const QUIET_AFTER = 30_000;

interface SearchScreenProps {
  api: DuelApi;
  isHard: boolean;
  /** Why the player is searching again, or empty. */
  notice: string;
  onMatch: (match: DuelView) => void;
  /** It can't search, for this reason. */
  onFail: (reason: string) => void;
  onCancel: () => void;
  onSolo: () => void;
  onHome: () => void;
}

/** Looks for a stranger to play against until there is one, or the player stops. */
export function SearchScreen(props: SearchScreenProps) {
  const { api, isHard, notice, onMatch, onFail, onCancel, onSolo, onHome } = props;
  const [isConnected, setIsConnected] = useState(true);
  const [isQuiet, setIsQuiet] = useState(false);
  /** The search on the server, once it has answered. */
  const searchId = useRef('');
  const isStopped = useRef(false);

  useEffect(() => {
    const timer = setTimeout(() => setIsQuiet(true), QUIET_AFTER);
    return () => clearTimeout(timer);
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: one search from start to end
  useEffect(() => {
    let isGone = false;
    let isAsking = false;
    let hasAnswered = false;
    const giveUp = new AbortController();
    /** Something changed while the last request was on its way. */
    let isStale = false;
    let timer: ReturnType<typeof setTimeout>;
    let stopListening = () => {};

    const follow = (id: string) => {
      if (id === searchId.current) return;
      searchId.current = id;
      stopListening();
      stopListening = api.subscribe(id, { change: ask, connection: ask });
    };

    /** Asking again keeps the place in line. A player who is in another app loses it, because they
        would miss the start. */
    async function ask() {
      if (document.hidden || isGone) return;
      if (isAsking) {
        isStale = true;
        return;
      }
      clearTimeout(timer);
      isAsking = true;
      isStale = false;
      const reply = await api.findMatch(isHard, giveUp.signal).catch(() => null);
      isAsking = false;
      if (isStopped.current) {
        // The player stopped before the answer came, and nobody should wait for them.
        const { match } = reply ?? (await api.current().catch(() => null)) ?? {};
        if (match && (reply || isSearch(match))) api.leave(match.id).catch(() => {});
        return;
      }
      if (isGone) return;
      if (!reply && !hasAnswered && navigator.onLine !== false) {
        // It never worked, so trying on would look like waiting for a player.
        onFail(NO_ANSWER);
        return;
      }
      hasAnswered ||= reply !== null;
      setIsConnected(reply !== null);
      if (reply && !reply.match) {
        onFail(reply.problem ? problemText(reply.problem) : NO_ANSWER);
        return;
      }
      if (reply?.match?.them) {
        onMatch(reply.match);
        return;
      }
      if (reply?.match) {
        rememberDuel(reply.match);
        follow(reply.match.id);
      }
      timer = setTimeout(ask, isStale ? 0 : (reply?.match?.timing.heartbeat ?? RETRY_EVERY));
    }

    ask();
    document.addEventListener('visibilitychange', ask);
    window.addEventListener('online', ask);
    return () => {
      isGone = true;
      giveUp.abort();
      searchId.current = '';
      clearTimeout(timer);
      stopListening();
      document.removeEventListener('visibilitychange', ask);
      window.removeEventListener('online', ask);
    };
  }, []);

  /** Doesn't wait for the server, which forgets a quiet search by itself. */
  const stop = (then: () => void) => () => {
    isStopped.current = true;
    if (searchId.current) api.leave(searchId.current).catch(() => {});
    then();
  };

  let status = 'Looking for another player';
  if (!isConnected) status = 'Reconnecting';
  else if (isQuiet) status = "It's quiet right now. A private room with a friend may be faster.";

  return (
    <div className="mx-auto min-h-dvh max-w-[26rem] px-4 pb-4">
      <Water scene="quiet" />
      <header className="-ml-2 py-2">
        <HomeTitle onHome={stop(onHome)} />
      </header>
      <main className="flex flex-col items-center gap-3 text-center">
        <h2 className="text-3xl font-semibold">Finding a match</h2>
        <p className="text-muted">{isHard ? 'Hard' : 'Normal'} mode</p>
        <div role="status" className="flex flex-col gap-3 text-xl">
          {notice && <p>{notice}</p>}
          <p>{status}</p>
        </div>
        <div className="flex gap-3">
          <button type="button" className="action" onClick={stop(onCancel)}>
            Cancel
          </button>
          <button type="button" className="action" onClick={stop(onSolo)}>
            Play solo
          </button>
        </div>
      </main>
    </div>
  );
}
