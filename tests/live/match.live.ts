import { beforeAll, expect, inject, test } from 'vitest';
import type { DuelReply, DuelView } from '../../src/duel/types.ts';
import type { Clue } from '../../src/engine/clues.ts';
import { type LiveGuest, liveGuest, matchOf, startMatch, wait } from './guests.ts';
import { clueFrom, nextGuess, possibleAnswers } from './solver.ts';

let alex: LiveGuest;
let maya: LiveGuest;
beforeAll(() => {
  [alex, maya] = inject('sessions').map(liveGuest);
});

/** Checks that a reply gives nothing away before its round has ended. */
function honest(reply: DuelReply): DuelReply {
  for (const { endedAt, word, theirs } of reply.match?.rounds ?? []) {
    if (endedAt !== null) continue;
    expect(word).toBeNull();
    expect(theirs.every((guess) => guess.word === null)).toBe(true);
  }
  return reply;
}

test('a whole match to 5 points, decided by who is first', async () => {
  const id = await startMatch(alex, maya);
  const look = async (guest: LiveGuest) => matchOf(honest(await guest.api.heartbeat(id)));
  const submit = async (guest: LiveGuest, round: number, turn: number, word: string) =>
    honest(await guest.api.submitGuess(id, round, turn, word));

  let races = 0;
  let views: [DuelView, DuelView] = [await look(alex), await look(maya)];
  while (views[0].status === 'playing') {
    const round = views[0].rounds.at(-1);
    if (!round) throw new Error('A match that is being played has a round');
    const total = views[0].me.score + views[1].me.score;
    await wait(round.startsAt - views[0].serverNow + 50);

    const clues: Clue[] = [];
    let next = nextGuess(clues);
    while (!next.isCertain && clues.length < 5) {
      const match = matchOf(await submit(alex, round.number, clues.length + 1, next.word));
      const mine = match.rounds.at(-1)?.mine.at(-1);
      clues.push(clueFrom(next.word, mine?.colors ?? ''));
      next = nextGuess(clues);
    }

    if (next.isCertain) {
      races++;
      const replies = await Promise.all([
        submit(alex, round.number, clues.length + 1, next.word),
        submit(maya, round.number, 1, next.word),
      ]);
      expect(replies.map(({ problem }) => problem ?? 'won').sort()).toEqual(['round-over', 'won']);
    } else {
      // Right or wrong, the sixth guess decides the round.
      await submit(alex, round.number, 6, possibleAnswers(clues)[0]);
    }

    views = [await look(alex), await look(maya)];
    const [mine, theirs] = views.map(({ rounds }) => rounds[round.number - 1]);
    expect(mine.endedAt).not.toBeNull();
    expect(mine.word).toBe(theirs.word);
    const opposite = { me: 'them', them: 'me' } as const;
    expect(theirs.winner).toBe(mine.winner && opposite[mine.winner]);
    expect(views[0].me.score + views[1].me.score).toBe(total + 1);
  }

  const [mine, theirs] = views;
  expect([mine.result?.reason, theirs.result?.reason]).toEqual(['points', 'points']);
  expect([mine.result?.winner, theirs.result?.winner].sort()).toEqual(['me', 'them']);
  expect(Math.max(mine.me.score, mine.them?.score ?? 0)).toBe(5);
  expect(races).toBeGreaterThanOrEqual(3);
});

test('running out of guesses gives the other player the round', async () => {
  const id = await startMatch(alex, maya);
  try {
    const [round] = matchOf(await alex.api.heartbeat(id)).rounds;
    await wait(round.startsAt - matchOf(await maya.api.heartbeat(id)).serverNow + 50);
    let last: DuelReply = { match: null };
    for (let turn = 1; turn <= 6; turn++) {
      if (turn > 1) expect(matchOf(last).rounds[0].endedAt).toBeNull();
      // An allowed word that is never the answer.
      last = honest(await alex.api.submitGuess(id, 1, turn, 'aahed'));
    }
    const mine = matchOf(last);
    const theirs = matchOf(await maya.api.heartbeat(id));
    expect([mine.rounds[0].winner, theirs.rounds[0].winner]).toEqual(['them', 'me']);
    expect([mine.me.score, theirs.me.score]).toEqual([0, 1]);
    expect(mine.rounds).toHaveLength(2);
  } finally {
    // Guests can only be in one match at a time.
    await alex.api.leave(id);
  }
});
