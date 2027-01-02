import { type Browser, expect, type Page } from '@playwright/test';
import {
  missesFor,
  PHONE,
  roundIsOpen,
  secretWord,
  setScore,
  slowHeartbeats,
  startMatch,
  test,
  typeReady,
  WIDE,
} from './duels.ts';
import { button, guess, openGame } from './helpers.ts';

const heading = (page: Page, name: string) => page.getByRole('heading', { name, exact: true });
const score = (page: Page) => page.getByRole('group', { name: 'Score' });

/** A match that Alex, the host, wins 5 to 3 with `guesses` and then the word. */
async function finishMatch(browser: Browser, { alexSize = PHONE, misses = 0 } = {}) {
  const { alex, maya } = await startMatch(browser, { alexSize });
  await setScore(alex, 4, 3);
  const answer = await secretWord(alex);
  const words = missesFor(answer).slice(0, misses);
  for (const [i, word] of words.entries()) {
    await guess(alex, word);
    await expect(alex.getByText(`${i + 1} of 6 guesses`)).toBeVisible();
  }
  await guess(alex, answer);
  await expect(heading(alex, 'You win')).toBeVisible();
  await expect(heading(maya, 'Alex wins')).toBeVisible();
  return { alex, maya, answer, words };
}

test('the fifth point wins, and both see the score', { tag: '@core' }, async ({ browser }) => {
  const { alex, maya } = await finishMatch(browser);
  await expect(alex.locator('.victory')).toHaveCount(1);
  await expect(maya.locator('.victory')).toHaveCount(0);
  await expect(score(alex)).toHaveText(/You\s*5.*Maya\s*3/);
  await expect(score(maya)).toHaveText(/You\s*3.*Alex\s*5/);
});

test('leaving gives the other player the win, without a rematch', async ({ browser }) => {
  const { alex, maya } = await startMatch(browser);
  await button(maya, 'Leave').click();
  await maya.getByRole('dialog').getByRole('button', { name: 'Leave' }).click();
  await expect(heading(alex, 'You win')).toBeVisible();
  await expect(alex.getByText('Maya left', { exact: true })).toBeVisible();
  await expect(button(alex, 'Rematch')).toBeDisabled();
});

test('someone who disappears loses', { tag: '@core' }, async ({ browser }) => {
  const { alex, maya } = await startMatch(browser);
  await maya.context().close();
  await expect(alex.getByText('Lost connection', { exact: true })).toBeVisible();
  await expect(heading(alex, 'You win')).toBeVisible({ timeout: 8_000 });
  await expect(alex.getByText('Maya lost connection')).toBeVisible();
  await expect(alex.getByText("Maya isn't here")).toBeVisible();
});

test('the review rates your guesses as solo play does', async ({ browser }) => {
  const { alex, answer, words } = await finishMatch(browser, { misses: 2 });
  await button(alex, 'See review').click();
  const review = alex.getByRole('region', { name: 'Review' });
  const accuracy = review.getByRole('group', { name: 'Accuracy' });
  await expect(accuracy).toHaveText(/You\s*\d+\.\d%.*Maya\s*No guesses/);
  await expect(review.getByText(`The word was ${answer.toUpperCase()}`)).toBeVisible();
  const cards = review.getByRole('list').getByRole('listitem');
  await expect(cards).toHaveCount(3);

  const solo = await alex.context().newPage();
  await openGame(solo, answer);
  await guess(solo, ...words, answer);
  await button(solo, 'See review').click();
  const soloReview = solo.getByRole('region', { name: 'Review' });
  await expect(soloReview.getByText(/\d%/)).toBeVisible();
  expect(await cards.allInnerTexts()).toEqual(
    await soloReview.getByRole('list').getByRole('listitem').allInnerTexts(),
  );
  const percent = (await soloReview.getByText(/\d%/).innerText()).trim();
  await expect(accuracy).toContainText(percent);
});

