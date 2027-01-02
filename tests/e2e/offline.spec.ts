import { expect, test } from '@playwright/test';
import { button, guess, openGame, reloadGame, row } from './helpers.ts';

test('after one visit, a whole game and its review work offline', { tag: '@core' }, async ({
  page,
  context,
}) => {
  await openGame(page, 'light');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await context.setOffline(true);
  await page.reload();
  const mascot = page.locator('.mascot img');
  await mascot.evaluate((img: HTMLImageElement) => img.decode());
  await reloadGame(page);
  await expect(row(page, 1)).toBeVisible();
  await guess(page, 'stare', 'humid', 'light');
  await button(page, 'See review').click();
  await expect(page.getByText('96.0%')).toBeVisible();
  expect(await page.evaluate(() => document.fonts.check('600 20px "Barlow Condensed"'))).toBe(true);
});

test('the app can be installed', async ({ page, request }) => {
  await openGame(page, 'light');
  const href = await page.locator('link[rel="manifest"]').getAttribute('href', { timeout: 3000 });
  await expect(page.locator('link[rel=icon]')).toHaveAttribute('href', '/icons/icon.svg');
  const manifest = await (await request.get(href ?? '')).json();
  expect(manifest).toMatchObject({
    name: 'Wordfish',
    display: 'standalone',
    theme_color: '#06132D',
    background_color: '#06132D',
  });
  const icons: { src: string; sizes: string; purpose?: string }[] = manifest.icons;
  expect(icons.map(({ sizes, purpose }) => `${sizes} ${purpose ?? 'any'}`)).toEqual([
    '192x192 any',
    '512x512 any',
    '512x512 maskable',
  ]);
  for (const { src, sizes } of icons) {
    const png = await (await request.get(src)).body();
    // A PNG stores its width at byte 16.
    expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`).toBe(sizes);
  }
});
