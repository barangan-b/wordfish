import { createServer, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { type BrowserContext, expect, type Page } from '@playwright/test';
import { test as base, codeField, createRoom, findMatch, nameField } from './duels.ts';
import { button, guess, openSolo, row, tiles } from './helpers.ts';

// A new version reaches players at a safe moment, and never during a game.

interface Site {
  url: string;
  /** Makes the first version one from before the app could update itself. */
  startOld: () => void;
  /** Puts a new version online. */
  release: () => void;
  goOffline: () => void;
}

const test = base.extend<{ site: Site; context: BrowserContext }>({
  // Passes everything on to the real build, but can pretend that it changed.
  site: async ({ baseURL }, use) => {
    let version = 1;
    let isOld = false;
    /** The main script under another name, as in any other version. */
    const rename = (text: string) =>
      isOld && version === 1 ? text.replace(/assets\/index-[\w-]+(?=\.js)/g, '$&-old') : text;
    const target = new URL(baseURL ?? '');
    const server: Server = createServer((asked, answer) => {
      const headers = { ...asked.headers, 'accept-encoding': 'identity' };
      const { hostname, port } = target;
      const isOldScript = asked.url?.endsWith('-old.js');
      const path = asked.url?.replace('-old.js', '.js');
      const passOn = request(
        { hostname, port, path, method: asked.method, headers },
        async (found) => {
          const isPage = asked.url === '/' || asked.url?.startsWith('/index.html');
          if (!isPage && !isOldScript && asked.url !== '/sw.js') {
            answer.writeHead(found.statusCode ?? 500, found.headers);
            found.pipe(answer);
            return;
          }
          let text = '';
          for await (const part of found.setEncoding('utf8')) text += part;
          answer.writeHead(200, { 'content-type': found.headers['content-type'] });
          if (isOldScript) {
            // Without this mark it is taken for an old one.
            answer.end(text.replaceAll('wordfish-after-update', 'wordfish-note'));
            return;
          }
          answer.end(
            rename(
              isPage
                ? text.replace(/<title>[^<]*/, `<title>Version ${version}`)
                : text.replace(/(url:"index.html",revision:")[^"]*/, `$1${version}`),
            ),
          );
        },
      );
      passOn.on('error', () => answer.destroy());
      asked.pipe(passOn);
    });
    const close = () => {
      server.close();
      server.closeAllConnections();
    };
    await new Promise<void>((done) => server.listen(0, done));
    await use({
      url: `http://localhost:${(server.address() as AddressInfo).port}/`,
      startOld: () => {
        isOld = true;
      },
      release: () => {
        version += 1;
      },
      goOffline: close,
    });
    close();
  },
});

/** Opens an app that was installed before. */
async function openInstalled(context: BrowserContext, site: Site): Promise<Page> {
  const page = await context.newPage();
  await page.goto(site.url);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect(page).toHaveTitle('Version 1');
  return page;
}

/** What the app notices when the player comes back from another app. */
const comeBack = (page: Page) =>
  page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

/** Waits until a new version is downloaded, but not used yet. */
const isDownloaded = (page: Page) =>
  expect
    .poll(() =>
      page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())?.waiting),
    )
    .toBe(true);

const openDuelScreen = async (page: Page) => {
  await button(page, 'Duel').click();
  await expect(page.getByRole('heading', { name: 'Duel' })).toBeVisible();
};

test('the home screen updates by itself when the player comes back', { tag: '@core' }, async ({
  context,
  site,
}) => {
  const page = await openInstalled(context, site);
  site.release();
  await comeBack(page);
  await expect(page).toHaveTitle('Version 2');
  await expect(button(page, 'Play solo')).toBeVisible();
});

test('one start is enough after a release while the app was closed', async ({ context, site }) => {
  await (await openInstalled(context, site)).close();
  site.release();
  const page = await context.newPage();
  await page.goto(site.url);
  await expect(page).toHaveTitle('Version 2');
});

test('a solo game goes on, and is still there after the update', { tag: '@core' }, async ({
  context,
  site,
}) => {
  const page = await openInstalled(context, site);
  await openSolo(page);
  await guess(page, 'fuzzy');
  await expect(row(page, 1).getByRole('img').first()).not.toHaveAccessibleName('Empty');
  site.release();
  await comeBack(page);
  await isDownloaded(page);
  await page.keyboard.type('cra');
  await comeBack(page);
  await page.waitForTimeout(500);
  await expect(page).toHaveTitle('Version 1');
  expect((await tiles(page, 2)).slice(0, 3).join()).toMatch(/c.*r.*a/i);

  await button(page, 'Back to home').click();
  await expect(page).toHaveTitle('Version 2');
  await button(page, 'Continue solo').click();
  await expect(row(page, 1).getByRole('img').first()).toHaveAccessibleName(/^F/i);
});

test('an app from before automatic updates is refreshed once, and then left alone', async ({
  context,
  site,
}) => {
  site.startOld();
  const page = await openInstalled(context, site);
  await openSolo(page);
  await guess(page, 'fuzzy');
  await expect(row(page, 1).getByRole('img').first()).not.toHaveAccessibleName('Empty');
  site.release();
  await comeBack(page);
  // Nothing in such an app would ever do this by itself, so it can't wait for the game.
  await expect(page).toHaveTitle('Version 2');
  await openSolo(page);
  await expect(row(page, 1).getByRole('img').first()).toHaveAccessibleName(/^F/i);

  site.release();
  await comeBack(page);
  await isDownloaded(page);
  await page.waitForTimeout(500);
  await expect(page).toHaveTitle('Version 2');
});