test('the review covers both players and every round', async ({ browser }) => {
  const { alex, maya } = await startMatch(browser);
  const first = await secretWord(alex);
  const [miss] = missesFor(first);
  await guess(alex, miss);
  await expect(alex.getByText('1 of 6 guesses')).toBeVisible();
  await guess(maya, first);
  await Promise.all([roundIsOpen(alex, 2), roundIsOpen(maya, 2)]);
  await setScore(alex, 4, 4);
  const second = await secretWord(alex);
  await guess(alex, second);
  await expect(heading(maya, 'Alex wins')).toBeVisible();

  await button(maya, 'See review').click();
  const review = maya.getByRole('region', { name: 'Review' });
  await expect(review.getByText(`The word was ${first.toUpperCase()}`)).toBeVisible();
  await expect(review.getByText('You got it first')).toBeVisible();
  await expect(review.getByRole('listitem')).toHaveCount(1);
  await review.getByRole('radio', { name: 'Alex' }).check();
  await expect(review.getByRole('listitem')).toHaveCount(1);
  await expect(review.getByRole('img', { name: new RegExp(`^${miss[0]},`, 'i') })).toBeVisible();

  await review.getByRole('radio', { name: '2', exact: true }).check();
  await expect(review.getByText(`The word was ${second.toUpperCase()}`)).toBeVisible();
  await expect(review.getByText('Alex got it first')).toBeVisible();
  await review.getByRole('radio', { name: 'You' }).check();
  await expect(review.getByText('No guesses in this round')).toBeVisible();
});

test('a rematch starts once both want it', { tag: '@core' }, async ({ browser }) => {
  const { alex, maya } = await finishMatch(browser);
  for (const page of [alex, maya]) await slowHeartbeats(page);
  await button(alex, 'Rematch').click();
  await expect(alex.getByText('Waiting for Maya')).toBeVisible();
  await expect(maya.getByText('Alex wants a rematch')).toBeVisible();
  await button(maya, 'Rematch').click();
  await typeReady(alex, maya);
  for (const page of [alex, maya]) {
    await expect(page.getByRole('timer')).toBeVisible({ timeout: 3_000 });
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  }
  for (const page of [alex, maya]) {
    await roundIsOpen(page, 1);
    await expect(page.getByRole('img', { name: '0 points' })).toHaveCount(2);
  }
  await guess(maya, await secretWord(maya));
  await expect(heading(alex, 'Maya got it first')).toBeVisible();
});

test('a reload returns to the result and its review', async ({ browser }) => {
  const { alex } = await finishMatch(browser, { misses: 1 });
  await alex.reload();
  await expect(heading(alex, 'You win')).toBeVisible();
  await button(alex, 'See review').click();
  await expect(alex.getByRole('listitem')).toHaveCount(2);
  await button(alex, 'Home').click();
  await alex.reload();
  await expect(button(alex, 'Play solo')).toBeVisible();
});

test('going home just as the other accepts a rematch leaves nobody waiting', async ({
  browser,
}) => {
  const { alex, maya } = await finishMatch(browser);
  await button(alex, 'Rematch').click();
  await expect(maya.getByText('Alex wants a rematch')).toBeVisible();
  // Alex's app doesn't hear that Maya accepted.
  await alex.route(/duel_(get_match|heartbeat)/, () => {});
  await button(maya, 'Rematch').click();
  await expect(heading(maya, 'Get ready')).toBeVisible();
  await button(alex, 'Home').click();
  await expect(maya.getByText('The room was closed')).toBeVisible({ timeout: 2_000 });
});

test('going home ends the chance of a rematch', async ({ browser }) => {
  const { alex, maya } = await finishMatch(browser);
  await button(alex, 'Rematch').click();
  await button(maya, 'Home').click();
  await expect(button(maya, 'Play solo')).toBeVisible();
  await expect(alex.getByText('Maya left', { exact: true })).toBeVisible();
  await expect(button(alex, 'Rematch')).toBeDisabled();
  await maya.reload();
  await expect(button(maya, 'Play solo')).toBeVisible();
});

for (const size of [{ width: 320, height: 568 }, { width: 844, height: 390 }, WIDE]) {
  test(`the result and review fit ${size.width} pixels`, async ({ browser }) => {
    const { alex } = await finishMatch(browser, { alexSize: size, misses: 1 });
    const isTooWide = () =>
      alex.evaluate(() => {
        const { scrollWidth, clientWidth } = document.documentElement;
        return scrollWidth > clientWidth;
      });
    for (const name of ['See review', 'Rematch', 'Home']) {
      await expect(button(alex, name)).toBeInViewport({ ratio: 1 });
    }
    expect(await isTooWide()).toBe(false);
    await button(alex, 'See review').click();
    await expect(alex.getByRole('listitem')).toHaveCount(2);
    expect(await isTooWide()).toBe(false);
  });
}
