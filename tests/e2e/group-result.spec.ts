import { type Browser, expect, type Page } from '@playwright/test';
import {
  createRoom,
  hurryRound,
  joinRoom,
  missesFor,
  openDuel,
  PHONE,
  secretWord,
  skipToLastRound,
  test,
  typeReady,
} from './duels.ts';
import {
  addPlayers,
  groupRoundIsOpen,
  play,
  playerList,
  runOut,
  startGroup,
  startGroupMatch,
  TEN,
} from './groups.ts';
import { button, openGame } from './helpers.ts';

const heading = (page: Page, name: string) => page.getByRole('heading', { name, exact: true });
const rows = (page: Page) => page.getByRole('list', { name: 'Ranking' }).getByRole('listitem');
const TRIO = ['Alex', 'Maya', 'Leo'];

/** The last round of a match, seen by its host. */
async function lastRound(
  browser: Browser,
  names: string[],
  options?: Parameters<typeof openDuel>[1],
) {
  const match = await startGroupMatch(browser, names, options);
  await skipToLastRound(match.host);
  await groupRoundIsOpen(match.host, 5);
  return { ...match, word: await secretWord(match.host) };
}

test('the result shows the final ranking', { tag: '@core' }, async ({ browser }) => {
  const { host, others, word } = await lastRound(browser, TRIO);
  await others[0].guess(word);
  await play(host, word);
  await runOut(others[1], missesFor(word));
  await expect(heading(host, 'You came 2nd')).toBeFocused();
  await expect(rows(host)).toHaveText([
    /1\s*Maya, 130 points/,
    /2\s*You, 120 points/,
    /3\s*Leo, \d+ points/,
  ]);
  await expect(rows(host).nth(1)).toHaveAttribute('aria-current', 'true');
  await expect(host.locator('.victory')).toHaveCount(0);
});

test('a win is celebrated once, and a reload returns to the result', async ({ browser }) => {
  const { host, others, word } = await lastRound(browser, TRIO);
  for (const other of others) await runOut(other, missesFor(word));
  await play(host, word);
  await expect(heading(host, 'You won')).toBeVisible();
  await expect(host.locator('.victory')).toHaveCount(1);

  await host.reload();
  await expect(heading(host, 'You won')).toBeVisible();
  await expect(host.locator('.victory')).toHaveCount(0);
  await button(host, 'See review').click();
  await expect(host.getByRole('region', { name: 'Review' })).toBeVisible();
  await button(host, 'Home').click();
  await host.reload();
  await expect(button(host, 'Play solo')).toBeVisible();
});

test('a tie is no win', async ({ browser }) => {
  const { host } = await lastRound(browser, TRIO);
  await hurryRound(host);
  await expect(heading(host, 'You tied for 1st')).toBeVisible();
  await expect(host.locator('.victory')).toHaveCount(0);
  // Nobody guessed anything.
  await expect(button(host, 'See review')).toHaveCount(0);
});

test('the last one in the match wins', async ({ browser }) => {
  const { host, others } = await startGroupMatch(browser, TRIO);
  for (const other of others) await other.leave();
  await expect(heading(host, 'You won')).toBeVisible();
  await expect(host.getByText('Everyone else left')).toBeVisible();
  await expect(rows(host)).toHaveText([/You, 0 points/, /Maya.*Left/, /Leo.*Left/]);
});

test('the review rates your own guesses in every round', async ({ browser }) => {
  const { host, others } = await startGroupMatch(browser, TRIO);
  const first = await secretWord(host);
  const [miss] = missesFor(first);
  await others[0].guess(first);
  await play(host, miss);
  await skipToLastRound(host);
  await groupRoundIsOpen(host, 5);
  const last = await secretWord(host);
  await play(host, last);
  await hurryRound(host);
  await button(host, 'See review').click();

  const review = host.getByRole('region', { name: 'Review' });
  await expect(review.getByText(/^\d+\.\d%$/)).toHaveCount(1);
  await expect(review.getByText(`The word was ${first.toUpperCase()}`)).toBeVisible();
  await expect(review.getByRole('heading', { name: /^Not solved: \+\d+ points?$/ })).toBeVisible();
  await expect(review.getByRole('listitem')).toHaveCount(1);
  await expect(review.getByRole('radio', { name: 'Maya' })).toHaveCount(0);
  await review.getByRole('radio', { name: '2', exact: true }).check();
  await expect(review.getByText('No guesses in this round')).toBeVisible();
  await review.getByRole('radio', { name: '5', exact: true }).check();
  await expect(review.getByText(`The word was ${last.toUpperCase()}`)).toBeVisible();
  const card = review.getByRole('listitem');
  await expect(card).toHaveCount(1);
  await expect(card).toContainText('Rating');

  const solo = await host.context().newPage();
  await openGame(solo, last);
  await solo.keyboard.type(last);
  await solo.keyboard.press('Enter');
  await button(solo, 'See review').click();
  const soloCard = solo.getByRole('region', { name: 'Review' }).getByRole('listitem');
  await expect(soloCard).toContainText('Rating');
  expect(await card.innerText()).toBe(await soloCard.innerText());
});

