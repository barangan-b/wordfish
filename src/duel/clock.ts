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
  /** Strangers have only so long to get ready. */
  | { kind: 'waiting'; isExpired: boolean; secondsLeft: number | null }
  | { kind: 'countdown'; seconds: number }
  | { kind: 'playing'; secondsLeft: number }
  | { kind: 'reveal'; round: DuelRound; secondsLeft: number }
  | { kind: 'result' };

const secondsUntil = (time: number, now: number) => Math.max(0, Math.ceil((time - now) / 1000));

/** What the screen should show at a moment of the server's clock. */
export function phaseOf(view: DuelView, now: number): Phase {
  const { status, rounds, result, timing } = view;
  if (status === 'waiting') {
    return {
      kind: 'waiting',
      isExpired: !view.them && now >= view.expiresAt,
      secondsLeft: view.readyBy === null ? null : secondsUntil(view.readyBy, now),
    };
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
  return { kind: 'playing', secondsLeft: secondsUntil(open.endsAt, now) };
}
