import { expect, type Page } from '@playwright/test';
import {
  codeField,
  createRoom,
  joinRoom,
  nameField,
  openDuel,
  slowHeartbeats,
  test,
  typeReady,
} from './duels.ts';
import { button, guess } from './helpers.ts';

const inRoundOne = (page: Page) => expect(page.getByText('Round 1', { exact: true })).toBeVisible();

const readyRow = (page: Page) =>
  page
    .getByRole('group', { name: 'Ready check' })
    .getByRole('img')
    .evaluateAll((all) => all.map((tile) => tile.getAttribute('aria-label')));
/** What a player's own screen says about someone in the room. */
const readiness = (page: Page, name: string) => page.getByRole('group', { name, exact: true });

test('a friend joins with the code, and round 1 starts once both typed READY', async ({
  browser,
}) => {
  const [alex, maya] = [await openDuel(browser), await openDuel(browser)];
  const code = await createRoom(alex);
  await expect(alex.getByText('Waiting for your friend')).toBeVisible();
  // Typed the way people do: in lower case, with stray spaces.
  await joinRoom(maya, ` ${code.toLowerCase()} `);
  for (const page of [alex, maya]) {
    await expect(page.getByText('Type READY and press Enter')).toBeVisible();
  }
  await expect(readiness(alex, 'Alex (you)')).toContainText('Getting ready');

  await typeReady(maya);
  await expect(maya.getByText('Waiting for Alex', { exact: true })).toBeVisible();
  await expect(readiness(maya, 'Maya (you)')).toContainText('Ready');
  await expect(readiness(alex, 'Maya')).toHaveText(/Maya\s*Ready/);
  // Several heartbeats later, it still waits for Alex.
  await alex.waitForTimeout(1_500);
  await expect(alex.getByText('Type READY and press Enter')).toBeVisible();

  await typeReady(alex);
  await inRoundOne(maya);
  await inRoundOne(alex);
});

test('the ready check takes only READY, from either keyboard', async ({ browser }) => {
  const [alex, maya] = [await openDuel(browser), await openDuel(browser)];
  await joinRoom(maya, await createRoom(alex));
  // Letters typed before the screen changes don't count.
  await expect(alex.getByRole('heading', { name: 'Get ready' })).toBeVisible();
  await guess(alex, 'reads');
  await expect(alex.getByText('Try again. Type READY.')).toBeVisible();
  expect(await readyRow(alex)).toEqual(Array(5).fill('Empty'));

  for (const key of ['r', 'e', 'a', 's', 'Delete', 'd', 'y']) await button(alex, key).click();
  const green = ['R', 'E', 'A', 'D', 'Y'].map((letter) => `${letter}, right spot`);
  expect(await readyRow(alex)).toEqual(green);
  await button(alex, 'Enter').click();
  await expect(alex.getByText('Waiting for Maya', { exact: true })).toBeVisible();
  await expect(alex.getByRole('region', { name: 'Keyboard' })).toHaveCount(0);

  // Being ready survives a reload.
  await alex.reload();
  await expect(alex.getByText('Waiting for Maya', { exact: true })).toBeVisible();
  expect(await readyRow(alex)).toEqual(green);
  await typeReady(maya);
  await inRoundOne(alex);
});

test('READY is sent once, and can be sent again if it got lost', async ({ browser }) => {
  const [alex, maya] = [await openDuel(browser), await openDuel(browser)];
  await joinRoom(maya, await createRoom(alex));
  let sent = 0;
  let isLost = true;
  await alex.route('**/duel-api/call/duel_ready', async (route) => {
    sent++;
    // Slower than a heartbeat, which redraws the screen in the meantime.
    await alex.waitForTimeout(1_200);
    return isLost ? route.abort() : route.continue();
  });
  await typeReady(alex);
  await expect(alex.getByText('Press Enter to try again')).toBeVisible();
  expect(sent).toBe(1);
  isLost = false;
  await alex.keyboard.press('Enter');
  await expect(alex.getByText('Waiting for Maya', { exact: true })).toBeVisible();
  expect(sent).toBe(2);
});