test('Play again brings friends back together', { tag: '@core' }, async ({ browser }) => {
  const alex = await openDuel(browser, { viewport: PHONE });
  const code = await createRoom(alex);
  const [maya, leo] = await Promise.all([openDuel(browser), openDuel(browser)]);
  await joinRoom(maya, code, 'Maya');
  await expect(playerList(alex).getByRole('listitem')).toHaveCount(2);
  await joinRoom(leo, code, 'Leo');
  await expect(playerList(alex).getByRole('listitem')).toHaveCount(3);
  await typeReady(maya, leo);
  await startGroup(alex);
  await groupRoundIsOpen(alex, 1);
  await skipToLastRound(alex);
  await groupRoundIsOpen(alex, 5);
  await hurryRound(alex);
  for (const page of [alex, maya, leo]) {
    await expect(heading(page, 'You tied for 1st')).toBeVisible();
  }

  await button(maya, 'Play again').click();
  await expect(maya.getByTestId('room-code')).toBeVisible();
  expect(await maya.getByTestId('room-code').innerText()).not.toBe(code);
  await button(leo, 'Home').click();
  await expect(button(leo, 'Play solo')).toBeVisible();
  // Nobody is moved without asking.
  await expect(heading(alex, 'You tied for 1st')).toBeVisible();
  // Maya looks after the room until the host is back.
  await button(maya, 'New code').waitFor();
  await button(alex, 'Play again').click();

  await expect(playerList(maya).getByRole('listitem')).toHaveText([/Maya/, /Alex/]);
  await expect(playerList(alex).getByRole('listitem')).toHaveCount(2);
  await expect(maya.getByText('Alex joined. Alex is the host now.')).toBeAttached();
  // A new room, a new READY.
  await expect(playerList(maya).getByText('Ready')).toHaveCount(0);
  await typeReady(alex, maya);
  await expect(button(alex, 'Start')).toBeVisible();
  await expect(button(maya, 'Start')).toHaveCount(0);
  await expect(button(maya, 'New code')).toHaveCount(0);
  await expect(button(leo, 'Play solo')).toBeVisible();
});

test('a host who comes back too late hears why the new room is empty', async ({ browser }) => {
  const alex = await openDuel(browser, { viewport: PHONE });
  const code = await createRoom(alex);
  const [maya, leo] = await Promise.all([openDuel(browser), openDuel(browser)]);
  await joinRoom(maya, code, 'Maya');
  await joinRoom(leo, code, 'Leo');
  await expect(playerList(alex).getByRole('listitem')).toHaveCount(3);
  await typeReady(maya, leo);
  await startGroup(alex);
  await groupRoundIsOpen(alex, 1);
  await skipToLastRound(alex);
  await groupRoundIsOpen(alex, 5);
  await hurryRound(alex);
  await button(maya, 'Play again').click();
  await expect(button(maya, 'New code')).toBeVisible();
  await button(leo, 'Play again').click();
  await expect(playerList(maya).getByRole('listitem')).toHaveCount(2);
  await typeReady(leo, maya);
  await button(maya, 'Start').click();
  await expect(playerList(maya)).toHaveCount(0);

  await button(alex, 'Play again').click();
  const why = alex.getByText('The others started without you. This is a new room.');
  await expect(why).toBeVisible();
  // It has nothing to say to someone who isn't alone any more.
  await addPlayers(alex, await alex.getByTestId('room-code').innerText(), ['Ana']);
  await expect(playerList(alex).getByRole('listitem')).toHaveCount(2);
  await expect(why).toHaveCount(0);
});

test('Play again says when the server is out of reach, and works afterwards', async ({
  browser,
}) => {
  const { host, others } = await startGroupMatch(browser, TRIO);
  for (const other of others) await other.leave();
  await host.route('**/duel_play_again', (route) => route.abort());
  await button(host, 'Play again').click();
  await expect(host.getByText("Duels aren't working right now. Try again later.")).toBeVisible();
  await host.unroute('**/duel_play_again');
  await button(host, 'Play again').click();
  await expect(host.getByTestId('room-code')).toBeVisible();
});

test('the result of ten players fits every screen', async ({ browser }) => {
  const { host, word } = await lastRound(browser, TEN);
  await play(host, word);
  await hurryRound(host);
  // The swordfish makes a win the tallest result.
  await expect(heading(host, 'You won')).toBeVisible();
  for (const [width, height] of [
    [320, 568],
    [844, 390],
    [1280, 800],
  ]) {
    await host.setViewportSize({ width, height });
    const size = await host.evaluate(() => {
      const { scrollWidth, scrollHeight } = document.documentElement;
      return { scrollWidth, scrollHeight };
    });
    expect(size.scrollWidth, `${width}x${height}`).toBeLessThanOrEqual(width);
    expect(size.scrollHeight, `${width}x${height}`).toBeLessThanOrEqual(height);
    await expect(button(host, 'Home')).toBeInViewport({ ratio: 1 });
    await expect(rows(host).last()).toBeInViewport({ ratio: 1 });
  }
});
