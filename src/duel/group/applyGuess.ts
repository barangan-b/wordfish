import type { ChangeMessage, GroupView } from '../types.ts';

/**
 * Shows a live message without asking the server. Returns the same view when there is nothing to
 * show, and null when only the server can tell what changed.
 */
export function applyGuess(view: GroupView, { version, guess }: ChangeMessage): GroupView | null {
  if (version <= view.version) return view;
  const round = view.rounds.at(-1);
  if (version > view.version + 1 || !guess || guess.round !== round?.number) return null;
  // The reply to this player's own guess has its word, which a message never has.
  if (guess.seat === view.mySeat) return view;
  const board = round.boards.find(({ seat }) => seat === guess.seat);
  if (board?.colors.length !== guess.turn - 1) return null;

  const { colors, points, place, endsAt } = guess;
  const boards = round.boards.map((each) =>
    each === board ? { ...board, colors: [...board.colors, colors], points, place } : each,
  );
  return { ...view, version, rounds: view.rounds.with(-1, { ...round, boards, endsAt }) };
}