for (const theme of ['Green and yellow', 'White and blue']) {
  test(`letters of READY get their color as they are typed, in ${theme}`, async ({ browser }) => {
    const alex = await browser.newPage();
    await alex.goto('/');
    await button(alex, 'Settings').click();
    await alex.getByRole('radio', { name: theme }).check();
    await button(alex, 'Close').click();
    await button(alex, 'Duel').click();
    await joinRoom(await openDuel(browser), await createRoom(alex));
    await expect(alex.getByRole('heading', { name: 'Get ready' })).toBeVisible();

    const typed: string[] = [];
    for (const [letter, state] of [
      ['e', 'wrong spot'],
      ['a', 'wrong spot'],
      ['r', 'wrong spot'],
      ['l', 'not in the word'],
      ['y', 'right spot'],
    ]) {
      await alex.keyboard.type(letter);
      typed.push(`${letter.toUpperCase()}, ${state}`);
      expect((await readyRow(alex)).slice(0, typed.length)).toEqual(typed);
    }
    const color = (state: string) =>
      alex
        .locator(`.ready-check .tile[data-state="${state}"]`)
        .first()
        .evaluate((tile) => getComputedStyle(tile).backgroundColor);
    const isClassic = theme === 'Green and yellow';
    expect(await color('correct')).toBe(isClassic ? 'rgb(61, 187, 110)' : 'rgb(247, 247, 242)');
    expect(await color('present')).toBe(isClassic ? 'rgb(242, 194, 48)' : 'rgb(27, 42, 74)');

    // Two of a letter that READY has once: only the one in its spot counts.
    for (let i = 0; i < 5; i++) await alex.keyboard.press('Backspace');
    await alex.keyboard.type('rr');
    expect((await readyRow(alex)).slice(0, 3)).toEqual([
      'R, right spot',
      'R, not in the word',
      'Empty',
    ]);
  });
}

test('problems show next to their field and go away when you type', async ({ browser }) => {
  const [alex, maya, noah] = [
    await openDuel(browser),
    await openDuel(browser),
    await openDuel(browser),
  ];
  await nameField(maya).fill('M');
  await button(maya, 'Create a private room').click();
  await expect(nameField(maya)).toHaveAccessibleDescription('Use 2 to 12 letters or numbers');
  await expect(nameField(maya)).toBeFocused();
  await nameField(maya).fill('Maya');
  await expect(nameField(maya)).toHaveAccessibleDescription('');

  await joinRoom(maya, 'AAAAA');
  await expect(codeField(maya)).toHaveAccessibleDescription('No room has that code');
  await codeField(maya).fill('B');
  await expect(codeField(maya)).toHaveAccessibleDescription('');

  const code = await createRoom(alex);
  await joinRoom(maya, code);
  await typeReady(alex, maya);
  await inRoundOne(maya);
  await joinRoom(noah, code, 'Noah');
  await expect(codeField(noah)).toHaveAccessibleDescription('That room is full');
});

test('an app that cannot reach the server says so', async ({ browser }) => {
  const page = await openDuel(browser);
  await page.route('**/duel-api/**', (route) => route.abort());
  await nameField(page).fill('Alex');
  await button(page, 'Create a private room').click();
  await expect(page.getByText('Duels are unavailable right now')).toBeVisible();
});

test('the name is remembered', async ({ browser }) => {
  const page = await openDuel(browser);
  await createRoom(page, 'Alex99');
  await button(page, 'Cancel').click();
  await page.reload();
  await button(page, 'Duel').click();
  await expect(nameField(page)).toHaveValue('Alex99');
});

