import { type Phase, playPhase } from '../clock.ts';
import type { GroupRound, GroupView } from '../types.ts';

/** What a group's screen should show at a moment of the server's clock. */
export function groupPhase(view: GroupView, now: number): Phase<GroupRound> {
  if (view.status === 'waiting') {
    return { kind: 'waiting', isExpired: now >= view.expiresAt, secondsLeft: null };
  }
  return playPhase(view, now, view.result?.reason === 'rounds');
}
