import { expect, type Page } from '@playwright/test';
import {
  createRoom,
  joinRoom,
  missesFor,
  openDuel,
  PHONE,
  roundIsOpen,
  secretWord,
  setScore,
  startMatch,
  test,
  typeReady,
} from './duels.ts';
import { button, guess, tiles } from './helpers.ts';

const side = (page: Page, name: string) => page.getByRole('group', { name, exact: true });
const heading = (page: Page, name: string) => page.getByRole('heading', { name, exact: true });

const secondsLeft = async (page: Page) => {
  const [minutes, seconds] = (await page.getByRole('timer').innerText()).split(':').map(Number);
  return minutes * 60 + seconds;
};

test('a reload returns to the same round, guesses and time', async ({ browser }) => {
  const { alex } = await startMatch(browser);
  const [first] = missesFor(await secretWord(alex));
  await guess(alex, first);
  await expect(side(alex, 'You')).toContainText('1 of 6 guesses');
  const before = await secondsLeft(alex);
  await alex.reload();
  await roundIsOpen(alex, 1);
  await expect(side(alex, 'You')).toContainText('1 of 6 guesses');
  expect((await tiles(alex, 1))[0]).toMatch(new RegExp(`^${first[0]},`, 'i'));
  const after = await secondsLeft(alex);
  expect(after).toBeLessThanOrEqual(before);
  expect(after).toBeGreaterThan(before - 10);
});

test('both players see a lost connection, and see it come back', async ({ browser }) => {
  const { alex, maya } = await startMatch(browser);
  await maya.context().setOffline(true);
  await expect(side(maya, 'You')).toContainText('Reconnecting');
  await expect(side(alex, 'Maya')).toContainText('Lost connection');
  // Read aloud too.
  const spoken = (page: Page, text: string) => page.getByRole('status').filter({ hasText: text });
  await expect(spoken(alex, 'Maya lost connection')).toHaveCount(1);
  await expect(spoken(maya, 'Reconnecting')).toHaveCount(1);
  await maya.context().setOffline(false);
  await expect(side(maya, 'You')).toContainText('0 of 6 guesses');
  await expect(side(alex, 'Maya')).toContainText('0 of 6 guesses');
});

test('a guess made while offline arrives once the connection is back', async ({ browser }) => {
  const { alex, maya } = await startMatch(browser);
  const [first] = missesFor(await secretWord(maya));
  await maya.context().setOffline(true);
  await expect(side(maya, 'You')).toContainText('Reconnecting');
  await guess(maya, first);
  await maya.context().setOffline(false);
  await expect(side(maya, 'You')).toContainText('1 of 6 guesses');
  await expect(side(alex, 'Maya')).toContainText('1 of 6 guesses');
});

test('staying away too long loses, and the returning player sees why', async ({ browser }) => {
  const { alex, maya } = await startMatch(browser);
  await maya.context().setOffline(true);
  await expect(heading(alex, 'You win')).toBeVisible({ timeout: 8_000 });
  await maya.context().setOffline(false);
  await expect(heading(maya, 'Alex wins')).toBeVisible();
  await expect(maya.getByText('You lost connection')).toBeVisible();
});

test('reopening the app after the match was lost shows the result', async ({ browser }) => {
  const { alex, maya } = await startMatch(browser);
  await maya.goto('about:blank');
  await expect(heading(alex, 'You win')).toBeVisible({ timeout: 8_000 });
  await maya.goto('/');
  await expect(heading(maya, 'Alex wins')).toBeVisible();
  await expect(maya.getByText('You lost connection')).toBeVisible();
});

test('a match the server no longer knows ends the duel', async ({ browser }) => {
  const { alex } = await startMatch(browser);
  // As after a restart of the server.
  await alex.route(/duel_(get_match|heartbeat|submit_guess)/, (route) =>
    route.fulfill({ status: 403 }),
  );
  await expect(alex.getByText('That duel is over')).toBeVisible();
  await expect(button(alex, 'Create a private room')).toBeVisible();
});

test('the waiting room says when the connection is lost', async ({ browser }) => {
  const page = await openDuel(browser);
  await createRoom(page);
  await page.context().setOffline(true);
  await expect(page.getByText('Reconnecting')).toBeVisible();
  await page.context().setOffline(false);
  await expect(page.getByText('Waiting for your friend')).toBeVisible();
});