test('the Duel screen asks first, and keeps what was typed', async ({ context, site }) => {
  const page = await openInstalled(context, site);
  await openDuelScreen(page);
  await expect(button(page, 'Update')).toBeHidden();
  await nameField(page).fill('Alex');
  await codeField(page).fill('abc23');
  site.release();
  await comeBack(page);
  await expect(page.getByText('New version ready')).toBeVisible();
  await expect(page).toHaveTitle('Version 1');
  await button(page, 'Update').click();
  await expect(page).toHaveTitle('Version 2');
  await expect(nameField(page)).toHaveValue('Alex');
  await expect(codeField(page)).toHaveValue('abc23');
  await expect(button(page, 'Update')).toBeHidden();
  // Only the update leads back here.
  await page.reload();
  await expect(button(page, 'Play solo')).toBeVisible();
});

test('the update line fits a narrow screen with large text', async ({ context, site }) => {
  const page = await openInstalled(context, site);
  await page.setViewportSize({ width: 320, height: 640 });
  await openDuelScreen(page);
  site.release();
  await comeBack(page);
  await expect(button(page, 'Update')).toBeVisible();
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test('pressing Duel finds a version released since', async ({ context, site }) => {
  const page = await openInstalled(context, site);
  site.release();
  await openDuelScreen(page);
  // It may still have been the home screen's turn.
  await expect(async () => {
    const isNew = (await page.title()) === 'Version 2';
    expect(isNew || (await button(page, 'Update').isVisible())).toBe(true);
  }).toPass();
  await expect(page.getByRole('heading', { name: 'Duel' })).toBeVisible();
});

test('a room is never interrupted', { tag: '@core' }, async ({ context, site }) => {
  const page = await openInstalled(context, site);
  await openDuelScreen(page);
  const code = await createRoom(page);
  site.release();
  await comeBack(page);
  await isDownloaded(page);
  await comeBack(page);
  await page.waitForTimeout(500);
  await expect(page).toHaveTitle('Version 1');
  await expect(page.getByTestId('room-code')).toHaveText(code);
  await expect(button(page, 'Update')).toBeHidden();
});

test('a game in another window holds the update back', async ({ context, site }) => {
  const playing = await openInstalled(context, site);
  await openSolo(playing);
  await guess(playing, 'fuzzy');
  const idle = await context.newPage();
  await idle.goto(site.url);
  site.release();
  await comeBack(idle);
  await isDownloaded(idle);
  await comeBack(idle);
  await idle.waitForTimeout(500);
  await expect(idle).toHaveTitle('Version 1');

  await openDuelScreen(idle);
  await button(idle, 'Update').click();
  await expect(idle.getByText('Finish your game in the other window first')).toBeVisible();
  await button(idle, 'Back to home').click();

  await button(playing, 'Back to home').click();
  await expect(playing).toHaveTitle('Version 2');
  await expect(idle).toHaveTitle('Version 2');
});

test('a refused old version can update at once', async ({ context, site }) => {
  const page = await openInstalled(context, site);
  await page.route('**/duel_find_match', (route) =>
    route.fulfill({ json: { match: null, problem: 'old-version' } }),
  );
  await openDuelScreen(page);
  await findMatch(page);
  await expect(page.getByText('Update the app to play duels')).toBeVisible();
  site.release();
  await button(page, 'Update').click();
  await expect(page).toHaveTitle('Version 2');
  await expect(page.getByRole('heading', { name: 'Duel' })).toBeVisible();
});

// Nothing uses the offline copy yet, so a new version takes over without waiting.
test('updating also works during the very first visit', async ({ context, site }) => {
  const page = await context.newPage();
  await page.goto(site.url);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.route('**/duel_find_match', (route) =>
    route.fulfill({ json: { match: null, problem: 'old-version' } }),
  );
  await openDuelScreen(page);
  await findMatch(page);
  await expect(button(page, 'Update')).toBeVisible();
  site.release();
  await button(page, 'Update').click();
  await expect(page).toHaveTitle('Version 2');
  await expect(page.getByRole('heading', { name: 'Duel' })).toBeVisible();
});

test('what was typed before an update comes back only once', async ({ context, site }) => {
  const page = await openInstalled(context, site);
  await openDuelScreen(page);
  await nameField(page).fill('Alex');
  await codeField(page).fill('abc23');
  site.release();
  await comeBack(page);
  await button(page, 'Update').click();
  await expect(page).toHaveTitle('Version 2');
  await expect(codeField(page)).toHaveValue('abc23');
  await button(page, 'Back to home').click();
  await openDuelScreen(page);
  await expect(nameField(page)).toHaveValue('');
  await expect(codeField(page)).toHaveValue('');
});

test('an update that fails says so, and the app goes on', async ({ context, site }) => {
  const page = await openInstalled(context, site);
  await page.route('**/duel_find_match', (route) =>
    route.fulfill({ json: { match: null, problem: 'old-version' } }),
  );
  await openDuelScreen(page);
  await findMatch(page);
  await expect(button(page, 'Update')).toBeVisible();
  site.goOffline();
  await button(page, 'Update').click();
  await expect(page.getByText("Couldn't update. Check your internet.")).toBeVisible();
  await button(page, 'Back to home').click();
  await openSolo(page);
});
