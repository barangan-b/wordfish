import { expect, type Page, test } from '@playwright/test';
import { codeField, nameField } from './duels.ts';
import { button, guess, openSolo, tiles } from './helpers.ts';

// The normal build, which plays through Supabase. playwright.config.ts keeps it out of reach.

const unavailable = (page: Page) =>
  page.getByText("Duels aren't working right now. Try again later.");
const FILE = /supabaseClient-[^/]*\.js$/;

async function openDuel(page: Page) {
  await page.goto('/');
  await button(page, 'Duel').click();
  await expect(nameField(page)).toBeVisible();
}

async function playsSolo(page: Page) {
  await button(page, 'Back to home').click();
  await openSolo(page);
  await guess(page, 'stare');
  await expect.poll(async () => (await tiles(page, 1))[0]).toMatch(/^S/);
}

test('creating a room says that duels are unavailable, and solo still works', {
  tag: '@core',
}, async ({ page }) => {
  await openDuel(page);
  await nameField(page).fill('Alex');
  await button(page, 'Create a room').click();
  await expect(unavailable(page)).toBeVisible({ timeout: 10_000 });
  await playsSolo(page);
});

test('joining a room says that duels are unavailable', async ({ page }) => {
  await openDuel(page);
  await nameField(page).fill('Alex');
  await codeField(page).fill('BCDFG');
  await button(page, 'Join').click();
  await expect(unavailable(page)).toBeVisible({ timeout: 10_000 });
});

test.describe('without the installed copy of the app', () => {
  // It downloads every file in the background.
  test.use({ serviceWorkers: 'block' });

  test('the library for duels is downloaded only when Duel opens', async ({ page }) => {
    const files: string[] = [];
    page.on('request', (request) => files.push(new URL(request.url()).pathname));
    await page.goto('/');
    await openSolo(page);
    await guess(page, 'stare');
    await button(page, 'Back to home').click();
    expect(files.filter((file) => FILE.test(file))).toEqual([]);
    await button(page, 'Duel').click();
    await expect.poll(() => files.filter((file) => FILE.test(file))).toHaveLength(1);
  });

  test('a library that cannot be downloaded takes nothing else down', async ({ page }) => {
    await page.route(FILE, (route) => route.abort());
    await openDuel(page);
    await nameField(page).fill('Alex');
    await button(page, 'Create a room').click();
    await expect(unavailable(page)).toBeVisible({ timeout: 10_000 });
    await playsSolo(page);
  });
});
