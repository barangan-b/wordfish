import { expect, type Page, test } from '@playwright/test';
import { button, guess, openGame, reloadGame } from './helpers.ts';

const card = (page: Page, number: number) => page.getByRole('listitem').nth(number - 1);
// The offline cache would answer requests that these tests need to hold back or break.
test.use({ serviceWorkers: 'block' });

const ANALYZER = /analyzer\.worker.*\.js/;

async function expectRow(page: Page, number: number, label: string, value: string): Promise<void> {
  const term = card(page, number).getByRole('term').filter({ hasText: label });
  await expect(term.locator('xpath=following-sibling::dd[1]')).toHaveText(value);
}

/** Holds the analyzer back until the returned function is called. */
async function pauseAnalyzer(page: Page): Promise<() => void> {
  let release = () => {};
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(ANALYZER, async (route) => {
    await released;
    await route.continue();
  });
  return release;
}

test('a win is reviewed guess by guess', { tag: '@core' }, async ({ page }) => {
  await openGame(page, 'light');
  await guess(page, 'stare', 'humid', 'light');
  await button(page, 'See review').click();

  await expect(page.getByRole('heading', { name: 'Solved in 3' })).toBeVisible();
  await expect(page.getByText('96.0%')).toBeVisible();
  await expect(page.getByRole('listitem')).toHaveCount(3);

  await expect(card(page, 1).getByRole('heading')).toHaveAccessibleName('Book');
  await expect(card(page, 2).getByRole('heading')).toHaveAccessibleName('Good');
  await expectRow(page, 2, 'Possible answers', '86 before, 14 after');
  await expectRow(page, 2, 'Your guess', 'Found a new clue');
  await expectRow(page, 2, 'Better guess', 'POINT, would leave about 3');
  await expect(card(page, 1).getByText('Better guess')).toHaveCount(0);
  await expect(page.getByText(/\bbits\b/i)).toHaveCount(0);
  await expect(card(page, 3).getByRole('heading')).toHaveAccessibleName('Solved');
  await expect(card(page, 3).getByRole('definition').first()).toContainText('Great');
  const good = card(page, 2).getByRole('button', { name: 'Good' });
  await good.click();
  await expect(
    card(page, 2).getByText(/HUMID cut the possible answers from 86 to 14/),
  ).toBeVisible();
  await good.press('Enter');
  await expect(good).toHaveAttribute('aria-expanded', 'false');
  await card(page, 3).getByRole('button', { name: 'Great' }).click();
  await expect(card(page, 3).getByText(/LIGHT was right. There were 14/)).toBeVisible();
});

test('rare badges say why, and still fit on a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await openGame(page, 'sight');
  await guess(page, 'bight', 'ferns', 'sight');
  await button(page, 'See review').click();
  await expect(card(page, 2).getByRole('heading')).toHaveAccessibleName('Brilliant');
  await expectRow(page, 2, 'Why it’s Brilliant', 'Gave up a win now to learn more');
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
  const row = card(page, 2).getByRole('definition').first();
  const [text, box] = [await row.boundingBox(), await card(page, 2).boundingBox()];
  expect((text?.x ?? 0) + (text?.width ?? 0)).toBeLessThanOrEqual(
    (box?.x ?? 0) + (box?.width ?? 0),
  );
});

test('a loss is reviewed too, and play again leaves the review', async ({ page }) => {
  await openGame(page, 'light');
  await guess(page, 'bight', 'eight', 'fight', 'might', 'night', 'right');
  await button(page, 'See review').click();
  await expect(page.getByRole('heading', { name: 'Out of guesses' })).toBeVisible();
  await expect(card(page, 2).getByRole('heading')).toHaveAccessibleName('Blunder');
  await expectRow(page, 6, 'Your guess', 'Could have won');
  await button(page, 'Play again').click();
  await expect(button(page, 'q')).toBeVisible();
});

test('the review is still there after a reload', async ({ page }) => {
  await openGame(page, 'light');
  await guess(page, 'stare', 'humid', 'light');
  await expect(button(page, 'See review')).toBeVisible();
  await reloadGame(page);
  await button(page, 'See review').click();
  await expect(page.getByText('96.0%')).toBeVisible();
});

test('playing never waits for the analysis', async ({ page }) => {
  const release = await pauseAnalyzer(page);
  await openGame(page, 'light');
  await guess(page, 'stare', 'humid', 'light');
  await button(page, 'See review').click();
  await expect(card(page, 1).getByText('Checking')).toBeVisible();
  release();
  await expect(page.getByText('96.0%')).toBeVisible();
  await expect(page.getByText('Checking')).toHaveCount(0);
});

test('a late analysis never lands in the next game', async ({ page }) => {
  const release = await pauseAnalyzer(page);
  await openGame(page, 'light');
  await guess(page, 'fuzzy', 'light');
  await button(page, 'Play again').click();
  await guess(page, 'stare', 'light');
  await button(page, 'See review').click();
  release();
  await expect(card(page, 1).getByRole('heading')).toHaveAccessibleName('Book');
  await expect(page.getByRole('listitem')).toHaveCount(2);
  await expectRow(page, 2, 'Why it’s Great', 'Solved from 86 answers');
});

test('a broken analyzer says so instead of loading forever', { tag: '@core' }, async ({ page }) => {
  await page.route(ANALYZER, (route) => route.abort());
  await openGame(page, 'light');
  await guess(page, 'light');
  await button(page, 'See review').click();
  await expect(card(page, 1).getByText("Couldn't rate this guess")).toBeVisible();
  await expect(page.getByText('Checking')).toHaveCount(0);
});

test('underwater victory appears only on a fresh win', async ({ page }) => {
  await openGame(page, 'light');
  await guess(page, 'stare', 'night', 'might', 'right', 'fight', 'light');
  await expect(page.locator('.victory')).toHaveCount(1);
  await button(page, 'See review').click();
  await expect(page.locator('.victory')).toHaveCount(0);
  await expect(page.locator('.rating').first()).toBeVisible();
});
