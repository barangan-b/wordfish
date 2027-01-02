import { expect, type Page, type Route } from '@playwright/test';
import {
  clearSearches,
  createRoom,
  findMatch,
  meet,
  nameField,
  openDuel,
  PHONE,
  roundIsOpen,
  test,
  typeReady,
} from './duels.ts';
import { button, row } from './helpers.ts';

// One at a time, or players of two tests would find each other.
test.describe.configure({ mode: 'default' });
test.beforeEach(({ request }) => clearSearches(request));

const searching = (page: Page) => page.getByRole('heading', { name: 'Finding a match' });
const gettingReady = (page: Page) => page.getByRole('heading', { name: 'Get ready' });
const startScreen = (page: Page) => page.getByRole('heading', { name: 'Duel', exact: true });
const looking = (page: Page) => page.getByText('Looking for another player');
const isTooWide = (page: Page) =>
  page.evaluate(() => {
    const { scrollWidth, clientWidth } = document.documentElement;
    return scrollWidth > clientWidth;
  });

/** Fails if a player who searches now meets anyone. */
async function expectNobodyWaits(page: Page) {
  await findMatch(page);
  await expect(looking(page)).toBeVisible();
  // Several times as long as the server takes to pair two players.
  await page.waitForTimeout(1_000);
  await expect(searching(page)).toBeVisible();
}

/** Two strangers at the ready check. */
async function pair(browser: Parameters<typeof openDuel>[0]) {
  const [alex, maya] = await Promise.all([openDuel(browser), openDuel(browser)]);
  await findMatch(alex);
  await expect(looking(alex)).toBeVisible();
  await findMatch(maya);
  for (const page of [alex, maya]) await expect(gettingReady(page)).toBeVisible();
  return { alex, maya };
}

test('two strangers find each other and play', { tag: '@core' }, async ({ browser }) => {
  const [alex, maya] = await Promise.all([openDuel(browser), openDuel(browser)]);
  await nameField(alex).fill('RealAlex');
  await nameField(maya).fill('RealMaya');
  await findMatch(alex);
  await expect(looking(alex)).toBeVisible();
  await findMatch(maya);
  const you = (page: Page) => page.getByRole('group', { name: / \(you\)$/ });
  const nameOf = async (page: Page) =>
    (await you(page).getAttribute('aria-label'))?.replace(' (you)', '') ?? '';
  await expect(you(alex)).toBeVisible();
  const [swift, brave] = [await nameOf(alex), await nameOf(maya)];
  expect(swift).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+$/);
  await expect(maya.getByRole('group', { name: swift, exact: true })).toBeVisible();
  await expect(alex.getByText(/^\d+ seconds? left$/)).toBeVisible();

  await typeReady(alex, maya);
  for (const page of [alex, maya]) {
    await roundIsOpen(page, 1);
    await expect(page.locator('body')).not.toContainText('Real');
  }
  await expect(alex.locator('body')).toContainText(brave);
});

test('no name is needed, and a typed one is still there afterwards', async ({ browser }) => {
  const page = await openDuel(browser);
  await expect(page.getByText("Strangers won't see this name")).toBeVisible();
  await findMatch(page);
  await expect(looking(page)).toBeVisible();
  await button(page, 'Cancel').click();
  await expect(nameField(page)).toHaveValue('');
  await nameField(page).fill('Alex');
  await findMatch(page);
  await expect(looking(page)).toBeVisible();
  await button(page, 'Cancel').click();
  await expect(nameField(page)).toHaveValue('Alex');
  // A newer name counts from then on.
  await createRoom(page, 'Alexa');
  await button(page, 'Leave').click();
  await expect(nameField(page)).toHaveValue('Alexa');
});

test('each mode has its own line', async ({ browser }) => {
  const [alex, maya] = await Promise.all([openDuel(browser), openDuel(browser)]);
  await findMatch(alex, true);
  await expect(alex.getByText('Hard mode')).toBeVisible();
  await expect(looking(alex)).toBeVisible();
  await expectNobodyWaits(maya);
});

test('Cancel ends the search', { tag: '@core' }, async ({ browser }) => {
  const [alex, maya] = await Promise.all([openDuel(browser), openDuel(browser)]);
  await findMatch(alex);
  await expect(looking(alex)).toBeVisible();
  const left = alex.waitForResponse('**/duel_leave');
  await button(alex, 'Cancel').click();
  await expect(startScreen(alex)).toBeVisible();
  await left;
  await expectNobodyWaits(maya);
});

