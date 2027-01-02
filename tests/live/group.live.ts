import { afterEach, beforeAll, expect, inject, test } from 'vitest';
import { gainsIn } from '../../src/duel/group/standing.ts';
import type { ChangeMessage, DuelReply, GroupView } from '../../src/duel/types.ts';
import type { Clue } from '../../src/engine/clues.ts';
import { groupOf, type LiveGuest, leaveOpen, liveGuest, wait } from './guests.ts';
import { clueFrom, nextGuess } from './solver.ts';

// Groups on the real server, which handles several requests at once. The local one can't, so only
// this shows what happens when players act at the same moment.

let alex: LiveGuest;
let maya: LiveGuest;
let noah: LiveGuest;
let leo: LiveGuest;
beforeAll(() => {
  [alex, maya, noah, leo] = inject('sessions').map(liveGuest);
});

/** Ends what the players are in, so the next test starts from nothing. */
afterEach(async () => {
  await Promise.all([alex, maya, noah, leo].map(leaveOpen));
});

/** A room of Alex, Maya and Leo, in that order. All are ready. */
async function openRoom(): Promise<GroupView> {
  const { code } = groupOf(await alex.api.createGroup('Alex', false));
  await maya.api.joinGroup(code ?? '', 'Maya');
  const { id } = groupOf(await leo.api.joinGroup(code ?? '', 'Leo'));
  const replies = await Promise.all([alex, maya, leo].map(({ api }) => api.ready(id, 'ready')));
  // The last one to be handled knows of all three.
  const views = replies.map(groupOf).sort((a, b) => a.version - b.version);
  expect(views.at(-1)?.players.map(({ isReady }) => isReady)).toEqual([true, true, true]);
  return groupOf(await alex.api.getMatch(id));
}

const look = async (guest: LiveGuest, id: string) => groupOf(await guest.api.heartbeat(id));
const names = ({ players }: GroupView) => players.map(({ name }) => name);

/** Waits for the newest round to open, and returns its number. */
async function opens(id: string): Promise<number> {
  const { rounds, serverNow } = await look(alex, id);
  const round = rounds.at(-1);
  if (!round) throw new Error('A match that is being played has a round');
  await wait(round.startsAt - serverNow + 50);
  return round.number;
}

/** Finds the word by Alex's guesses, without playing it. Null if that takes too many. */
async function findWord(id: string, round: number): Promise<{ word: string; turn: number } | null> {
  const clues: Clue[] = [];
  while (clues.length < 5) {
    const next = nextGuess(clues);
    if (next.isCertain) return { word: next.word, turn: clues.length + 1 };
    const reply = await alex.api.submitGuess(id, round, clues.length + 1, next.word);
    const colors = groupOf(reply).rounds.at(-1)?.mine.at(-1)?.colors ?? '';
    clues.push(clueFrom(next.word, colors));
  }
  const last = nextGuess(clues);
  return last.isCertain ? { word: last.word, turn: 6 } : null;
}

/** What solving the word gives, by the number of guesses. The first to solve it gets 10 more. */
const POINTS = [0, 120, 100, 80, 65, 50, 35];

/** An allowed word that is never the answer. */
const MISS = 'aahed';

async function runOut(guest: LiveGuest, id: string, round: number): Promise<void> {
  for (let turn = 1; turn <= 6; turn++) await guest.api.submitGuess(id, round, turn, MISS);
}

test('joining at the moment of Start is in or refused, never half', async () => {
  for (let i = 0; i < 10; i++) {
    const { id, code } = await openRoom();
    const [started, joined] = await Promise.all([
      alex.api.start(id),
      noah.api.joinGroup(code ?? '', 'Noah'),
    ]);
    expect(groupOf(started).status).toBe('playing');
    const isIn = joined.problem === undefined;
    if (!isIn) expect(joined.problem, `Time ${i + 1}`).toBe('started');

    const everyone = isIn ? [alex, maya, leo, noah] : [alex, maya, leo];
    const expected = isIn ? ['Alex', 'Maya', 'Leo', 'Noah'] : ['Alex', 'Maya', 'Leo'];
    for (const guest of everyone) expect(names(await look(guest, id))).toEqual(expected);
    if (!isIn) expect(await noah.api.getMatch(id)).toMatchObject({ problem: 'no-match' });

    const round = await opens(id);
    const found = await findWord(id, round);
    if (found) {
      const reply = groupOf(await alex.api.submitGuess(id, round, found.turn, found.word));
      expect(reply.rounds[0].myPoints).toBe(POINTS[found.turn] + 10);
    }
    await Promise.all(everyone.map(leaveOpen));
  }
});

