import { randomUUID } from 'node:crypto';
import { type Browser, expect, type Page } from '@playwright/test';
import wordListVersion from '../../src/data/version.json' with { type: 'json' };
import type { DuelReply, GroupView } from '../../src/duel/types.ts';
import { createRoom, openDuel, PHONE, typeReady } from './duels.ts';
import { button, guess, tiles } from './helpers.ts';

// Helpers for tests with a whole group. Only the players whose screen matters get a browser.

/** Half of what keeps a player from being shown as away. */
const BEAT = 700;

/** A player without a browser, who asks the server directly. */
export interface Player {
  name: string;
  /** Types READY in the room. */
  ready(): Promise<void>;
  guess(word: string): Promise<void>;
  leave(): Promise<void>;
  /** Stops answering, like an app without a connection. */
  goQuiet(): void;
}

/** Joins a room with several players, one after the other. They stay until the page closes, and are
    ready unless told otherwise. */
export async function addPlayers(
  page: Page,
  code: string,
  names: string[],
  { areReady = true } = {},
): Promise<Player[]> {
  const players: Player[] = [];
  for (const name of names) {
    const player = await addPlayer(page, code, name);
    if (areReady) await player.ready();
    players.push(player);
  }
  return players;
}

async function addPlayer(page: Page, code: string, name: string): Promise<Player> {
  const guest = randomUUID();
  const call = async (path: string, data: object): Promise<DuelReply> => {
    const response = await page.request.post(`/duel-api/call/${path}`, {
      headers: { 'x-guest': guest },
      data,
    });
    expect(response.ok(), `${name}: ${path}`).toBe(true);
    return response.json();
  };

  const joined = await call('duel_join_group', {
    room_code: code,
    player_name: name,
    list_version: wordListVersion,
  });
  expect(joined.problem, `${name} joins`).toBeUndefined();
  const id = (joined.group as GroupView).id;
  // Fails once the player was removed or the test has ended, and then has nothing left to do.
  const timer = setInterval(
    () => call('duel_heartbeat', { match_id: id }).catch(() => clearInterval(timer)),
    BEAT,
  );
  const goQuiet = () => clearInterval(timer);

  return {
    name,
    async ready() {
      await call('duel_ready', { match_id: id, word: 'ready' });
    },
    async guess(word) {
      const { group } = await call('duel_get_match', { match_id: id });
      const round = group?.rounds.at(-1);
      const reply = await call('duel_submit_guess', {
        match_id: id,
        round_number: round?.number,
        turn_number: (round?.mine.length ?? 0) + 1,
        guess: word,
      });
      expect(reply.problem, `${name} plays ${word}`).toBeUndefined();
    },
    async leave() {
      goQuiet();
      await call('duel_leave', { match_id: id });
    },
    goQuiet,
  };
}

/** The most players a room takes, with the host's name first. */
export const TEN = [
  'Alex',
  'Maya',
  'Leo',
  'Ana',
  'Jun',
  'Sam',
  'Rio',
  'BoldOrca',
  'QuickHeron',
  'CalmSealion1',
];

/** A room whose host has a browser, and whose other players don't. */
export async function openRoom(
  browser: Browser,
  names: string[],
  options?: Parameters<typeof openDuel>[1],
): Promise<{ host: Page; code: string; others: Player[] }> {
  const host = await openDuel(browser, options);
  const code = await createRoom(host, names[0]);
  const others = await addPlayers(host, code, names.slice(1));
  await expect(playerList(host).getByRole('listitem')).toHaveCount(names.length);
  return { host, code, others };
}

/** The host gets ready and starts. Someone else has to be ready by then. */
export async function startGroup(host: Page): Promise<void> {
  await typeReady(host);
  await button(host, 'Start').click();
}

export const playerList = (page: Page) => page.getByRole('list', { name: 'Players' });

/** Waits until a round takes guesses. */
export async function groupRoundIsOpen(page: Page, round: number): Promise<void> {
  await expect(page.getByText(`Round ${round} of 5`)).toBeVisible();
  // Letters typed during the countdown don't count.
  await expect(page.getByTestId('countdown')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Keyboard' })).toBeVisible();
}

/** A group in round 1, seen by its host, on a phone unless told otherwise. */
export async function startGroupMatch(
  browser: Browser,
  names: string[],
  options: Parameters<typeof openDuel>[1] = {},
) {
  const room = await openRoom(browser, names, { viewport: PHONE, ...options });
  await startGroup(room.host);
  await groupRoundIsOpen(room.host, 1);
  return room;
}

/** Plays six wrong words. */
export async function runOut(player: Player, misses: string[]): Promise<void> {
  for (const word of misses.slice(0, 6)) await player.guess(word);
}

/** Plays words in a browser, each once the one before has its colors. */
export async function play(page: Page, ...words: string[]): Promise<void> {
  const played = (turn: number) =>
    tiles(page, turn).then(([label]) => /^[A-Z], (right|wrong|not)/.test(label ?? ''));
  let turn = 1;
  while (turn <= 6 && (await played(turn))) turn++;
  for (const word of words) {
    await guess(page, word);
    await expect.poll(() => played(turn), `${word} is played`).toBe(true);
    turn++;
  }
}
