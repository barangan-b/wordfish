import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DuelApi } from '../../src/duel/api.ts';
import { isDone } from '../../src/duel/duelReducer.ts';
import { applyGuess } from '../../src/duel/group/applyGuess.ts';
import { DUEL_PROJECT } from '../../src/duel/project.ts';
import type { DuelReply, GroupView } from '../../src/duel/types.ts';
import { groupOf, type LiveGuest, leaveOpen, liveGuest, newSession, wait } from './guests.ts';
import { clueFrom, possibleAnswers } from './solver.ts';

// Fills rooms of ten on `wordfish-dev` and plays them all at once, as in
// `bun tests/live/load.ts 3`. Shows how many rooms the free plan can take.

const ROOM_SIZE = 10;
/** Between two guesses of one player, in milliseconds. */
const THINKING = [8_000, 15_000] as const;
/** Between two players connecting. One computer can't open the connections of 30 phones at once. */
const APART = 200;
/** For messages that are still on their way at the end. */
const LAST_MESSAGES = 3_000;
/** Outside the repo, because whoever has these can play as the guests. */
const SESSIONS = join(tmpdir(), 'wordfish-load-guests.json');

/** What happened, over all rooms. */
export interface LoadReport {
  guesses: number;
  /** Live messages that arrived, and those that should have. */
  received: number;
  expected: number;
  disconnects: number;
  /** Requests that got no answer. */
  failed: number;
  /** How long each answered request took. */
  times: number[];
  /** Players whose final ranking wasn't that of their host. */
  wrongRankings: number;
}

/** Plays rooms of ten to the end. One guest more than that races for each last seat. */
export async function playRooms(
  guests: DuelApi[],
  rooms: number,
  thinking: readonly [number, number] = THINKING,
): Promise<LoadReport> {
  const report: LoadReport = {
    guesses: 0,
    received: 0,
    expected: 0,
    disconnects: 0,
    failed: 0,
    times: [],
    wrongRankings: 0,
  };
  const waiting = guests.slice(0, rooms * ROOM_SIZE + 1);
  if (waiting.length <= rooms * ROOM_SIZE) throw new Error('Not enough guests');

  const full: { players: DuelApi[]; id: string }[] = [];
  while (full.length < rooms) {
    const players = waiting.splice(0, ROOM_SIZE - 1);
    const { id, code } = groupOf(await players[0].createGroup('Player0', false));
    for (const [i, player] of players.entries()) {
      if (i > 0) groupOf(await player.joinGroup(code ?? '', `Player${i}`));
    }
    const racers = waiting.splice(0, 2);
    const replies = await Promise.all(
      racers.map((racer, i) => racer.joinGroup(code ?? '', `Racer${i}`)),
    );
    const problems = replies.map(({ problem }) => problem ?? 'in').sort();
    if (String(problems) !== 'in,room-full') throw new Error(`The last seat: ${problems}`);
    const winner = replies[0].problem ? 1 : 0;
    players.push(racers[winner]);
    // Plays in the next room.
    waiting.unshift(racers[1 - winner]);
    full.push({ players, id });
  }

  const results = await Promise.all(
    full.map(({ players, id }, room) => {
      let missing = players.length;
      let open = () => {};
      const everyone = new Promise<void>((resolve) => {
        open = resolve;
      });
      /** Resolves once the whole room is listening. */
      const arrive = () => {
        missing--;
        if (missing === 0) open();
        return everyone;
      };
      return Promise.all(
        players.map(async (api, i) => {
          await wait((i * rooms + room) * APART);
          return playAlong(api, id, i === 0, arrive, thinking, report);
        }),
      );
    }),
  );
  for (const rankings of results) {
    report.wrongRankings += rankings.filter((ranking) => ranking !== rankings[0]).length;
  }
  return report;
}

