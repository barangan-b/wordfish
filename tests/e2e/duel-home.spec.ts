import { expect, test } from '@playwright/test';
import { button, openSolo } from './helpers.ts';

test('duels need internet, while solo still opens without it', async ({ page, context }) => {
  await page.goto('/');
  const duel = button(page, 'Duel');
  await expect(duel).toBeEnabled();

  await context.setOffline(true);
  await expect(duel).toBeDisabled();
  await expect(duel).toHaveAccessibleDescription('Duels need internet');
  await openSolo(page);

  await button(page, 'Back to home').click();
  await context.setOffline(false);
  await expect(duel).toBeEnabled();
  await expect(duel).toHaveAccessibleDescription('');
});

test('the duel screen opens and leads back home', async ({ page }) => {
  await page.goto('/');
  await button(page, 'Duel').click();
  await expect(page.getByRole('heading', { name: 'Duel' })).toBeVisible();
  await button(page, 'Back to home').click();
  await expect(button(page, 'Play solo')).toBeVisible();
});