test('Cancel before the server answers leaves no search behind', async ({ browser }) => {
  const [alex, maya] = await Promise.all([openDuel(browser), openDuel(browser)]);
  let answer = () => {};
  const held = new Promise<void>((done) => {
    answer = done;
  });
  // The server gets the request, but the player doesn't hear back yet.
  await alex.route('**/duel_find_match', async (route: Route) => {
    const response = await route.fetch();
    await held;
    await route.fulfill({ response });
  });
  await findMatch(alex);
  await expect(searching(alex)).toBeVisible();
  await alex.waitForTimeout(300);
  await button(alex, 'Cancel').click();
  await expect(startScreen(alex)).toBeVisible();
  const left = alex.waitForResponse('**/duel_leave');
  answer();
  await left;
  await expectNobodyWaits(maya);
});

test('Cancel leaves no search behind when the answer gets lost', async ({ browser }) => {
  const [alex, maya] = await Promise.all([openDuel(browser), openDuel(browser)]);
  let lose = () => {};
  const held = new Promise<void>((done) => {
    lose = done;
  });
  const reached = new Promise<void>((done) => {
    alex.route('**/duel_find_match', async (route: Route) => {
      await route.fetch();
      done();
      await held;
      await route.abort();
    });
  });
  await findMatch(alex);
  await reached;
  await button(alex, 'Cancel').click();
  await expect(startScreen(alex)).toBeVisible();
  const left = alex.waitForResponse('**/duel_leave');
  lose();
  await left;
  await expectNobodyWaits(maya);
});

test('a server that is down from the start is not searched forever', async ({ browser }) => {
  const page = await openDuel(browser);
  await page.route('**/duel_find_match', (route) => route.abort());
  await findMatch(page);
  await expect(page.getByText("Duels aren't working right now. Try again later.")).toBeVisible();
  await expect(startScreen(page)).toBeVisible();
});

test('a link from a friend goes before a search that is still open', async ({ browser }) => {
  const [alex, maya, noah] = await Promise.all([
    openDuel(browser),
    openDuel(browser),
    openDuel(browser),
  ]);
  const code = await createRoom(alex);
  await findMatch(maya);
  await expect(looking(maya)).toBeVisible();
  // She never typed a name, so she is asked for one first.
  await maya.goto(`/?join=${code}`);
  await expect(maya.getByRole('heading', { name: 'Join a room' })).toBeVisible();
  // Nobody meets the search she gave up.
  await expectNobodyWaits(noah);
  await nameField(maya).fill('Maya');
  await button(maya, 'Join').click();
  await expect(maya.getByText('2 of 10 players')).toBeVisible();
  await expect(alex.getByText('2 of 10 players')).toBeVisible();
});

test('Play solo ends the search and opens the solo game', async ({ browser }) => {
  const [alex, maya] = await Promise.all([openDuel(browser), openDuel(browser)]);
  await findMatch(alex);
  await expect(looking(alex)).toBeVisible();
  const left = alex.waitForResponse('**/duel_leave');
  await button(alex, 'Play solo').click();
  await expect(row(alex, 1)).toBeVisible();
  await left;
  await expectNobodyWaits(maya);
  await alex.reload();
  await expect(button(alex, 'Duel')).toBeVisible();
});

test('a reload keeps searching', async ({ browser }) => {
  const [alex, maya] = await Promise.all([openDuel(browser), openDuel(browser)]);
  await findMatch(alex);
  await expect(looking(alex)).toBeVisible();
  // The screen shows before the server has answered, and only then is there a search to keep.
  await expect
    .poll(() => alex.evaluate(() => localStorage.getItem('wordfish-in-duel')))
    .not.toBeNull();
  await alex.reload();
  await expect(looking(alex)).toBeVisible();
  await findMatch(maya);
  await expect(gettingReady(alex)).toBeVisible();
});

