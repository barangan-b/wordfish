import { useCallback, useEffect, useState } from 'react';
import { HomeTitle } from '../components/HomeTitle.tsx';
import type { Settings } from '../storage/settings.ts';
import { afterUpdate, forgetTyped, useHoldUpdates } from '../updates.ts';
import type { DuelApi } from './api.ts';
import { DuelMatch } from './DuelMatch.tsx';
import { GroupMatch } from './group/GroupMatch.tsx';
import { NO_ANSWER, problemText } from './problems.ts';
import { mayStillPlay, rememberDuel } from './resume.ts';
import { SearchScreen } from './SearchScreen.tsx';
import { StartScreen } from './StartScreen.tsx';
import { type DuelView, type GroupView, isGroup, isSearch, matchIn } from './types.ts';

/** How often to look for the open match while the server can't be reached. */
const RETRY_EVERY = 1_000;

interface DuelAppProps {
  api: DuelApi;
  inviteCode: string;
  onInviteHandled: () => void;
  /** The app opened here by itself, to return to a match. */
  isReopened: boolean;
  settings: Settings;
  onSettingsChange: (settings: Settings) => void;
  onSolo: () => void;
  onHome: () => void;
}

/** A private room from before groups, which nobody has joined yet. */
const isOldRoom = (view: DuelView | GroupView): boolean =>
  !isGroup(view) && view.status === 'waiting' && !view.isPublic && !view.them;

/** Everything behind the Duel button. */
export default function DuelApp(props: DuelAppProps) {
  const { api, isReopened, settings, onSettingsChange, onSolo, onHome, onInviteHandled } = props;
  const [invite, setInvite] = useState(props.inviteCode);
  const [match, setMatch] = useState<DuelView | GroupView | null>(null);
  /** Set while looking for a stranger. */
  const [search, setSearch] = useState<{ isHard: boolean; notice: string } | null>(null);
  /** A name that was typed, but not used yet. */
  const [typedName, setTypedName] = useState<string | null>(afterUpdate?.name || null);
  /** A code that was typed before an update. */
  const [typedCode, setTypedCode] = useState(afterUpdate?.code ?? '');
  const [isLooking, setIsLooking] = useState(true);
  /** Something to say on the start screen or in a new room. */
  const [notice, setNotice] = useState('');

  useEffect(forgetTyped, []);
  useHoldUpdates(isLooking || search !== null || match !== null);

  const open = useCallback(
    (found: DuelView | GroupView | null) => {
      let next = found;
      if (next && isOldRoom(next)) {
        // This app has no screen for it.
        api.leave(next.id).catch(() => {});
        setNotice('The room was closed');
        next = null;
      }
      if (next) {
        setInvite('');
        setTypedCode('');
        onInviteHandled();
      }
      rememberDuel(next);
      const isSearching = next !== null && !isGroup(next) && isSearch(next);
      setSearch(isSearching && next ? { isHard: next.isHard, notice: '' } : null);
      setMatch(isSearching ? null : next);
    },
    [api, onInviteHandled],
  );

  // Looks for a match that was still going when the app was closed.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only when the duel screens open
  useEffect(() => {
    let isGone = false;
    let timer: ReturnType<typeof setTimeout>;
    let isFirst = true;
    const look = async () => {
      const reply = await api.current().catch(() => null);
      if (isGone) return;
      const last = reply && matchIn(reply);
      const isWaste = last !== null && !isGroup(last) && (isSearch(last) || isOldRoom(last));
      /** The server takes the player out of it once they are in the other room. */
      const oldRoom = last && isGroup(last) && last.status === 'waiting' ? last : null;
      if (reply && invite && (!last || last.status === 'finished' || isWaste || oldRoom)) {
        // A friend goes before strangers.
        if (isWaste) await api.leave(last.id).catch(() => {});
        if (isGone) return;
        if (settings.duelName) {
          const joined = await api.joinGroup(invite, settings.duelName).catch(() => null);
          if (isGone) return;
          const room = joined && matchIn(joined);
          if (room) open(room);
          else if (oldRoom) open(oldRoom);
          else setNotice(joined?.problem ? problemText(joined.problem) : NO_ANSWER);
        }
      } else if (reply) {
        open(last);
        // There is nothing to return to.
        if (!last && isReopened) onHome();
      } else if (mayStillPlay()) {
        // The match goes on, so keep trying to get back in.
        isFirst = false;
        timer = setTimeout(look, RETRY_EVERY);
        return;
      } else if (isReopened && isFirst) {
        // Only a result was left to see, which is no reason to keep anyone from the solo game.
        onHome();
      } else {
        setNotice(NO_ANSWER);
      }
      setIsLooking(false);
    };
    look();
    return () => {
      isGone = true;
      clearTimeout(timer);
    };
  }, [api, open]);

  if (isLooking) {
    return (
      <div className="mx-auto max-w-[26rem] px-4">
        <header className="-ml-2 py-2">
          <HomeTitle
            onHome={() => {
              rememberDuel(null);
              onHome();
            }}
          />
        </header>
        <p role="status" className="text-xl text-muted">
          Connecting
        </p>
      </div>
    );
  }

  const startSearch = (isHard: boolean, reason = '') => {
    setNotice('');
    setMatch(null);
    setSearch({ isHard, notice: reason });
  };

  if (search) {
    return (
      <SearchScreen
        api={api}
        isHard={search.isHard}
        notice={search.notice}
        onMatch={open}
        onFail={(reason) => {
          setNotice(reason);
          open(null);
        }}
        onCancel={() => open(null)}
        onSolo={() => {
          open(null);
          onSolo();
        }}
        onHome={() => {
          open(null);
          onHome();
        }}
      />
    );
  }

  if (!match) {
    return (
      <StartScreen
        api={api}
        inviteCode={invite}
        name={typedName ?? settings.duelName}
        code={typedCode}
        notice={notice}
        vibration={settings.vibration}
        onMatch={(next, name) => {
          setNotice('');
          setTypedName(null);
          onSettingsChange({ ...settings, duelName: name });
          open(next);
        }}
        onSearch={(isHard, name) => {
          setTypedName(name);
          startSearch(isHard);
        }}
        onHome={onHome}
      />
    );
  }

  const exit = (reason = '') => {
    setNotice(reason);
    open(null);
  };

  if (isGroup(match)) {
    return (
      <GroupMatch
        key={match.id}
        vibration={settings.vibration}
        api={api}
        initial={match}
        notice={notice}
        onMatch={(next, reason = '') => {
          setNotice(reason);
          open(next);
        }}
        onExit={exit}
        onHome={() => {
          open(null);
          onHome();
        }}
      />
    );
  }

  return (
    <DuelMatch
      vibration={settings.vibration}
      // Each match starts with a clean slate.
      key={match.id}
      api={api}
      initial={match}
      onMatch={open}
      onExit={exit}
      onSearch={startSearch}
      onHome={() => {
        open(null);
        onHome();
      }}
    />
  );
}