test('a new code that cannot be made says so', async ({ browser }) => {
  const page = await openDuel(browser);
  await page.route('**/duel-api/call/**', async (route) => {
    const response = await route.fetch();
    const reply = await response.json();
    if (reply.match) reply.match.expiresAt = reply.match.serverNow;
    await route.fulfill({ response, json: reply });
  });
  await createRoom(page);
  await page.route('**/duel_create_room', (route) => route.abort());
  await button(page, 'Get a new code').click();
  await expect(page.getByText('Duels are unavailable right now')).toBeVisible();
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('a guess whose reply is lost counts once', async ({ browser }) => {
  const { alex, maya } = await startMatch(browser);
  const [first, second] = missesFor(await secretWord(alex));
  let sends = 0;
  await alex.route('**/duel-api/call/duel_submit_guess', async (route) => {
    sends += 1;
    if (sends > 1) return route.continue();
    // The server gets the guess, and the player never hears back.
    await route.fetch();
    await route.abort();
  });
  await guess(alex, first);
  await expect.poll(() => sends).toBe(2);
  await expect(side(maya, 'Alex')).toContainText('1 of 6 guesses');
  await expect(side(alex, 'You')).toContainText('1 of 6 guesses');
  await expect(async () => {
    await guess(alex, second);
    await expect(side(alex, 'You')).toContainText('2 of 6 guesses', { timeout: 500 });
  }).toPass();
  await expect(side(maya, 'Alex')).toContainText('2 of 6 guesses');
});

test('reopening the app without a connection keeps looking for the match', async ({ browser }) => {
  const { maya } = await startMatch(browser);
  await maya.route('**/duel-api/**', (route) => route.abort());
  await maya.reload();
  await expect(maya.getByText('Connecting')).toBeVisible();
  // More than one failed try.
  await maya.waitForTimeout(1_500);
  await expect(maya.getByText('Connecting')).toBeVisible();
  await maya.unrouteAll({ behavior: 'ignoreErrors' });
  await roundIsOpen(maya, 1);
});

test('solo play stays in reach while the match cannot be found', async ({ browser }) => {
  const { maya } = await startMatch(browser);
  await maya.route('**/duel-api/**', (route) => route.abort());
  await maya.reload();
  await expect(maya.getByText('Connecting')).toBeVisible();
  await button(maya, 'Back to home').click();
  await button(maya, 'Play solo').click();
  await expect(maya.getByRole('group', { name: 'Guess 1', exact: true })).toBeVisible();
});

test('a finished duel does not come back at the next offline start', async ({ browser }) => {
  const { alex } = await startMatch(browser);
  await setScore(alex, 4, 0);
  await guess(alex, await secretWord(alex));
  await expect(heading(alex, 'You win')).toBeVisible();
  await alex.route('**/duel-api/**', (route) => route.abort());
  await alex.reload();
  await expect(button(alex, 'Play solo')).toBeVisible();
});

test('going home while looking for the match stays home at the next start', async ({ browser }) => {
  const { maya } = await startMatch(browser);
  await maya.route('**/duel-api/**', (route) => route.abort());
  await maya.reload();
  await button(maya, 'Back to home').click();
  await maya.reload();
  await expect(button(maya, 'Play solo')).toBeVisible();
});

test('looking for the match ends once it must be lost', async ({ browser }) => {
  const { maya } = await startMatch(browser);
  await maya.route('**/duel-api/**', (route) => route.abort());
  await maya.reload();
  await expect(maya.getByText('Connecting')).toBeVisible();
  await expect(maya.getByText('Duels are unavailable right now')).toBeVisible({ timeout: 8_000 });
  await maya.reload();
  await expect(button(maya, 'Play solo')).toBeVisible();
});

test('letters typed while a guess is on its way are kept', async ({ browser }) => {
  const { alex } = await startMatch(browser);
  const [first] = missesFor(await secretWord(alex));
  await alex.route('**/duel-api/call/duel_submit_guess', async (route) => {
    await new Promise((done) => setTimeout(done, 400));
    await route.continue();
  });
  await guess(alex, first);
  await alex.keyboard.type('mo');
  await expect(side(alex, 'You')).toContainText('1 of 6 guesses');
  await expect.poll(async () => (await tiles(alex, 2)).slice(0, 3)).toEqual(['M', 'O', 'Empty']);
});

test('a guess that hangs does not block the next round', async ({ browser }) => {
  const { alex, maya } = await startMatch(browser);
  const answer = await secretWord(alex);
  // Never answered, as on a phone that loses Wi-Fi without noticing.
  await alex.route('**/duel-api/call/duel_submit_guess', () => {}, { times: 1 });
  await guess(alex, missesFor(answer)[0]);
  await guess(maya, answer);
  await roundIsOpen(alex, 2);
  const [next] = missesFor(await secretWord(alex));
  await guess(alex, next);
  await expect(side(alex, 'You')).toContainText('1 of 6 guesses', { timeout: 2_000 });
});

test('a failed download of the duel screens leaves solo play working', async ({ browser }) => {
  // Without the offline copy, which would hide the failure.
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const page = await context.newPage();
  await page.route('**/assets/DuelApp-*.js', (route) => route.abort());
  await page.goto('/');
  await button(page, 'Duel').click();
  await expect(page.getByText('Duels are unavailable right now')).toBeVisible();
  await button(page, 'Back to home').click();
  await button(page, 'Play solo').click();
  await expect(page.getByRole('group', { name: 'Guess 1', exact: true })).toBeVisible();
});

test('a match can be played with only a keyboard', async ({ browser }) => {
  const [alex, maya] = [
    await openDuel(browser, { viewport: PHONE }),
    await openDuel(browser, { viewport: PHONE }),
  ];
  /** Moves with Tab until a control has focus, as a keyboard user would. */
  const tabTo = async (page: Page, name: string) => {
    for (let i = 0; i < 40; i++) {
      const focused = await page.evaluate(() => {
        const element = document.activeElement as HTMLInputElement | null;
        return element?.labels?.[0]?.textContent ?? element?.textContent ?? '';
      });
      if (focused === name) return;
      await page.keyboard.press('Tab');
    }
    throw new Error(`Tab never reached ${name}`);
  };
  await tabTo(alex, 'Name');
  await alex.keyboard.type('Alex');
  await tabTo(alex, 'Create a private room');
  await alex.keyboard.press('Enter');
  const code = await alex.getByTestId('room-code').innerText();
  await tabTo(maya, 'Name');
  await maya.keyboard.type('Maya');
  await tabTo(maya, 'Code');
  await maya.keyboard.type(code);
  await maya.keyboard.press('Enter');
  await typeReady(alex, maya);
  await Promise.all([roundIsOpen(alex, 1), roundIsOpen(maya, 1)]);

  await setScore(alex, 4, 0);
  await tabTo(alex, "Hold to see Maya's board");
  await alex.keyboard.press('Space');
  await expect(alex.getByRole('region', { name: "Maya's board" })).toBeVisible();
  await guess(alex, await secretWord(alex));
  await expect(heading(alex, 'You win')).toBeVisible();
  await expect(heading(maya, 'Alex wins')).toBeVisible();

  await tabTo(alex, 'See review');
  await alex.keyboard.press('Enter');
  await expect(heading(alex, 'Review')).toBeFocused();
  for (const page of [alex, maya]) {
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await tabTo(page, 'Rematch');
    await page.keyboard.press('Enter');
  }
  await typeReady(alex, maya);
  await Promise.all([roundIsOpen(alex, 1), roundIsOpen(maya, 1)]);
});

test('a delayed Enter reply stays silent after a new round opens', async ({ browser }) => {
  const alex = await browser.newPage();
  await alex.addInitScript(() =>
    Object.defineProperty(navigator, 'vibrate', {
      value: () => {
        document.title = 'Buzz';
        return true;
      },
    }),
  );
  await alex.goto('/');
  await button(alex, 'Settings').click();
  await alex.getByRole('checkbox', { name: 'Vibration' }).check();
  await button(alex, 'Close').click();
  await button(alex, 'Duel').click();
  const maya = await openDuel(browser);
  await joinRoom(maya, await createRoom(alex));
  await typeReady(alex, maya);
  await roundIsOpen(alex, 1);
  const answer = await secretWord(alex);
  let release = () => {};
  const hold = new Promise<void>((resolve) => {
    release = resolve;
  });
  await alex.route('**/duel-api/call/duel_submit_guess', async (route) => {
    const response = await route.fetch();
    await hold;
    await route.fulfill({ response });
  });
  await alex.keyboard.type(missesFor(answer)[0]);
  await button(alex, 'Enter').click();
  await expect(side(maya, 'Alex')).toContainText('1 of 6 guesses');
  await guess(maya, answer);
  await roundIsOpen(alex, 2);
  await alex.evaluate(() => {
    document.title = 'Next';
  });
  const reply = alex.waitForResponse('**/duel-api/call/duel_submit_guess');
  release();
  await (await reply).finished();
  await alex.keyboard.type('a');
  await expect.poll(async () => (await tiles(alex, 1))[0]).toBe('A');
  await expect(alex).toHaveTitle('Next');
});
