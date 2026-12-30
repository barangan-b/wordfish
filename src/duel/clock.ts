import { MAX_GUESSES } from '../game/gameReducer.ts';
import type { DuelRound, DuelView } from './types.ts';

/** How far the server's clock is from this device's, which may be minutes off. */
export interface ServerClock {
  offset: number;
  /** How long the reply took that this is based on. A quicker one says more. */
  roundTrip: number;
}

/** Learns from one reply. Times are by the device's clock, except `serverNow`. */
export function addSample(
  clock: ServerClock | null,
  sentAt: number,
  receivedAt: number,
  serverNow: number,
): ServerClock {
  const roundTrip = receivedAt - sentAt;
  // The server read its clock somewhere in between, so assume halfway.
  const sample = { offset: serverNow - (sentAt + roundTrip / 2), roundTrip };
  if (!clock || roundTrip <= clock.roundTrip) return sample;
  // Two replies can only disagree by more than this if the device's clock was changed.
  const isChanged = Math.abs(sample.offset - clock.offset) > (roundTrip + clock.roundTrip) / 2;
  return isChanged ? sample : clock;
}

export const serverTime = (clock: ServerClock, now: number): number => now + clock.offset;

export type Phase =
  | { kind: 'waiting'; isExpired: boolean }
  | { kind: 'countdown'; seconds: number }
  | { kind: 'playing'; secondsLeft: number }
  /** Your six guesses are used, and the other player is still going. */
  | { kind: 'spent'; secondsLeft: number }
  | { kind: 'reveal'; round: DuelRound; secondsLeft: number }
  | { kind: 'result' };

const secondsUntil = (time: number, now: number) => Math.max(0, Math.ceil((time - now) / 1000));

/** What the screen should show at a moment of the server's clock. */
export function phaseOf(view: DuelView, now: number): Phase {
  const { status, rounds, result, timing } = view;
  if (status === 'waiting') {
    return { kind: 'waiting', isExpired: !view.them && now >= view.expiresAt };
  }

  const isDecided = result?.reason === 'points' || result?.reason === 'rounds';
  if (status === 'playing' || isDecided) {
    const ended = rounds.findLast(({ endedAt }) => endedAt !== null);
    const revealEnd = (ended?.endedAt ?? 0) + timing.reveal;
    if (ended && now < revealEnd) {
      return { kind: 'reveal', round: ended, secondsLeft: secondsUntil(revealEnd, now) };
    }
  }

  const open = rounds.at(-1);
  if (status === 'finished' || !open) return { kind: 'result' };
  if (now < open.startsAt) return { kind: 'countdown', seconds: secondsUntil(open.startsAt, now) };
  const secondsLeft = secondsUntil(open.endsAt, now);
  return { kind: open.mine.length < MAX_GUESSES ? 'playing' : 'spent', secondsLeft };
}
