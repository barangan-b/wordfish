import { type Browser, type BrowserContextOptions, expect, type Page } from '@playwright/test';
import { button } from './helpers.ts';

// Helpers for tests with two players, each in their own browser.

export async function openDuel(browser: Browser, options?: BrowserContextOptions): Promise<Page> {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  await page.goto('/');
  await button(page, 'Duel').click();
  await expect(page.getByRole('heading', { name: 'Duel' })).toBeVisible();
  return page;
}

export const nameField = (page: Page) => page.getByRole('textbox', { name: 'Name' });
export const codeField = (page: Page) => page.getByRole('textbox', { name: 'Code' });

/** Creates a room and returns its code. */
export async function createRoom(page: Page, name = 'Alex', isHard = false): Promise<string> {
  await nameField(page).fill(name);
  if (isHard) await page.getByRole('radio', { name: 'Hard' }).check();
  await button(page, 'Create a private room').click();
  const code = page.getByTestId('room-code');
  await expect(code).toHaveText(/^[2-9A-Z]{5}$/);
  return code.innerText();
}

export async function joinRoom(page: Page, code: string, name = 'Maya'): Promise<void> {
  await nameField(page).fill(name);
  await codeField(page).fill(code);
  await button(page, 'Join').click();
}
