import { devices, expect, type Page } from '@playwright/test';
import {
  codeField,
  createOldRoom,
  createRoom,
  joinRoom,
  nameField,
  openDuel,
  PHONE,
  roundIsOpen,
  test,
  typeReady,
  WIDE,
} from './duels.ts';
import { addPlayers, openRoom, playerList, startGroup, TEN } from './groups.ts';
import { button, guess } from './helpers.ts';

const startPage = (page: Page) => page.getByRole('heading', { name: 'Duel', exact: true });
const inGroupRound = (page: Page) => expect(page.getByText('Round 1 of 5')).toBeVisible();
const inRoom = (page: Page) => expect(playerList(page)).toBeVisible();
/** What someone's list says about a player. */
const entry = (page: Page, name: string) =>
  playerList(page).getByRole('listitem').filter({ hasText: name });
const readyRow = (page: Page) =>
  page
    .getByRole('group', { name: 'Ready check' })
    .getByRole('img')
    .evaluateAll((all) => all.map((tile) => tile.getAttribute('aria-label')));
const TYPE_READY = 'Type READY and press Enter';
const names = (page: Page) => playerList(page).getByRole('listitem').allInnerTexts();

test('a host and nine friends fill a room', async ({ browser }) => {
  const { host, code } = await openRoom(browser, TEN);
  await expect(host.getByText('10 of 10 players')).toBeVisible();
  const shown = await names(host);
  for (const [i, name] of TEN.entries()) expect(shown[i]).toContain(name);
  expect(shown[0]).toContain('Alex (you)');
  expect(shown[0]).toContain('Host');

  const eleventh = await openDuel(browser);
  await joinRoom(eleventh, code, 'Noah');
  await expect(codeField(eleventh)).toHaveAccessibleDescription('That room is full');
});

test('two friends type READY in the room, and Start begins their duel', { tag: '@core' }, async ({
  browser,
}) => {
  const [alex, maya] = await Promise.all([openDuel(browser), openDuel(browser)]);
  // Typed the way people do: in lower case, with stray spaces.
  await joinRoom(maya, ` ${(await createRoom(alex)).toLowerCase()} `);
  await expect(maya.getByText(TYPE_READY)).toBeVisible();
  await typeReady(maya);
  await expect(maya.getByText('Waiting for the host to start')).toBeVisible();
  await expect(maya.getByRole('region', { name: 'Keyboard' })).toHaveCount(0);
  await expect(entry(alex, 'Maya')).toContainText('Ready');
  await expect(alex.getByText('Maya is ready.')).toBeAttached();
  // The host has to type it too.
  await expect(alex.getByText(TYPE_READY)).toBeVisible();
  await expect(button(alex, 'Start')).toHaveCount(0);
  await startGroup(alex);
  for (const page of [alex, maya]) await roundIsOpen(page, 1);
});

test('the room takes only READY, from either keyboard', async ({ browser }) => {
  const { host } = await openRoom(browser, ['Alex']);
  await guess(host, 'reads');
  await expect(host.getByText('Try again. Type READY.')).toBeVisible();
  expect(await readyRow(host)).toEqual(Array(5).fill('Empty'));
  await expect(entry(host, 'Alex')).not.toContainText('Ready');

  for (const key of ['r', 'e', 'a', 's', 'Delete', 'd', 'y']) await button(host, key).click();
  expect(await readyRow(host)).toEqual(
    ['R', 'E', 'A', 'D', 'Y'].map((letter) => `${letter}, right spot`),
  );
  await button(host, 'Enter').click();
  await expect(entry(host, 'Alex')).toContainText('Ready');
  await expect(host.getByText('Waiting for players')).toBeVisible();
  // Being ready survives a reload.
  await host.reload();
  await expect(entry(host, 'Alex')).toContainText('Ready');
  await expect(host.getByText('Waiting for players')).toBeVisible();
});

test('READY can be sent again if it got lost', async ({ browser }) => {
  const { host } = await openRoom(browser, ['Alex', 'Maya']);
  await host.route('**/duel-api/call/duel_ready', (route) => route.abort());
  await typeReady(host);
  await expect(host.getByText('Press Enter to try again')).toBeVisible();
  await host.unroute('**/duel-api/call/duel_ready');
  await host.keyboard.press('Enter');
  await expect(button(host, 'Start')).toBeVisible();
});

