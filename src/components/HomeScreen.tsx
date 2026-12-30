import { Swordfish } from './Swordfish.tsx';
import { Water } from './Water.tsx';
export type DuelStatus = 'ready' | 'offline';

interface HomeScreenProps {
  /** A solo game has been started and isn't over. */
  canContinue: boolean;
  duel: DuelStatus;
  onSolo: () => void;
  onDuel: () => void;
  onSettings: () => void;
}

const DUEL_NOTES: Record<DuelStatus, string> = {
  ready: '',
  offline: 'Duels need internet',
};

export function HomeScreen({ canContinue, duel, onSolo, onDuel, onSettings }: HomeScreenProps) {
  return (
    <main className="home mx-auto flex min-h-dvh max-w-xs flex-col items-stretch justify-center gap-4 p-4 text-center">
      <Water scene="home" />
      <h1 className="font-semibold">Wordfish</h1>
      <button type="button" className="action action-main action-big" onClick={onSolo}>
        {canContinue ? 'Continue solo' : 'Play solo'}
      </button>
      <button
        type="button"
        className="action action-big"
        disabled={duel !== 'ready'}
        aria-describedby="duel-note"
        onClick={onDuel}
      >
        Duel
      </button>
      {/* Keeps its height when empty, so nothing moves when the connection drops. */}
      <p id="duel-note" className="min-h-7 text-muted">
        {DUEL_NOTES[duel]}
      </p>
      <button
        type="button"
        className="min-h-11 self-center px-3 text-xl text-muted hover:text-ink"
        onClick={onSettings}
      >
        Settings
      </button>
      <Swordfish pose="home" />
    </main>
  );
}