test('the code can be copied, and shared where the browser can', async ({ browser }) => {
  const page = await openDuel(browser, { permissions: ['clipboard-read', 'clipboard-write'] });
  await page.evaluate(() => {
    // Desktop Chrome has no share sheet to test with.
    Object.assign(navigator, {
      share: (data: ShareData) => {
        document.title = data.text ?? '';
        document.body.dataset.invitation = data.url;
        return Promise.resolve();
      },
    });
  });
  const code = await createRoom(page);
  await button(page, 'Copy').click();
  await expect(button(page, 'Copied')).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(code);
  await button(page, 'Share').click();
  await expect(page).toHaveTitle(new RegExp(code));
  const url = await page.locator('body').getAttribute('data-invitation');
  expect(url).toBe(new URL(`/?join=${code}`, page.url()).href);
  const friend = await browser.newPage();
  await friend.goto(String(url));
  await expect(codeField(friend)).toHaveValue(code);
  await nameField(friend).fill('Maya');
  await button(friend, 'Join').click();
  await typeReady(friend, page);
  await inRoundOne(friend);
  await inRoundOne(page);
  await expect(friend).toHaveURL('/');
});

test('a saved name joins directly from an invitation', async ({ browser }) => {
  const friend = await openDuel(browser);
  await createRoom(friend, 'Maya');
  await button(friend, 'Cancel').click();
  await expect(nameField(friend)).toHaveValue('Maya');
  const host = await openDuel(browser);
  const code = await createRoom(host);
  await friend.goto(`/?join=${code.toLowerCase()}`);
  await typeReady(friend, host);
  await inRoundOne(friend);
  await inRoundOne(host);
  await expect(friend).toHaveURL('/');
});

test('without a share sheet there is no Share button', async ({ browser }) => {
  const page = await openDuel(browser);
  await page.evaluate(() => Object.assign(navigator, { share: undefined }));
  await createRoom(page);
  await expect(button(page, 'Copy')).toBeVisible();
  await expect(button(page, 'Share')).toHaveCount(0);
});

test('Cancel closes the room', async ({ browser }) => {
  const [alex, maya] = [await openDuel(browser), await openDuel(browser)];
  const code = await createRoom(alex);
  await button(alex, 'Cancel').click();
  await expect(button(alex, 'Create a private room')).toBeVisible();
  await expect(async () => {
    await joinRoom(maya, code);
    await expect(codeField(maya)).toHaveAccessibleDescription('No room has that code', {
      timeout: 500,
    });
  }).toPass();
});

test('reopening the app returns to the room, and to home once it is closed', async ({
  browser,
}) => {
  const page = await openDuel(browser);
  const code = await createRoom(page);
  await page.reload();
  await expect(page.getByTestId('room-code')).toHaveText(code);
  await button(page, 'Cancel').click();
  await page.reload();
  await expect(button(page, 'Play solo')).toBeVisible();
});

