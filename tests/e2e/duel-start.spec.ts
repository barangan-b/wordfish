import { expect, type Page } from '@playwright/test';
import {
  codeField,
  createRoom,
  joinRoom,
  nameField,
  openDuel,
  slowHeartbeats,
  test,
} from './duels.ts';
import { button } from './helpers.ts';

const inRoundOne = (page: Page) => expect(page.getByText('Round 1', { exact: true })).toBeVisible();

test('a friend joins with the code, and round 1 starts for both', async ({ browser }) => {
  const [alex, maya] = [await openDuel(browser), await openDuel(browser)];
  const code = await createRoom(alex);
  await expect(alex.getByText('Waiting for your friend')).toBeVisible();
  // Typed the way people do: in lower case, with stray spaces.
  await joinRoom(maya, ` ${code.toLowerCase()} `);
  await inRoundOne(maya);
  await inRoundOne(alex);
});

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
  await expect(maya.getByText('Waiting for Alex', { exact: true })).toBeVisible();
  await expect(maya.getByText('Waiting for Alex to come back')).toBeVisible();
  // The tab's title tells the host, wherever they are.
  await expect(alex).toHaveTitle(/Maya is here/);
  await setHidden(false);
  await inRoundOne(alex);
  await inRoundOne(maya);
  await expect(alex).toHaveTitle('Wordfish');
});

test('a match starts at once when a friend joins, and when the host is back', async ({
  browser,
}) => {
  const [alex, maya] = [await openDuel(browser), await openDuel(browser)];
  for (const page of [alex, maya]) await slowHeartbeats(page);
  await joinRoom(maya, await createRoom(alex));
  for (const page of [alex, maya]) {
    await expect(page.getByRole('timer')).toBeVisible({ timeout: 2_000 });
  }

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
  // The friend's own answer is too old by the time the host is back.
  await friend.waitForTimeout(1_500);
  await expect(friend.getByText('Waiting for Alex')).toBeVisible();
  await setHidden(false);
  for (const page of [host, friend]) {
    await expect(page.getByRole('timer')).toBeVisible({ timeout: 2_000 });
  }
  for (const page of [alex, maya, host, friend]) {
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
    await expect(button(page, 'Find a match')).toHaveCount(0);
    await createRoom(page);
    expect(await isTooWide()).toBe(false);
    await expect(button(page, 'Cancel')).toBeInViewport({ ratio: 1 });
  });
}
