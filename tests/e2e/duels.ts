import {
  type APIRequestContext,
  type Browser,
  type BrowserContextOptions,
  test as base,
  expect,
  type Page,
} from '@playwright/test';
import wordListVersion from '../../src/data/version.json' with { type: 'json' };
import { button, guess } from './helpers.ts';

// Helpers for tests with two players, each in their own browser.

/** Closes the players' browsers after each test. Open matches would keep the server busy. */
export const test = base.extend<{ closePlayers: undefined }>({
  closePlayers: [
    async ({ browser }, use) => {
      await use(undefined);
      await Promise.all(browser.contexts().map((context) => context.close()));
    },
    { auto: true },
  ],
});

export async function openDuel(browser: Browser, options?: BrowserContextOptions): Promise<Page> {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  await page.goto('/');
  await button(page, 'Duel').click();
  await expect(page.getByRole('heading', { name: 'Duel' })).toBeVisible();
  return page;
}

export const nameField = (page: Page) => page.getByRole('textbox', { name: 'Name' });
export const codeField = (page: Page) => page.getByRole('textbox', { name: 'Code' });

/** Creates a room and returns its code. */
export async function createRoom(page: Page, name = 'Alex', isHard = false): Promise<string> {
  await nameField(page).fill(name);
  if (isHard) await page.getByRole('radio', { name: 'Hard' }).check();
  await button(page, 'Create a room').click();
  const code = page.getByTestId('room-code');
  await expect(code).toHaveText(/^[2-9A-Z]{5}$/);
  return code.innerText();
}

export async function joinRoom(page: Page, code: string, name = 'Maya'): Promise<void> {
  await nameField(page).fill(name);
  await codeField(page).fill(code);
  await button(page, 'Join').click();
}

/** Two friends start a new duel from a room. */
export async function startDuel(host: Page, friend: Page, isHard = false): Promise<void> {
  await joinRoom(friend, await createRoom(host, 'Alex', isHard));
  await typeReady(friend, host);
  await button(host, 'Start').click();
}

/** Makes a room the way an app from before groups does, and returns its code. */
export const createOldRoom = (page: Page): Promise<string> =>
  page.evaluate(async (version) => {
    const response = await fetch('/duel-api/call/duel_create_room', {
      method: 'POST',
      headers: { 'x-guest': sessionStorage.getItem('wordfish-duel-guest') ?? '' },
      body: JSON.stringify({ player_name: 'Alex', is_hard: false, list_version: version }),
    });
    return (await response.json()).match.code;
  }, wordListVersion);

/** Two friends at the ready check of a duel, which only rooms of older apps still have. Rematches
    and matches against strangers have it too. */
export async function meet(host: Page, friend: Page, friendName = 'Maya'): Promise<void> {
  await joinRoom(friend, await createOldRoom(host), friendName);
  await expect(friend.getByRole('heading', { name: 'Get ready' })).toBeVisible();
  await host.reload();
  await button(host, 'Duel').click();
  await expect(host.getByRole('heading', { name: 'Get ready' })).toBeVisible();
}

/** Looks for a match against a stranger. */
export async function findMatch(page: Page, isHard = false): Promise<void> {
  if (isHard) await page.getByRole('radio', { name: 'Hard' }).check();
  await button(page, 'Find a match, 1 against 1').click();
}

/** Ends every search on the server, so no test meets a player of the one before. */
export const clearSearches = (request: APIRequestContext) => request.get('/duel-api/test/clear');

/** Types READY in a room or at the ready check of a duel, one player after the other. */
export async function typeReady(...players: Page[]): Promise<void> {
  for (const page of players) {
    await expect(page.getByRole('group', { name: 'Ready check' })).toBeVisible();
    await guess(page, 'ready');
  }
}

export const PHONE = { width: 390, height: 844 };
export const WIDE = { width: 1280, height: 800 };

/** Two players in round 1 of a new match. */
export async function startMatch(
  browser: Browser,
  { alexSize = PHONE, mayaSize = PHONE, isHard = false } = {},
): Promise<{ alex: Page; maya: Page }> {
  const [alex, maya] = await Promise.all([
    openDuel(browser, { viewport: alexSize }),
    openDuel(browser, { viewport: mayaSize }),
  ]);
  await startDuel(alex, maya, isHard);
  for (const page of [alex, maya]) await roundIsOpen(page, 1);
  return { alex, maya };
}

/** Waits until a round takes guesses. */
export async function roundIsOpen(page: Page, round: number): Promise<void> {
  await expect(page.getByText(`Round ${round}`, { exact: true })).toBeVisible();
  // Letters typed during the countdown don't count.
  await expect(page.getByTestId('countdown')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Keyboard' })).toBeVisible();
}

async function askServer(page: Page, path: (matchId: string) => string): Promise<string> {
  const matchId = await page.evaluate(async () => {
    const response = await fetch('/duel-api/call/duel_current', {
      method: 'POST',
      headers: { 'x-guest': sessionStorage.getItem('wordfish-duel-guest') ?? '' },
      body: '{}',
    });
    const { match, group } = await response.json();
    return (match ?? group).id as string;
  });
  return (await page.request.get(`/duel-api/test/${path(matchId)}`)).text();
}

/** The secret word of the newest round. Only the server for these tests tells it. */
export const secretWord = (page: Page) => askServer(page, (id) => `word/${id}`);

export const setScore = (page: Page, host: number, friend: number) =>
  askServer(page, (id) => `score/${id}/${host}/${friend}`);

/** Leaves one second in the round that is being played. */
export const hurryRound = (page: Page) => askServer(page, (id) => `hurry/${id}`);

/** Ends round 1 of a group and skips to round 5, the last. */
export const skipToLastRound = (page: Page) => askServer(page, (id) => `last/${id}`);

/** Words that are never the answer, and share few letters. */
export const missesFor = (answer: string) =>
  ['fuzzy', 'crane', 'moist', 'black', 'ghost', 'pupil', 'wedge'].filter((w) => w !== answer);

export const board = (page: Page) => page.getByRole('region', { name: 'Board', exact: true });
export const theirBoard = (page: Page, name: string) =>
  page.getByRole('region', { name: `${name}'s board`, exact: true });

/** Leaves so much time between heartbeats outside a round that only a live message can start one.
    In real play they are 10 seconds apart, and the short ones of this build would hide a delay. */
export async function slowHeartbeats(page: Page): Promise<void> {
  await page.route('**/duel-api/call/**', async (route) => {
    const response = await route.fetch();
    const reply = await response.json();
    const view = reply.match ?? reply.group;
    // In a room, a host who is quiet for so long counts as away and can't start.
    const isInRoom = reply.group?.status === 'waiting';
    if (view && view.status !== 'playing' && !isInRoom) view.timing.heartbeat = 60_000;
    await route.fulfill({ response, json: reply });
  });
}