test('an app in the background is not matched, and searches again when it is back', async ({
  browser,
}) => {
  const [alex, maya] = await Promise.all([openDuel(browser), openDuel(browser)]);
  await findMatch(alex);
  await expect(looking(alex)).toBeVisible();
  const setHidden = (isHidden: boolean) =>
    alex.evaluate((value) => {
      Object.defineProperty(document, 'hidden', { value, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    }, isHidden);
  await setHidden(true);
  // Players count as away after 1.5 seconds in this build.
  await alex.waitForTimeout(2_000);
  await expectNobodyWaits(maya);
  await setHidden(false);
  for (const page of [alex, maya]) await expect(gettingReady(page)).toBeVisible();
});

test('a search goes on after a lost connection', async ({ browser }) => {
  const page = await openDuel(browser);
  await findMatch(page);
  await expect(looking(page)).toBeVisible();
  await page.context().setOffline(true);
  await expect(page.getByText('Reconnecting')).toBeVisible();
  await page.context().setOffline(false);
  await expect(looking(page)).toBeVisible();
});

test('after a while the search suggests a private room', async ({ browser }) => {
  const page = await openDuel(browser);
  await page.clock.install();
  await findMatch(page);
  await expect(looking(page)).toBeVisible();
  await page.clock.runFor(29_000);
  await expect(looking(page)).toBeVisible();
  await page.clock.runFor(2_000);
  await expect(
    page.getByText('Nobody yet. Keep waiting, or play a friend in a room.'),
  ).toBeVisible();
});

test('an app with other word lists is told to update', async ({ browser }) => {
  const page = await openDuel(browser);
  await page.route('**/duel_find_match', (route) =>
    route.fulfill({ json: { match: null, problem: 'old-version' } }),
  );
  await findMatch(page);
  await expect(page.getByText('Update the app to play duels')).toBeVisible();
  await expect(button(page, 'Update')).toBeVisible();
  await expect(startScreen(page)).toBeVisible();
});

test('the ready player searches on when the other is not ready in time', async ({ browser }) => {
  const { alex, maya } = await pair(browser);
  await typeReady(alex);
  await expect(searching(alex)).toBeVisible({ timeout: 10_000 });
  await expect(alex.getByText("The other player wasn't ready")).toBeVisible();
  await expect(startScreen(maya)).toBeVisible();
  await expect(maya.getByText("You weren't ready in time")).toBeVisible();
});

test('a stranger who cancels sends you back to searching', async ({ browser }) => {
  const { alex, maya } = await pair(browser);
  await button(maya, 'Cancel').click();
  await expect(startScreen(maya)).toBeVisible();
  await expect(searching(alex)).toBeVisible();
  await expect(alex.getByText('The other player left')).toBeVisible();
  // Straight on to the next stranger.
  await findMatch(maya);
  await expect(gettingReady(alex)).toBeVisible();
});

test('private rooms have no time limit', async ({ browser }) => {
  const [alex, maya] = await Promise.all([openDuel(browser), openDuel(browser)]);
  await meet(alex, maya);
  await expect(gettingReady(alex)).toBeVisible();
  await alex.waitForTimeout(7_000);
  await expect(gettingReady(alex)).toBeVisible();
  await expect(alex.getByText(/seconds? left/)).toHaveCount(0);
});

test('a match can be found with only a keyboard', async ({ browser }) => {
  const page = await openDuel(browser);
  await button(page, 'Find a match, 1 against 1').focus();
  await page.keyboard.press('Enter');
  await expect(looking(page)).toBeVisible();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(button(page, 'Cancel')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(startScreen(page)).toBeVisible();
});

for (const [width, height] of [
  [320, 568],
  [844, 390],
]) {
  test(`a public match fits a ${width}x${height} screen`, async ({ browser }) => {
    const alex = await openDuel(browser, { viewport: { width, height } });
    const maya = await openDuel(browser, { viewport: PHONE });
    // The longest names there can be.
    await alex.route('**/duel-api/call/**', async (route) => {
      const response = await route.fetch();
      const reply = await response.json();
      if (reply.match?.them) {
        reply.match.me.name = 'Clever Penguin';
        reply.match.them.name = 'Gentle Dolphin';
      }
      await route.fulfill({ response, json: reply });
    });
    await findMatch(alex);
    await expect(looking(alex)).toBeVisible();
    expect(await isTooWide(alex)).toBe(false);
    for (const name of ['Cancel', 'Play solo']) {
      await expect(button(alex, name)).toBeInViewport({ ratio: 1 });
    }
    await findMatch(maya);
    await expect(gettingReady(alex)).toBeVisible();
    expect(await isTooWide(alex)).toBe(false);
    for (const name of ['Cancel', 'Enter']) {
      await expect(button(alex, name)).toBeInViewport({ ratio: 1 });
    }
    await expect(alex.getByRole('group', { name: 'Ready check' })).toBeInViewport({ ratio: 1 });
    await typeReady(alex, maya);
    await roundIsOpen(alex, 1);
    expect(await isTooWide(alex)).toBe(false);
    await expect(button(alex, 'Enter')).toBeInViewport({ ratio: 1 });
    // Lets the requests on their way finish before the browser closes.
    await alex.unrouteAll({ behavior: 'wait' });
  });
}
