import { expect, test } from '@playwright/test';
import { button, guess, openGame, row, tiles } from './helpers.ts';

test('the app opens on a home screen', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Wordfish' })).toBeVisible();
  await expect(button(page, 'Play solo')).toBeEnabled();
  await expect(row(page, 1)).toHaveCount(0);
  await button(page, 'Settings').click();
  await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible();
});

test('an unfinished game can be continued, from the title and after a reload', {
  tag: '@core',
}, async ({ page }) => {
  await openGame(page, 'light');
  await button(page, 'Back to home').click();
  await expect(button(page, 'Play solo')).toBeVisible();

  await button(page, 'Play solo').click();
  await guess(page, 'stare');
  const before = await tiles(page, 1);
  await button(page, 'Back to home').click();
  await button(page, 'Continue solo').click();
  expect(await tiles(page, 1)).toEqual(before);

  await page.reload();
  await button(page, 'Continue solo').click();
  expect(await tiles(page, 1)).toEqual(before);
});

test('going home keeps the game even when the browser blocks storage', async ({ page }) => {
  await page.addInitScript(() => {
    IDBFactory.prototype.open = () => {
      throw new DOMException('Storage is blocked', 'SecurityError');
    };
  });
  await openGame(page, 'light');
  await guess(page, 'stare');
  const before = await tiles(page, 1);
  await button(page, 'Back to home').click();
  await button(page, 'Continue solo').click();
  expect(await tiles(page, 1)).toEqual(before);
});

test('letters typed on the home screen do nothing', async ({ page }) => {
  await openGame(page, 'light');
  await button(page, 'Back to home').click();
  await guess(page, 'stare');
  await button(page, 'Play solo').click();
  expect(await tiles(page, 1)).toEqual(Array(5).fill('Empty'));
});

test('a keyboard alone can start a game, and Enter then belongs to the board', {
  tag: '@core',
}, async ({ page }) => {
  await page.goto('/');
  await expect(button(page, 'Play solo')).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(button(page, 'Play solo')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(row(page, 1)).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.getByText('Not enough letters')).toBeVisible();
});

for (const [width, height] of [
  [320, 568],
  [390, 844],
  [844, 390],
  [1280, 800],
]) {
  test(`the home screen fits ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    for (const name of ['Play solo', 'Duel', 'Settings']) {
      await expect(button(page, name)).toBeInViewport({ ratio: 1 });
    }
    const [scrollsDown, scrollsSideways] = await page.evaluate(() => {
      const { scrollHeight, clientHeight, scrollWidth, clientWidth } = document.documentElement;
      return [scrollHeight > clientHeight, scrollWidth > clientWidth];
    });
    expect([scrollsDown, scrollsSideways]).toEqual([false, false]);
  });
}

test('the title leaves room for the mode switch on a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await openGame(page, 'light');
  const title = await button(page, 'Back to home').boundingBox();
  const modes = await page.getByRole('group', { name: 'Game mode' }).boundingBox();
  expect((modes?.x ?? 0) - (title?.x ?? 0) - (title?.width ?? 0)).toBeGreaterThanOrEqual(8);
});

test('underwater Home reacts to keyboard and respects motion changes', async ({ page }) => {
  await page.setViewportSize({ width: 667, height: 375 });
  await page.goto('/');
  const fish = button(page, 'Make the swordfish swim');
  await expect(fish).toBeVisible();
  const water = page.locator('.home .water');
  const motion = () =>
    water.evaluate((el) =>
      el
        .getAnimations({ subtree: true })
        .map((animation) => (animation as CSSAnimation).animationName),
    );
  await expect.poll(motion).toEqual(expect.arrayContaining(['swell', 'ripple', 'light']));
  await fish.press('Space');
  await expect(fish).toHaveAttribute('data-dart', 'true');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(fish).toHaveCount(0);
  await expect.poll(motion).toEqual([]);
  await expect(button(page, 'Play solo')).toBeInViewport();
  await expect(page.locator('.mascot img')).toHaveCSS('animation-name', 'none');
});

test('the water moves on Home without costly effects, and holds still during play', async ({
  page,
}) => {
  await page.goto('/');
  const moving = () =>
    page.locator('.water').evaluate((water) =>
      water.getAnimations({ subtree: true }).map(({ effect }) => {
        const { target, pseudoElement } = effect as KeyframeEffect;
        const { maskImage, mixBlendMode, filter } = getComputedStyle(
          target as Element,
          pseudoElement,
        );
        return [maskImage, mixBlendMode, filter].join();
      }),
    );
  // The surface, the ripple, two sets of beams and six bubbles.
  await expect.poll(moving).toEqual(Array(10).fill('none,normal,none'));
  await expect(page.locator('.sunbeams')).toHaveCSS('mask-image', 'none');
  await button(page, 'Play solo').click();
  await expect(page.locator('.water')).toHaveAttribute('data-scene', 'play');
  await expect.poll(moving).toEqual([]);
});

test('nothing on Home moves when the swordfish arrives late', async ({ page }) => {
  let arrive = () => {};
  const wait = new Promise<void>((done) => {
    arrive = done;
  });
  await page.route('**/swordfish*.svg', async (route) => {
    await wait;
    await route.continue();
  });
  await page.goto('/', { waitUntil: 'commit' });
  const play = button(page, 'Play solo');
  await expect(play).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const before = await play.boundingBox();
  arrive();
  await page.locator('.mascot img').evaluate((img: HTMLImageElement) => img.decode());
  expect(await play.boundingBox()).toEqual(before);
});

test('enabled home actions respond to hover', async ({ page }) => {
  await page.goto('/');
  for (const label of ['Play solo', 'Duel']) {
    const action = button(page, label);
    const color = await action.evaluate((el) => getComputedStyle(el).backgroundColor);
    await action.hover();
    await expect(action).not.toHaveCSS('background-color', color);
  }
});
