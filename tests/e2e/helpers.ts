import { expect, type Page } from '@playwright/test';
import answers from '../../src/data/answers.json' with { type: 'json' };

/** Opens the app with a known secret word, by fixing the random pick. */
export async function openGame(page: Page, answer: string): Promise<void> {
  const index = answers.indexOf(answer);
  expect(index, `${answer} is a possible secret word`).toBeGreaterThanOrEqual(0);
  const roll = (index + 0.5) / answers.length;
  await page.addInitScript((value) => {
    Math.random = () => value;
  }, roll);
  await page.goto('/');
  await openSolo(page);
}

/** Goes from the home screen to the solo game, whether or not one is under way. */
export async function openSolo(page: Page): Promise<void> {
  await page.getByRole('button', { name: /^(Play|Continue) solo$/ }).click();
  await expect(row(page, 1)).toBeVisible();
}

/** Reloads the app and goes back to the solo game. */
export async function reloadGame(page: Page): Promise<void> {
  await page.reload();
  await openSolo(page);
}

export async function guess(page: Page, ...words: string[]): Promise<void> {
  for (const word of words) {
    await page.keyboard.type(word);
    await page.keyboard.press('Enter');
  }
}

export const row = (page: Page, number: number) =>
  page.getByRole('group', { name: `Guess ${number}`, exact: true });

/** What a screen reader hears for each tile in a row. */
export const tiles = (page: Page, number: number) =>
  row(page, number)
    .getByRole('img')
    .evaluateAll((all) => all.map((tile) => tile.getAttribute('aria-label')));

export const EMPTY_ROW = Array(5).fill('Empty');
export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