test("the host can start without someone who isn't ready", async ({ browser }) => {
  const [alex, maya] = await Promise.all([openDuel(browser), openDuel(browser)]);
  const code = await createRoom(alex);
  await joinRoom(maya, code);
  await addPlayers(alex, code, ['Leo']);
  await expect(alex.getByText('3 of 10 players')).toBeVisible();
  await typeReady(alex);
  await expect(alex.getByText("Maya isn't ready yet")).toBeVisible();
  await button(alex, 'Start').click();
  await Promise.all([inGroupRound(alex), inGroupRound(maya)]);

  const late = await openDuel(browser);
  await joinRoom(late, code, 'Noah');
  await expect(codeField(late)).toHaveAccessibleDescription(/already started|No room/);
});

test('friends wait for the host', async ({ browser }) => {
  const [alex, maya] = await Promise.all([openDuel(browser), openDuel(browser)]);
  await joinRoom(maya, await createRoom(alex));
  await typeReady(maya);
  await expect(maya.getByText('Waiting for the host to start')).toBeVisible();
  await expect(button(maya, 'Start')).toHaveCount(0);
  await expect(maya.getByRole('button', { name: /^Remove/ })).toHaveCount(0);
  await expect(button(maya, 'New code')).toHaveCount(0);
  expect(await names(maya)).toEqual([
    expect.stringMatching(/Alex\s*Host/),
    expect.stringMatching(/Maya \(you\)\s*Ready/),
  ]);
});

test('Start waits for a second player who is ready', async ({ browser }) => {
  const alex = await openDuel(browser);
  const code = await createRoom(alex);
  await typeReady(alex);
  await expect(alex.getByText('Waiting for players')).toBeVisible();
  await expect(button(alex, 'Start')).toHaveCount(0);
  const [maya, leo] = await addPlayers(alex, code, ['Maya', 'Leo'], { areReady: false });
  await expect(alex.getByText("Maya and Leo aren't ready yet")).toBeVisible();
  await expect(button(alex, 'Start')).toHaveCount(0);
  await maya.ready();
  await expect(alex.getByText("Leo isn't ready yet")).toBeVisible();
  await expect(button(alex, 'Start')).toBeVisible();
  // Someone who isn't there doesn't count.
  await leo.leave();
  maya.goQuiet();
  await expect(entry(alex, 'Maya')).toContainText('Away');
  await expect(entry(alex, 'Maya')).not.toContainText('Ready');
  await expect(alex.getByText('Waiting for players')).toBeVisible();
});

test('the host removes a player after a question', async ({ browser }) => {
  const [alex, leo] = await Promise.all([openDuel(browser), openDuel(browser)]);
  const code = await createRoom(alex);
  await joinRoom(leo, code, 'Leo');
  const question = alex.getByRole('dialog', { name: 'Remove Leo?' });
  await button(alex, 'Remove Leo').click();
  await question.getByRole('button', { name: 'Cancel' }).click();
  await expect(question).toHaveCount(0);
  await expect(button(alex, 'Remove Leo')).toBeFocused();

  await button(alex, 'Remove Leo').click();
  await question.getByRole('button', { name: 'Remove' }).click();
  await expect(alex.getByText('1 of 10 players')).toBeVisible();
  await expect(leo.getByText("You're no longer in that room")).toBeVisible();
  await expect(startPage(leo)).toBeVisible();
  await joinRoom(leo, code, 'Leo');
  await expect(codeField(leo)).toHaveAccessibleDescription('No room has that code');
});

test('the question goes away with the player it is about', async ({ browser }) => {
  const { host, others } = await openRoom(browser, ['Alex', 'Leo', 'Maya']);
  await button(host, 'Remove Leo').click();
  await expect(host.getByRole('dialog')).toBeVisible();
  await others[0].leave();
  await expect(host.getByRole('dialog')).toHaveCount(0);
  await expect(host.getByText('2 of 10 players')).toBeVisible();
});

test('a friend becomes host when the host leaves', { tag: '@core' }, async ({ browser }) => {
  const [alex, maya] = await Promise.all([openDuel(browser), openDuel(browser)]);
  const code = await createRoom(alex);
  await joinRoom(maya, code);
  await addPlayers(maya, code, ['Leo']);
  await typeReady(maya);
  await button(alex, 'Leave').click();
  await expect(startPage(alex)).toBeVisible();
  await expect(button(maya, 'Start')).toBeVisible();
  await expect(maya.getByText("Alex left. You're the host now.")).toBeAttached();
  await expect(button(maya, 'Remove Leo')).toBeVisible();
});

