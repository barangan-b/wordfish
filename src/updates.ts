import { useEffect, useSyncExternalStore } from 'react';

// Finds new versions of the app and switches to them, but never while a game is going on in any
// window: a new version replaces the files for all of them.

/** Every window holds this lock while a game is going on in it. */
const GAME_LOCK = 'wordfish-game';
/** `public/refresh-old-apps.js` knows by this name that an app updates itself. Never change it. */
const NOTE = 'wordfish-after-update';

type Screen = 'home' | 'solo' | 'duel';
/** Where to go on after the update, and what was typed there. */
interface Note {
  screen: Screen;
  name: string;
  code: string;
}

/** A new version is downloaded, or was already switched on by another window. */
let isReady = false;
let registration: ServiceWorkerRegistration | undefined;
/** The attempt to update that is under way. True means the app is about to reload. */
let attempt: Promise<boolean> | null = null;
/** The screen allows an update without asking. */
let isWelcome = false;
/** Settles once this window's last game has let go of the lock. */
let letGo: Promise<unknown> = Promise.resolve();
let next: Note = { screen: 'home', name: '', code: '' };
const listeners = new Set<() => void>();

/** Set when the app has just updated itself. */
export const afterUpdate: Note | null = takeNote();

function takeNote(): Note | null {
  try {
    const note = sessionStorage.getItem(NOTE);
    sessionStorage.removeItem(NOTE);
    return note && JSON.parse(note);
  } catch {
    return null;
  }
}

/** What was typed has been filled in again, and must not come back a second time. */
export function forgetTyped(): void {
  if (afterUpdate) Object.assign(afterUpdate, { name: '', code: '' });
}

export function startUpdates(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  // The page itself downloads first.
  window.addEventListener('load', async () => {
    try {
      registration = await navigator.serviceWorker.register('/sw.js');
    } catch {
      // Without it, the app only needs internet to open.
      return;
    }
    const found = registration;
    follow(found.waiting);
    follow(found.installing);
    found.addEventListener('updatefound', () => follow(found.installing));
    lookForUpdate();
  });
  window.addEventListener('online', lookForUpdate);
  // An installed app can stay open in the background for days.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') lookForUpdate();
  });
}

export function lookForUpdate(): void {
  registration?.update().catch(() => {});
  // A game in another window may be over now.
  updateIfWelcome();
}

function follow(worker: ServiceWorker | null): void {
  // The very first version isn't an update.
  if (!worker || !registration?.active) return;
  const look = () => {
    if (worker.state !== 'installed' && worker.state !== 'activated') return;
    isReady = true;
    for (const listener of listeners) listener();
    updateIfWelcome();
  };
  worker.addEventListener('statechange', look);
  look();
}

function updateIfWelcome(): void {
  if (isWelcome && isReady && !attempt) switchVersion(() => isWelcome);
}

/** Starts the new version. Returns false if a game is going on somewhere, or if it didn't work. */
async function switchVersion(isStillWanted = () => true): Promise<boolean> {
  // One that was under way may have been given up, unlike this one.
  if (attempt && (await attempt)) return true;
  attempt = trySwitch(isStillWanted);
  const isDone = await attempt;
  if (!isDone) attempt = null;
  return isDone;
}

async function trySwitch(isStillWanted: () => boolean): Promise<boolean> {
  await letGo;
  const waiting = registration?.waiting;
  const start = async () => {
    if (!isStillWanted()) return false;
    if (waiting) {
      waiting.postMessage({ type: 'SKIP_WAITING' });
      if (!(await reaches(waiting, 'activated'))) return false;
    }
    reload();
    return true;
  };
  // Without a waiting version, another window has switched already.
  if (!waiting || !navigator.locks) return start();
  return navigator.locks.request(GAME_LOCK, { ifAvailable: true }, (lock) =>
    lock ? start() : false,
  );
}

/** What a new version goes through, in this order. */
const STATES: ServiceWorkerState[] = [
  'parsed',
  'installing',
  'installed',
  'activating',
  'activated',
];

/** Waits until a version has got this far, or further. Resolves to false if it failed. */
export function reaches(worker: ServiceWorker, state: ServiceWorkerState): Promise<boolean> {
  return new Promise((done) => {
    const look = () => {
      if (worker.state === 'redundant') done(false);
      else if (STATES.indexOf(worker.state) >= STATES.indexOf(state)) done(true);
    };
    worker.addEventListener('statechange', look);
    look();
  });
}

function reload(): void {
  try {
    sessionStorage.setItem(NOTE, JSON.stringify(next));
  } catch {
    // The app opens on the home screen instead.
  }
  location.reload();
}

/** Updates because the player asked for it. Only returns if that didn't work. */
export async function updateNow(name: string, code: string): Promise<'busy' | 'failed'> {
  next = { ...next, name, code };
  if (!isReady && registration) {
    const found = await registration.update().then(
      () => registration,
      () => null,
    );
    if (!found) return 'failed';
    if (found.installing && !(await reaches(found.installing, 'installed'))) return 'failed';
  }
  // With nothing newer to be found, loading the app again is all that is left to try.
  return (await switchVersion()) ? new Promise(() => {}) : 'busy';
}

/** Lets the app update by itself while `isSafe`, and return to this screen after any update. */
export function useUpdates(screen: Screen, isSafe: boolean): void {
  useEffect(() => {
    next = { screen, name: '', code: '' };
  }, [screen]);
  useEffect(() => {
    isWelcome = isSafe;
    updateIfWelcome();
  }, [isSafe]);
}

/** Holds updates back in every window while a game is going on in this one. */
export function useHoldUpdates(isPlaying: boolean): void {
  useEffect(() => {
    if (!isPlaying || !navigator.locks) return;
    let end = () => {};
    const isOver = new Promise<void>((done) => {
      end = done;
    });
    letGo = navigator.locks.request(GAME_LOCK, { mode: 'shared' }, () => isOver).catch(() => {});
    return end;
  }, [isPlaying]);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const useIsUpdateReady = () => useSyncExternalStore(subscribe, () => isReady);