/** One player: follows the match as the app does, and guesses like a person. */
async function playAlong(
  api: DuelApi,
  id: string,
  isHost: boolean,
  arrive: () => Promise<void>,
  [least, most]: readonly [number, number],
  report: LoadReport,
): Promise<string> {
  let view: GroupView | undefined;
  let offset = 0;
  let isUp = false;
  /** The first version that the live connection could tell about, and those it did. */
  let since: number | undefined;
  const heard = new Set<number>();

  const ask = async (request: () => Promise<DuelReply>): Promise<DuelReply | null> => {
    const start = performance.now();
    try {
      const reply = await request();
      report.times.push(performance.now() - start);
      if (reply.group && reply.group.version >= (view?.version ?? 0)) {
        view = reply.group;
        offset = view.serverNow - Date.now();
      }
      return reply;
    } catch {
      report.failed++;
      return null;
    }
  };
  /** Asks until there is an answer, as the app does. */
  const getMatch = async (): Promise<GroupView> => {
    for (let i = 0; i < 5; i++) {
      const reply = await ask(() => api.getMatch(id));
      if (reply) return groupOf(reply);
    }
    throw new Error('No answer');
  };
  const isPlaying = () => view?.status !== 'finished';

  const stop = api.subscribe(id, {
    change(message) {
      heard.add(message.version);
      if (!view || message.version <= view.version) return;
      const next = applyGuess(view, message);
      if (next) view = next;
      else ask(() => api.getMatch(id));
    },
    connection(up) {
      if (isUp && !up) report.disconnects++;
      isUp = up;
      ask(() => api.getMatch(id));
    },
  });
  for (let i = 0; !isUp && i < 100; i++) await wait(100);
  if (!isUp) throw new Error('No live connection');
  view = await getMatch();
  since = view.version;
  const timer = setInterval(() => ask(() => api.heartbeat(id)), view.timing.heartbeat);

  await ask(() => api.ready(id, 'ready'));
  await arrive();
  if (isHost) {
    const started = await ask(() => api.start(id));
    if (started?.group?.status !== 'playing') throw new Error(`Start: ${started?.problem}`);
  }

  while (isPlaying()) {
    const round = view.rounds.at(-1);
    const opensIn = round ? round.startsAt - (Date.now() + offset) : 0;
    if (!round || opensIn > 0 || round.endedAt !== null || isDone(round)) {
      await wait(200);
      continue;
    }
    await wait(least + Math.random() * (most - least));
    const now = view.rounds.at(-1);
    if (!isPlaying() || now?.number !== round.number || now.endedAt !== null) continue;
    const clues = now.mine.map(({ word, colors }) => clueFrom(word ?? '', colors));
    const words = possibleAnswers(clues);
    const word = words[Math.floor(Math.random() * words.length)];
    const reply = await ask(() => api.submitGuess(id, now.number, clues.length + 1, word));
    if (reply && !reply.problem) report.guesses++;
  }

  await wait(LAST_MESSAGES);
  clearInterval(timer);
  stop();
  const last = await getMatch();
  for (let version = since + 1; version <= last.version; version++) {
    report.expected++;
    if (heard.has(version)) report.received++;
  }
  return JSON.stringify(last.players.map(({ seat, place, score }) => [seat, place, score]));
}

/** The report in words. */
export function describe(report: LoadReport): string {
  const times = report.times.toSorted((a, b) => a - b);
  const at = (share: number) => Math.round(times[Math.floor((times.length - 1) * share)] ?? 0);
  return [
    `Guesses: ${report.guesses}`,
    `Live messages: ${report.received} of ${report.expected}`,
    `Disconnects: ${report.disconnects}`,
    `Requests without an answer: ${report.failed}`,
    `Answers: typically ${at(0.5)} ms, 95% within ${at(0.95)} ms, slowest ${at(1)} ms`,
    `Players with another final ranking: ${report.wrongRankings}`,
  ].join('\n');
}

/** Takes the guests of the last run, and makes those that are missing. */
async function readyGuests(amount: number): Promise<LiveGuest[]> {
  let sessions: string[] = [];
  try {
    sessions = JSON.parse(readFileSync(SESSIONS, 'utf8'));
  } catch {
    // The first run.
  }
  const guests: LiveGuest[] = [];
  for (let i = 0; i < amount; i++) {
    let guest = liveGuest(sessions[i]);
    const { data } = await guest.client.auth.getSession();
    if (!data.session) guest = liveGuest(await newSession());
    guests.push(guest);
    // A sign-in can be renewed only once, so the new one is kept right away.
    const { data: fresh } = await guest.client.auth.getSession();
    sessions[i] = JSON.stringify(fresh.session);
    writeFileSync(SESSIONS, JSON.stringify(sessions));
  }
  return guests;
}

async function main(rooms: number) {
  console.log(`Playing ${rooms} full rooms on ${DUEL_PROJECT.url}`);
  const guests = await readyGuests(rooms * ROOM_SIZE + 1);
  try {
    for (const guest of guests) await leaveOpen(guest);
    console.log(
      describe(
        await playRooms(
          guests.map(({ api }) => api),
          rooms,
        ),
      ),
    );
  } finally {
    await Promise.all(guests.map(({ client }) => client.realtime.disconnect()));
  }
}

// Only when run by itself, not when imported.
if (import.meta.main) await main(Number(process.argv[2] ?? 1));