test('of two who solve at the same moment, only one was first', async () => {
  const { id } = await openRoom();
  groupOf(await alex.api.start(id));
  let races = 0;
  for (let i = 1; i <= 5; i++) {
    const round = await opens(id);
    expect(round).toBe(i);
    const found = await findWord(id, round);
    if (found) {
      races++;
      const { word, turn } = found;
      const replies = await Promise.all([
        alex.api.submitGuess(id, round, turn, word),
        maya.api.submitGuess(id, round, 1, word),
      ]);
      const points = replies.map((reply) => groupOf(reply).rounds.find(isRound(i))?.myPoints);
      const [mine, theirs] = [POINTS[turn], POINTS[1]];
      expect(
        [
          [mine + 10, theirs],
          [mine, theirs + 10],
        ],
        `Round ${i}`,
      ).toContainEqual(points);
    } else {
      await alex.api.submitGuess(id, round, 6, MISS);
      await runOut(maya, id, round);
    }
    await runOut(leo, id, round);
  }
  const views = await Promise.all([alex, maya, leo].map((guest) => look(guest, id)));
  expect(views[0].result).toEqual({ reason: 'rounds' });
  for (const view of views) expect(view.players).toEqual(views[0].players);
  // A heartbeat's reply has only the last two rounds.
  const { players, rounds, mySeat } = groupOf(await alex.api.getMatch(id));
  expect(rounds).toHaveLength(5);
  const won = rounds.map((round) => gainsIn(round, mySeat));
  const total = (seat: number) => won.reduce((sum, gains) => sum + (gains.get(seat) ?? 0), 0);
  expect(players.map(({ score }) => score)).toEqual(players.map(({ seat }) => total(seat)));
  expect(races).toBeGreaterThanOrEqual(3);
});

const isRound = (number: number) => (round: { number: number }) => round.number === number;

test('a guess reaches the others through the live channel', async () => {
  const { id } = await openRoom();
  const heard: ChangeMessage[] = [];
  let isUp = false;
  const stop = maya.api.subscribe(id, {
    change: (message) => heard.push(message),
    connection: (up) => {
      isUp = up;
    },
  });
  try {
    await expect.poll(() => isUp, { timeout: 10_000 }).toBe(true);
    groupOf(await alex.api.start(id));
    const round = await opens(id);
    const view = groupOf(await alex.api.submitGuess(id, round, 1, MISS));
    const colors = view.rounds[0].mine[0].colors;
    await expect
      .poll(() => heard.find(({ guess }) => guess), { timeout: 5_000 })
      .toEqual({
        version: expect.any(Number),
        guess: {
          round,
          seat: view.mySeat,
          turn: 1,
          colors,
          points: null,
          place: null,
          endsAt: expect.any(Number),
        },
      });
  } finally {
    stop();
  }
});

test("a removed player's requests are refused", async () => {
  const { id, code, players } = await openRoom();
  const seat = players.find(({ name }) => name === 'Maya')?.seat ?? 0;
  expect(names(groupOf(await alex.api.removePlayer(id, seat, 'Maya')))).toEqual(['Alex', 'Leo']);
  const requests: (() => Promise<DuelReply>)[] = [
    () => maya.api.getMatch(id),
    () => maya.api.heartbeat(id),
    () => maya.api.start(id),
    () => maya.api.removePlayer(id, 1, 'Alex'),
    () => maya.api.newCode(id),
  ];
  for (const request of requests) expect((await request()).problem).toBe('no-match');
  expect((await maya.api.joinGroup(code ?? '', 'Maya')).problem).toBe('not-found');
  expect((await maya.api.current()).group ?? null).toBeNull();
});
