import { expect, type Page, test } from '@playwright/test';
import { button, guess, openGame, reloadGame, row, tiles } from './helpers.ts';

const modes = (page: Page) => page.getByRole('group', { name: 'Game mode' });
const mode = (page: Page, name: 'Normal' | 'Hard') => modes(page).getByRole('radio', { name });
const header = (page: Page) => page.getByRole('banner');

test('a new game starts in normal mode, and hard mode is one click away', async ({ page }) => {
  await openGame(page, 'light');
  await expect(mode(page, 'Normal')).toBeChecked();
  await mode(page, 'Hard').check();
  await expect(page.getByText('Reuse every letter you find')).toBeVisible();

  await guess(page, 'night', 'thing');
  await expect(page.getByText('2nd letter must be I')).toBeVisible();
  for (let i = 0; i < 5; i++) await page.keyboard.press('Backspace');
  await guess(page, 'fight');
  expect((await tiles(page, 2))[0]).toBe('F, not in the word');
});

test('the first guess locks the mode until the game is over', { tag: '@core' }, async ({
  page,
}) => {
  await openGame(page, 'light');
  await guess(page, 'stare');
  await expect(modes(page)).toHaveCount(0);
  await expect(header(page).getByText('Normal mode')).toBeVisible();

  // Settings can't change it either.
  await button(page, 'Settings').click();
  await expect(page.getByRole('dialog').getByRole('radio', { name: 'Hard' })).toHaveCount(0);
  await button(page, 'Close').click();

  await guess(page, 'light');
  await expect(modes(page)).toHaveCount(0);
  await button(page, 'Play again').click();
  await expect(mode(page, 'Normal')).toBeChecked();
});

test('a refused word does not lock the mode', async ({ page }) => {
  await openGame(page, 'light');
  await guess(page, 'zzzzz');
  await expect(page.getByText('Not in the word list')).toBeVisible();
  await mode(page, 'Hard').check();
  await expect(mode(page, 'Hard')).toBeChecked();
});

test('the next game starts in the mode you last picked', async ({ page }) => {
  await openGame(page, 'light');
  await mode(page, 'Hard').check();
  await guess(page, 'light');
  await expect(header(page).getByText('Hard mode')).toBeVisible();
  await button(page, 'Play again').click();
  await expect(mode(page, 'Hard')).toBeChecked();
});

test('the mode survives a reload, before and during a game', { tag: '@core' }, async ({ page }) => {
  await openGame(page, 'light');
  await mode(page, 'Hard').check();
  await reloadGame(page);
  await expect(mode(page, 'Hard')).toBeChecked();
  await guess(page, 'stare');
  await expect(page.getByRole('img', { name: 'T, wrong spot' })).toBeVisible();
  await reloadGame(page);
  await expect(row(page, 1)).toBeVisible();
  await expect(modes(page)).toHaveCount(0);
  await guess(page, 'cloud');
  await expect(page.getByText('You must use the letter T')).toBeVisible();
});

test('the switch fits beside the title on a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await openGame(page, 'light');
  const boxes = await Promise.all(
    [page.getByRole('heading', { name: 'Wordfish' }), modes(page), button(page, 'Settings')].map(
      (part) => part.boundingBox(),
    ),
  );
  for (let i = 1; i < boxes.length; i++) {
    const [left, right] = [boxes[i - 1], boxes[i]];
    expect((left?.x ?? 0) + (left?.width ?? 0)).toBeLessThanOrEqual(right?.x ?? 0);
  }
  expect((boxes[2]?.x ?? 0) + (boxes[2]?.width ?? 0)).toBeLessThanOrEqual(320);
});

test('a hard mode review does not blame a trap the rules forced', async ({ page }) => {
  await openGame(page, 'sight');
  await mode(page, 'Hard').check();
  await guess(page, 'bight', 'fight', 'sight');
  await button(page, 'See review').click();
  const second = page.getByRole('listitem').nth(1);
  await expect(second.getByRole('heading')).toHaveAccessibleName('Best');
});