test('an expired code can be replaced', async ({ browser }) => {
  const page = await openDuel(browser);
  // Only the first room is out of date.
  let expiredRoom: string | undefined;
  await page.route('**/duel-api/call/**', async (route) => {
    const response = await route.fetch();
    const reply = await response.json();
    expiredRoom ??= reply.match?.id;
    if (reply.match?.id === expiredRoom && reply.match) {
      reply.match.expiresAt = reply.match.serverNow;
    }
    await route.fulfill({ response, json: reply });
  });
  const code = await createRoom(page);
  await expect(page.getByText('That code has expired')).toBeVisible();
  await expect(button(page, 'Copy')).toHaveCount(0);
  await button(page, 'Get a new code').click();
  await expect(page.getByText('Waiting for your friend')).toBeVisible();
  await expect(page.getByTestId('room-code')).not.toHaveText(code);
  // Heartbeats go on until the end, so one may still be on its way.
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('a friend who joins while the host is away waits for them', async ({ browser }) => {
  const [alex, maya] = [await openDuel(browser), await openDuel(browser)];
  const code = await createRoom(alex);
  const setHidden = (isHidden: boolean) =>
    alex.evaluate((value) => {
      Object.defineProperty(document, 'hidden', { value, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    }, isHidden);
  await setHidden(true);
  // The host was here until this very moment, and still must not be started without.
  await joinRoom(maya, code);
  await typeReady(maya);
  await expect(maya.getByText('Waiting for Alex to come back')).toBeVisible();
  await expect(readiness(maya, 'Alex')).toContainText('Away');
  // The tab's title tells the host, wherever they are.
  await expect(alex).toHaveTitle(/Maya is here/);
  await setHidden(false);
  await expect(maya.getByText('Waiting for Alex', { exact: true })).toBeVisible();
  await typeReady(alex);
  await inRoundOne(alex);
  await inRoundOne(maya);
  await expect(alex).toHaveTitle('Wordfish');
});

test('a match starts at once when both are ready', async ({ browser }) => {
  const [alex, maya] = [await openDuel(browser), await openDuel(browser)];
  for (const page of [alex, maya]) await slowHeartbeats(page);
  await joinRoom(maya, await createRoom(alex));
  await typeReady(alex, maya);
  for (const page of [alex, maya]) {
    await expect(page.getByRole('timer')).toBeVisible({ timeout: 3_000 });
  }
  for (const page of [alex, maya]) await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('a match starts at once when the host is back and ready', async ({ browser }) => {
  const [host, friend] = [await openDuel(browser), await openDuel(browser)];
  for (const page of [host, friend]) await slowHeartbeats(page);
  const code = await createRoom(host);
  const setHidden = (value: boolean) =>
    host.evaluate((isHidden) => {
      Object.defineProperty(document, 'hidden', { value: isHidden, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    }, value);
  await setHidden(true);
  await joinRoom(friend, code);
  await typeReady(friend);
  await expect(friend.getByText('Waiting for Alex')).toBeVisible();
  // The friend's own answer is too old by the time the host is back.
  await friend.waitForTimeout(1_500);
  await setHidden(false);
  await typeReady(host);
  for (const page of [host, friend]) {
    await expect(page.getByRole('timer')).toBeVisible({ timeout: 3_000 });
  }
  for (const page of [host, friend]) {
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  }
});

test('a friend who gives up waiting closes the room for the host', async ({ browser }) => {
  const page = await openDuel(browser);
  const code = await createRoom(page);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
  });
  await page.waitForTimeout(2_000);
  const maya = await openDuel(browser);
  await joinRoom(maya, code);
  await button(maya, 'Cancel').click();
  await expect(page.getByText('The room was closed')).toBeVisible();
  await expect(button(page, 'Create a private room')).toBeVisible();
});

for (const [width, height] of [
  [320, 568],
  [844, 390],
]) {
  test(`the start screen fits a ${width}x${height} screen's width`, async ({ browser }) => {
    const page = await openDuel(browser, { viewport: { width, height } });
    const isTooWide = () =>
      page.evaluate(() => {
        const { scrollWidth, clientWidth } = document.documentElement;
        return scrollWidth > clientWidth;
      });
    expect(await isTooWide()).toBe(false);
    if (height > 500) await expect(button(page, 'Join')).toBeInViewport({ ratio: 1 });
    await expect(button(page, 'Find a match')).toBeInViewport({ ratio: 1 });
    const code = await createRoom(page);
    expect(await isTooWide()).toBe(false);
    await expect(button(page, 'Cancel')).toBeInViewport({ ratio: 1 });

    // The longest names there can be.
    await joinRoom(await openDuel(browser), code, 'WWWWWWWWWWWW');
    await expect(page.getByRole('heading', { name: 'Get ready' })).toBeVisible();
    expect(await isTooWide()).toBe(false);
    for (const name of ['Cancel', 'Enter']) {
      await expect(button(page, name)).toBeInViewport({ ratio: 1 });
    }
    await expect(page.getByRole('group', { name: 'Ready check' })).toBeInViewport({ ratio: 1 });
  });
}
