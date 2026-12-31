import type { DuelRound, DuelView, LiveRound, LiveView } from './types.ts';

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

export type Phase<R extends LiveRound = DuelRound> =
  /** Strangers have only so long to get ready. */
  | { kind: 'waiting'; isExpired: boolean; secondsLeft: number | null }
  | { kind: 'countdown'; seconds: number }
  | { kind: 'playing'; secondsLeft: number }
  | { kind: 'reveal'; round: R; secondsLeft: number }
  | { kind: 'result' };

export const secondsUntil = (time: number, now: number) =>
  Math.max(0, Math.ceil((time - now) / 1000));

/** What the screen should show at a moment of the server's clock. */
export function phaseOf(view: DuelView, now: number): Phase {
  if (view.status === 'waiting') {
    return {
      kind: 'waiting',
      isExpired: !view.them && now >= view.expiresAt,
      secondsLeft: view.readyBy === null ? null : secondsUntil(view.readyBy, now),
    };
  }

  return playPhase(view, now, view.result?.reason === 'points' || view.result?.reason === 'rounds');
}

/** The phase of a match that has started. `isDecided` when its last round decided it. */
export function playPhase<R extends LiveRound>(
  { status, rounds, timing }: Omit<LiveView, 'rounds'> & { rounds: R[] },
  now: number,
  isDecided: boolean,
): Phase<R> {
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

/** The seconds to show for a round. */
export function roundClock<R extends LiveRound>(phase: Phase<R>, round: LiveRound): number {
  if (phase.kind === 'countdown') return Math.round((round.endsAt - round.startsAt) / 1000);
  if (phase.kind === 'playing') return phase.secondsLeft;
  // Stops where it was when the round ended.
  return round.endedAt === null ? 0 : secondsUntil(round.endsAt, round.endedAt);
}
