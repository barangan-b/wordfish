import { problemText } from './problems.ts';

/** The server has the same rule in `duel.entry_problem`. */
const NAME = /^[A-Za-z0-9]{2,12}$/;
export const CODE_LENGTH = 5;

/** What is wrong with a name, or empty. Checked here first, so the answer is there at once. */
export function nameProblem(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return 'Type your name first';
  return NAME.test(trimmed) ? '' : problemText('bad-name');
}

/** What is wrong with a room code, or empty. Only the server knows which rooms there are. */
export function codeProblem(code: string): string {
  if (!code) return 'Type the room code first';
  return code.length < CODE_LENGTH ? `Type all ${CODE_LENGTH} characters` : '';
}
