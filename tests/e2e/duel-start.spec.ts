import { expect, type Page } from '@playwright/test';
import {
  codeField,
  createRoom,
  joinRoom,
  meet,
  nameField,
  openDuel,
  PHONE,
  roundIsOpen,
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

test('round 1 starts once both typed READY', { tag: '@core' }, async ({ browser }) => {
  const [alex, maya] = [await openDuel(browser), await openDuel(browser)];
  await meet(alex, maya);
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
  await meet(alex, maya);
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
  await meet(alex, maya);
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
    await meet(alex, await openDuel(browser));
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
  await button(maya, 'Create a room').click();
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
  await typeReady(maya, alex);
  await button(alex, 'Start').click();
  await inRoundOne(maya);
  await joinRoom(noah, code, 'Noah');
  await expect(codeField(noah)).toHaveAccessibleDescription('That game has already started');
});

/** Counts how often each field wiggles from now on. */
const countWiggles = (page: Page) =>
  page.evaluate(() => {
    document.body.dataset.wiggles = '';
    document.addEventListener('animationstart', ({ target }) => {
      if (target instanceof HTMLInputElement) document.body.dataset.wiggles += `${target.id} `;
    });
  });
const wiggles = (page: Page) => page.locator('body');

test('a missing name or code is pointed out at once', async ({ browser }) => {
  const page = await openDuel(browser);
  const calls: string[] = [];
  page.on('request', (request) => calls.push(request.url()));
  await countWiggles(page);

  await button(page, 'Create a room').click();
  await expect(nameField(page)).toHaveAccessibleDescription('Type your name first');
  await expect(nameField(page)).toHaveAttribute('aria-invalid', 'true');
  await expect(nameField(page)).toBeFocused();
  await expect(codeField(page)).toHaveAttribute('aria-invalid', 'false');
  await expect(wiggles(page)).toHaveAttribute('data-wiggles', 'duel-name ');

  // The same mistake again must not look as if nothing happened.
  await button(page, 'Create a room').click();
  await expect(wiggles(page)).toHaveAttribute('data-wiggles', 'duel-name duel-name ');

  await button(page, 'Join').click();
  await expect(nameField(page)).toHaveAccessibleDescription('Type your name first');
  await expect(codeField(page)).toHaveAccessibleDescription('Type the room code first');
  await expect(nameField(page)).toBeFocused();

  await page.keyboard.type('Alex');
  await expect(nameField(page)).toHaveAccessibleDescription('');
  await expect(codeField(page)).toHaveAccessibleDescription('Type the room code first');
  await button(page, 'Join').click();
  await expect(codeField(page)).toBeFocused();
  await page.keyboard.type('ab2');
  await expect(codeField(page)).toHaveAccessibleDescription('');
  await page.keyboard.press('Enter');
  await expect(codeField(page)).toHaveAccessibleDescription('Type all 5 characters');
  expect(calls.filter((url) => url.includes('/call/'))).toEqual([]);
});

test('with reduced motion a missing name is shown without a wiggle', async ({ browser }) => {
  const page = await openDuel(browser, { reducedMotion: 'reduce' });
  await countWiggles(page);
  await button(page, 'Create a room').click();
  await expect(nameField(page)).toHaveAccessibleDescription('Type your name first');
  await page.waitForTimeout(300);
  await expect(wiggles(page)).toHaveAttribute('data-wiggles', '');
});

test('an invitation asks for the missing name', async ({ browser }) => {
  const page = await browser.newPage();
  await page.goto('/?join=AB2CD');
  await button(page, 'Join').click();
  await expect(nameField(page)).toHaveAccessibleDescription('Type your name first');
  await expect(codeField(page)).toHaveAttribute('aria-invalid', 'false');
  // Enter is enough, because joining is all there is to do here.
  await page.keyboard.type('Maya');
  await page.keyboard.press('Enter');
  await expect(codeField(page)).toHaveAccessibleDescription('No room has that code');
});

test('an app that cannot reach the server says so', async ({ browser }) => {
  const page = await openDuel(browser);
  await page.route('**/duel-api/**', (route) => route.abort());
  await nameField(page).fill('Alex');
  await button(page, 'Create a room').click();
  await expect(page.getByText("Duels aren't working right now. Try again later.")).toBeVisible();
});

test('the name is remembered', async ({ browser }) => {
  const page = await openDuel(browser);
  await createRoom(page, 'Alex99');
  await button(page, 'Leave').click();
  await page.reload();
  await button(page, 'Duel').click();
  await expect(nameField(page)).toHaveValue('Alex99');
});

test('a friend waits for a host who went away', async ({ browser }) => {
  const [alex, maya] = [await openDuel(browser), await openDuel(browser)];
  await meet(alex, maya);
  const setHidden = (isHidden: boolean) =>
    alex.evaluate((value) => {
      Object.defineProperty(document, 'hidden', { value, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    }, isHidden);
  await setHidden(true);
  // The host was here until this very moment, and still must not be started without.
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
  await meet(alex, maya);
  await typeReady(alex, maya);
  for (const page of [alex, maya]) {
    await expect(page.getByRole('timer')).toBeVisible({ timeout: 3_000 });
  }
  for (const page of [alex, maya]) await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('a match starts at once when the host is back and ready', async ({ browser }) => {
  const [host, friend] = [await openDuel(browser), await openDuel(browser)];
  for (const page of [host, friend]) await slowHeartbeats(page);
  await meet(host, friend);
  const setHidden = (value: boolean) =>
    host.evaluate((isHidden) => {
      Object.defineProperty(document, 'hidden', { value: isHidden, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    }, value);
  await setHidden(true);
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

test('Cancel at the ready check closes the room for both', async ({ browser }) => {
  const [alex, maya] = [await openDuel(browser), await openDuel(browser)];
  await meet(alex, maya);
  await button(maya, 'Cancel').click();
  await expect(alex.getByText('The room was closed')).toBeVisible();
  await expect(button(alex, 'Create a room')).toBeVisible();
});

for (const [width, height] of [
  [320, 568],
  [844, 390],
]) {
  test(`the start screen fits a ${width}x${height} screen's width`, { tag: '@core' }, async ({
    browser,
  }) => {
    const page = await openDuel(browser, { viewport: { width, height } });
    const isTooWide = () =>
      page.evaluate(() => {
        const { scrollWidth, clientWidth } = document.documentElement;
        return scrollWidth > clientWidth;
      });
    expect(await isTooWide()).toBe(false);
    if (height > 500) await expect(button(page, 'Join')).toBeInViewport({ ratio: 1 });
    await expect(button(page, 'Find a match, 1 against 1')).toBeInViewport({ ratio: 1 });

    // The longest names there can be.
    await meet(page, await openDuel(browser), 'WWWWWWWWWWWW');
    await expect(page.getByRole('heading', { name: 'Get ready' })).toBeVisible();
    expect(await isTooWide()).toBe(false);
    for (const name of ['Cancel', 'Enter']) {
      await expect(button(page, name)).toBeInViewport({ ratio: 1 });
    }
    await expect(page.getByRole('group', { name: 'Ready check' })).toBeInViewport({ ratio: 1 });
  });
}

test('swapped keys also count in rooms and duels', async ({ browser }) => {
  const maya = await openDuel(browser, { viewport: PHONE });
  const context = await browser.newContext({ viewport: PHONE });
  const alex = await context.newPage();
  await alex.goto('/');
  await button(alex, 'Settings').click();
  await alex.getByRole('checkbox', { name: 'Swap Enter and Delete' }).check();
  await button(alex, 'Close').click();
  await button(alex, 'Duel').click();
  const isOnRight = async (page: Page) => {
    const [enter, remove] = await Promise.all(
      ['Enter', 'Delete'].map((key) => button(page, key).boundingBox()),
    );
    return enter !== null && remove !== null && enter.x > remove.x;
  };
  await joinRoom(maya, await createRoom(alex));
  await expect.poll(() => isOnRight(alex)).toBe(true);
  await typeReady(maya, alex);
  await button(alex, 'Start').click();
  await roundIsOpen(alex, 1);
  expect(await isOnRight(alex)).toBe(true);
  // It is each player's own choice.
  await roundIsOpen(maya, 1);
  expect(await isOnRight(maya)).toBe(false);
});
