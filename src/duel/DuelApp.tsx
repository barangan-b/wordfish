import { useCallback, useEffect, useState } from 'react';
import { HomeTitle } from '../components/HomeTitle.tsx';
import type { Settings } from '../storage/settings.ts';
import type { DuelApi } from './api.ts';
import { DuelMatch } from './DuelMatch.tsx';
import { NO_ANSWER, problemText } from './problems.ts';
import { mayStillPlay, rememberDuel } from './resume.ts';
import { StartScreen } from './StartScreen.tsx';
import type { DuelView } from './types.ts';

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
  onHome: () => void;
}

/** Everything behind the Duel button. */
export default function DuelApp(props: DuelAppProps) {
  const { api, isReopened, settings, onSettingsChange, onHome, onInviteHandled } = props;
  const [invite, setInvite] = useState(props.inviteCode);
  const [match, setMatch] = useState<DuelView | null>(null);
  const [isLooking, setIsLooking] = useState(true);
  /** Something to say on the start screen. */
  const [notice, setNotice] = useState('');

  const open = useCallback(
    (next: DuelView | null) => {
      if (next) {
        setInvite('');
        onInviteHandled();
      }
      rememberDuel(next);
      setMatch(next);
    },
    [onInviteHandled],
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
      if (reply && invite && (!reply.match || reply.match.status === 'finished')) {
        if (settings.duelName) {
          const joined = await api.joinRoom(invite, settings.duelName).catch(() => null);
          if (isGone) return;
          if (joined?.match) open(joined.match);
          else setNotice(joined?.problem ? problemText(joined.problem) : NO_ANSWER);
        }
      } else if (reply) {
        open(reply.match);
        // There is nothing to return to.
        if (!reply.match && isReopened) onHome();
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

  if (!match) {
    return (
      <StartScreen
        api={api}
        inviteCode={invite}
        name={settings.duelName}
        notice={notice}
        onMatch={(next, name) => {
          setNotice('');
          onSettingsChange({ ...settings, duelName: name });
          open(next);
        }}
        onHome={onHome}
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
      onExit={(reason = '') => {
        setNotice(reason);
        open(null);
      }}
      onHome={() => {
        open(null);
        onHome();
      }}
    />
  );
}
