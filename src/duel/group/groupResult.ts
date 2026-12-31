import type { EndReason, GroupView } from '../types.ts';
import { ordinal } from './standing.ts';

/** Why a match ended before its last round. */
const DETAILS: Partial<Record<EndReason, string>> = {
  left: 'Everyone else left',
  disconnected: 'Everyone else lost connection',
  abandoned: 'Everyone lost connection',
};

/** What to call the end of a match for this player. */
export function groupResult({ players, mySeat, result }: GroupView) {
  const place = players.find(({ seat }) => seat === mySeat)?.place ?? 0;
  const isTied = players.filter((player) => player.place === place).length > 1;
  const isWin = place === 1 && !isTied && result?.reason !== 'abandoned';
  let title = `You ${isTied ? 'tied for' : 'came'} ${ordinal(place)}`;
  if (isWin) title = 'You won';
  if (result?.reason === 'abandoned') title = 'No winner';
  return { title, detail: (result && DETAILS[result.reason]) ?? '', isWin };
}