test('Leave closes a room that nobody else is in', async ({ browser }) => {
  const [alex, maya] = await Promise.all([openDuel(browser), openDuel(browser)]);
  const code = await createRoom(alex);
  await button(alex, 'Leave').click();
  await expect(startPage(alex)).toBeVisible();
  await expect(async () => {
    await joinRoom(maya, code);
    await expect(codeField(maya)).toHaveAccessibleDescription('No room has that code', {
      timeout: 500,
    });
  }).toPass();
});

test('a new code replaces the old one, and nobody has to leave', async ({ browser }) => {
  const { host, code } = await openRoom(browser, ['Alex', 'Maya']);
  await button(host, 'New code').click();
  await expect(host.getByTestId('room-code')).not.toHaveText(code);
  await expect(host.getByText('2 of 10 players')).toBeVisible();
  const noah = await openDuel(browser);
  await joinRoom(noah, code, 'Noah');
  await expect(codeField(noah)).toHaveAccessibleDescription('No room has that code');
});

/** Shows the page's first code as out of date. */
async function expireFirstCode(page: Page) {
  let first: string | null | undefined;
  await page.route('**/duel-api/call/**', async (route) => {
    const response = await route.fetch();
    const reply = await response.json();
    first ??= reply.group?.code;
    if (reply.group?.code && reply.group.code === first) {
      reply.group.expiresAt = reply.group.serverNow;
    }
    await route.fulfill({ response, json: reply });
  });
}

test('an expired code can be replaced', async ({ browser }) => {
  const page = await openDuel(browser);
  await expireFirstCode(page);
  const code = await createRoom(page);
  await expect(page.getByText('That code has expired')).toBeVisible();
  await expect(button(page, 'Copy')).toHaveCount(0);
  await button(page, 'New code').click();
  await expect(page.getByText('That code has expired')).toHaveCount(0);
  await expect(page.getByTestId('room-code')).not.toHaveText(code);
  await expect(button(page, 'Copy')).toBeVisible();
  // Heartbeats go on until the end, so one may still be on its way.
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('a new code that cannot be made says so', async ({ browser }) => {
  const page = await openDuel(browser);
  await createRoom(page);
  await page.route('**/duel_new_code', (route) => route.abort());
  await button(page, 'New code').click();
  await expect(page.getByText("Duels aren't working right now. Try again later.")).toBeVisible();
});

test('the code can be copied', async ({ browser }) => {
  const page = await openDuel(browser, { permissions: ['clipboard-read', 'clipboard-write'] });
  const code = await createRoom(page);
  await button(page, 'Copy').click();
  await expect(button(page, 'Copied')).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(code);
  await expect(button(page, 'Share')).toHaveCount(0);
});

test('a phone shares a link that opens the room', async ({ browser }) => {
  const { viewport, isMobile, hasTouch } = devices['Pixel 7'];
  const page = await openDuel(browser, { viewport, isMobile, hasTouch });
  await page.evaluate(() => {
    // Desktop Chrome has no share sheet to test with.
    Object.assign(navigator, {
      share: (data: ShareData) => {
        document.body.dataset.invitation = `${data.text} ${data.url}`;
        return Promise.resolve();
      },
    });
  });
  const code = await createRoom(page);
  await expect(button(page, 'Copy')).toHaveCount(0);
  await button(page, 'Share').click();
  const invitation = (await page.locator('body').getAttribute('data-invitation')) ?? '';
  const url = new URL(`/?join=${code}`, page.url()).href;
  expect(invitation).toBe(`Play Wordfish with me. The code is ${code} ${url}`);

  const friend = await browser.newPage();
  await friend.goto(url);
  await expect(friend.getByRole('heading', { name: 'Join a room' })).toBeVisible();
  await expect(button(friend, 'Create a room')).toHaveCount(0);
  await expect(codeField(friend)).toHaveValue(code);
  await nameField(friend).fill('Maya');
  await button(friend, 'Join').click();
  await inRoom(friend);
  await expect(friend).toHaveURL('/');
});

test('a saved name joins directly from an invitation', async ({ browser }) => {
  const [friend, host] = await Promise.all([openDuel(browser), openDuel(browser)]);
  await createRoom(friend, 'Maya');
  await button(friend, 'Leave').click();
  await expect(nameField(friend)).toHaveValue('Maya');
  const code = await createRoom(host);
  await friend.goto(`/?join=${code.toLowerCase()}`);
  await expect(playerList(friend).getByRole('listitem')).toHaveCount(2);
  await expect(friend).toHaveURL('/');
});

test('an invitation goes before a room of your own', async ({ browser }) => {
  const [alex, maya] = await Promise.all([openDuel(browser), openDuel(browser)]);
  const old = await createRoom(alex, 'Alex');
  const code = await createRoom(maya, 'Maya');
  await alex.goto(`/?join=${code}`);
  await expect(playerList(maya).getByRole('listitem')).toHaveCount(2);

  // One that can't be joined leaves the player where they are.
  await alex.goto(`/?join=${old}`);
  await expect(playerList(alex).getByRole('listitem')).toHaveCount(2);
});

test('a reload returns to the room, and to home once it is closed', async ({ browser }) => {
  const page = await openDuel(browser);
  const code = await createRoom(page);
  await page.reload();
  await expect(page.getByTestId('room-code')).toHaveText(code);
  await button(page, 'Leave').click();
  await page.reload();
  await expect(button(page, 'Play solo')).toBeVisible();
});

test('the room says Reconnecting without a connection', async ({ browser }) => {
  const page = await openDuel(browser);
  await createRoom(page);
  await page.context().setOffline(true);
  await expect(page.getByText('Reconnecting')).toBeVisible();
  await page.context().setOffline(false);
  await expect(page.getByText(TYPE_READY)).toBeVisible();
});

test("the tab's title and a screen reader tell who comes and goes", async ({ browser }) => {
  const { host, code } = await openRoom(browser, ['Alex']);
  await expect(host).toHaveTitle('Wordfish');
  const [maya] = await addPlayers(host, code, ['Maya'], { areReady: false });
  await expect(host.getByText('Maya joined')).toBeAttached();
  await expect(host).toHaveTitle('Maya is here');
  await maya.ready();
  await expect(host.getByText('Maya is ready')).toBeAttached();
  await maya.leave();
  await expect(host.getByText('Maya left')).toBeAttached();
  await expect(host).toHaveTitle('Wordfish');
});

for (const viewport of [PHONE, WIDE]) {
  test(`everything in the list lines up at ${viewport.width} wide`, async ({ browser }) => {
    const { host } = await openRoom(browser, ['Alex', 'Maya', 'Leo', 'QuickHeron'], { viewport });
    const edges = (all: Element[]) =>
      new Set(all.map((element) => Math.round(element.getBoundingClientRect().right))).size;
    const list = playerList(host);
    const tops = await list
      .getByRole('listitem')
      .evaluateAll((all) => all.map((item) => item.getBoundingClientRect().top));
    expect(new Set(tops).size, 'One player per line').toBe(4);
    await typeReady(host);
    await expect(list.getByText('Ready')).toHaveCount(4);
    expect(await list.getByText('Ready').evaluateAll(edges)).toBe(1);
    expect(await list.getByRole('button').evaluateAll(edges)).toBe(1);
  });
}

test('a wide screen has the players on the left and READY on the right', async ({ browser }) => {
  const { host } = await openRoom(browser, ['Alex', 'Maya'], { viewport: WIDE });
  const list = await playerList(host).boundingBox();
  const keyboard = await host.getByRole('region', { name: 'Keyboard' }).boundingBox();
  expect(keyboard?.x).toBeGreaterThan((list?.x ?? 0) + (list?.width ?? 0));
});

test('typing behind the question about removing a player does nothing', async ({ browser }) => {
  const { host } = await openRoom(browser, ['Alex', 'Maya']);
  await button(host, 'Remove Maya').click();
  await expect(host.getByRole('dialog')).toBeVisible();
  await host.keyboard.type('rea');
  await host.keyboard.press('Escape');
  await expect(host.getByRole('dialog')).toHaveCount(0);
  expect(await readyRow(host)).toEqual(Array(5).fill('Empty'));
});

test('the room works with only a keyboard', async ({ browser }) => {
  const { host } = await openRoom(browser, ['Alex', 'Maya', 'Leo', 'Ana']);
  await typeReady(host);
  await expect(button(host, 'Start')).toBeVisible();
  const reached: string[] = [];
  for (let i = 0; i < 7; i++) {
    await host.keyboard.press('Tab');
    reached.push(
      await host.evaluate(
        () =>
          document.activeElement?.getAttribute('aria-label') ??
          document.activeElement?.textContent ??
          '',
      ),
    );
  }
  expect(reached).toEqual([
    'Leave',
    'New code',
    'Copy',
    'Remove Maya',
    'Remove Leo',
    'Remove Ana',
    'Start',
  ]);
  for (let i = 0; i < 3; i++) await host.keyboard.press('Shift+Tab');
  await host.keyboard.press('Enter');
  await expect(host.getByRole('dialog', { name: 'Remove Maya?' })).toBeVisible();
  await host.keyboard.press('Escape');
  await expect(button(host, 'Remove Maya')).toBeFocused();
  await button(host, 'Start').focus();
  await host.keyboard.press('Enter');
  await inGroupRound(host);
});

for (const [width, height] of [
  [320, 568],
  [390, 844],
  [844, 390],
  [768, 1024],
  [1280, 800],
]) {
  const tag = width === 320 ? '@core' : [];
  test(`the room fits ${width}x${height} with ten players`, { tag }, async ({ browser }) => {
    // The longest names there can be.
    const wide = TEN.map((_, i) => `WWWWWWWWWWW${String.fromCharCode(65 + i)}`);
    const { host } = await openRoom(browser, wide, { viewport: { width, height } });
    const fits = async (...buttons: string[]) => {
      const size = await host.evaluate(() => {
        const { scrollWidth, clientWidth, scrollHeight, clientHeight } = document.documentElement;
        return { x: scrollWidth - clientWidth, y: scrollHeight - clientHeight };
      });
      expect(size).toEqual({ x: 0, y: 0 });
      for (const name of ['Leave', 'Copy', ...buttons]) {
        await expect(button(host, name)).toBeInViewport({ ratio: 1 });
      }
      const overfull = await playerList(host)
        .getByRole('listitem')
        .evaluateAll((all) => all.filter((item) => item.scrollHeight > item.clientHeight).length);
      expect(overfull, 'Rows that run into the next').toBe(0);
      // The list scrolls, but never shrinks to nothing.
      expect((await playerList(host).boundingBox())?.height).toBeGreaterThanOrEqual(88);
    };
    await fits('q', 'Enter', 'Delete');
    await expect(host.getByRole('group', { name: 'Ready check' })).toBeInViewport({ ratio: 1 });
    await typeReady(host);
    await expect(button(host, 'Start')).toBeVisible();
    await fits('Start');
    for (const remove of await host.getByRole('button', { name: /^Remove/ }).all()) {
      const box = await remove.boundingBox();
      expect(Math.min(box?.width ?? 0, box?.height ?? 0)).toBeGreaterThanOrEqual(44);
    }
  });
}

test('nothing in the room overlaps with text twice as large', async ({ browser }) => {
  const { host } = await openRoom(browser, ['Alex', 'Maya', 'Leo', 'Ana'], { viewport: PHONE });
  await host.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  const list = await playerList(host).boundingBox();
  const hint = await host.getByText(TYPE_READY).boundingBox();
  expect((list?.y ?? 0) + (list?.height ?? 0)).toBeLessThanOrEqual(hint?.y ?? 0);
  const copy = await button(host, 'Copy').boundingBox();
  expect((copy?.x ?? 0) + (copy?.width ?? 0)).toBeLessThanOrEqual(PHONE.width);
});

test('a room that an older app left open is closed', async ({ browser }) => {
  const page = await openDuel(browser);
  await createOldRoom(page);
  await page.reload();
  await button(page, 'Duel').click();
  await expect(page.getByText('The room was closed')).toBeVisible();
  await createRoom(page);
});

test('a friend with an older app can still be joined', async ({ browser }) => {
  const [old, maya] = await Promise.all([openDuel(browser), openDuel(browser)]);
  await joinRoom(maya, await createOldRoom(old));
  await expect(maya.getByRole('heading', { name: 'Get ready' })).toBeVisible();
});
