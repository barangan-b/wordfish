import { expect, test } from '@playwright/test';
import { button, EMPTY_ROW, guess, openGame, row, tiles } from './helpers.ts';

test('win with a physical keyboard', { tag: '@core' }, async ({ page }) => {
  await openGame(page, 'light');
  await guess(page, 'stare');
  expect(await tiles(page, 1)).toEqual([
    'S, not in the word',
    'T, wrong spot',
    'A, not in the word',
    'R, not in the word',
    'E, not in the word',
  ]);
  await guess(page, 'light');
  await expect(page.getByRole('heading', { name: 'Solved in 2' })).toBeVisible();
  await expect(button(page, 'See review')).toBeVisible();
});

test('win with the on-screen keyboard', { tag: '@core' }, async ({ page }) => {
  await openGame(page, 'light');
  for (const key of ['s', 'l', 'i', 'g', 'h', 't']) await button(page, key).click();
  expect(await tiles(page, 1)).toEqual(['S', 'L', 'I', 'G', 'H']);
  for (let i = 0; i < 5; i++) await button(page, 'Delete').click();
  for (const key of ['l', 'i', 'g', 'h', 't']) await button(page, key).click();
  await button(page, 'Enter').click();
  await expect(page.getByRole('heading', { name: 'Solved in 1' })).toBeVisible();
});

test('lose after six guesses and see the secret word', { tag: '@core' }, async ({ page }) => {
  await openGame(page, 'light');
  await guess(page, 'stare', 'night', 'fight', 'might', 'right');
  await expect(page.getByRole('heading', { name: 'Out of guesses' })).toBeHidden();
  await guess(page, 'sight');
  await expect(page.getByRole('heading', { name: 'Out of guesses' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Result' })).toContainText('The word was LIGHT');
});

test('refused words keep the guess and say why', { tag: '@core' }, async ({ page }) => {
  await openGame(page, 'light');
  await guess(page, 'zzzzz');
  await expect(page.getByText('Not in the word list')).toBeVisible();
  expect(await tiles(page, 1)).toEqual(['Z', 'Z', 'Z', 'Z', 'Z']);
  await page.keyboard.press('Backspace');
  await expect(page.getByText('Not in the word list')).toBeHidden();
  await page.keyboard.press('Enter');
  await expect(page.getByText('Not enough letters')).toBeVisible();
});

test('keys take the best color their letter has earned', async ({ page }) => {
  await openGame(page, 'light');
  await guess(page, 'stare');
  await expect(button(page, 't, wrong spot')).toBeVisible();
  await guess(page, 'night');
  await expect(button(page, 't, right spot')).toBeVisible();
  await expect(button(page, 's, not in the word')).toBeVisible();
});

test('browser shortcuts do not type letters', async ({ page }) => {
  await openGame(page, 'light');
  await page.evaluate(() => {
    for (const modifier of ['ctrlKey', 'metaKey', 'altKey']) {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', [modifier]: true }));
    }
  });
  expect(await tiles(page, 1)).toEqual(EMPTY_ROW);
});

test('Enter submits after clicking letters, and acts once on a focused key', async ({ page }) => {
  await openGame(page, 'light');
  for (const key of ['s', 't', 'a', 'r', 'e']) await button(page, key).click();
  await page.keyboard.press('Enter');
  await expect(row(page, 1).getByRole('img', { name: 'T, wrong spot' })).toBeVisible();

  await button(page, 'q').focus();
  await page.keyboard.press('Enter');
  expect(await tiles(page, 2)).toEqual(['Q', 'Empty', 'Empty', 'Empty', 'Empty']);
});

test('play again starts an empty game', { tag: '@core' }, async ({ page }) => {
  await openGame(page, 'light');
  await guess(page, 'light');
  await button(page, 'Play again').click();
  await expect(page.getByRole('heading', { name: 'Solved in 1' })).toBeHidden();
  expect(await tiles(page, 1)).toEqual(EMPTY_ROW);
  await expect(button(page, 'l')).toBeVisible();
});

test('typing after closing settings goes back to the game', async ({ page }) => {
  await openGame(page, 'light');
  await button(page, 'Settings').click();
  await button(page, 'Close').click();
  await guess(page, 'light');
  await expect(page.getByRole('heading', { name: 'Solved in 1' })).toBeVisible();
});

for (const [name, width, height] of [
  ['small phone', 320, 568],
  ['phone held sideways', 844, 390],
] as const) {
  test(`the board and keyboard fit on a ${name}`, { tag: '@core' }, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openGame(page, 'light');
    await expect(row(page, 1)).toBeInViewport({ ratio: 1 });
    await expect(row(page, 6)).toBeInViewport({ ratio: 1 });
    await expect(button(page, 'q')).toBeInViewport({ ratio: 1 });
    await expect(button(page, 'Delete')).toBeInViewport({ ratio: 1 });
  });
}

test('underwater draft accepts edits during a flip', async ({ page }) => {
  await openGame(page, 'light');
  await guess(page, 'stare');
  await page.keyboard.type('li');
  await page.keyboard.press('Backspace');
  expect((await tiles(page, 2))[0]).toBe('L');
  await expect(row(page, 2).locator('[data-state=draft]')).toHaveCSS('animation-name', 'pop');
  await expect(button(page, 't, wrong spot')).toHaveCSS('transition-delay', /1.1s/);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(row(page, 2).locator('[data-state=draft]')).toHaveCSS('animation-name', 'none');
});

for (const theme of ['Green and yellow', 'White and blue']) {
  test(`the ${theme} keyboard waits for the last flip`, async ({ page }) => {
    await openGame(page, 'light');
    await button(page, 'Settings').click();
    await page.getByRole('radio', { name: theme }).check();
    await button(page, 'Close').click();
    await page.keyboard.type('stare');
    const key = page.locator('.key').filter({ hasText: /^t$/ });
    const colors = () =>
      key.evaluate((el) => [
        getComputedStyle(el).backgroundColor,
        getComputedStyle(el).borderColor,
      ]);
    const before = await colors();
    await page.keyboard.press('Enter');
    expect(await colors()).toEqual(before);
    await expect.poll(colors).not.toEqual(before);
    expect(
      await row(page, 1)
        .locator('.tile')
        .last()
        .evaluate((el) => el.getAnimations().length),
    ).toBe(0);
  });
}

for (const [width, height] of [
  [802, 686],
  [320, 568],
  [844, 390],
]) {
  test(`solo layout stays centered through a win at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openGame(page, 'light');
    const grid = page.getByRole('region', { name: 'Board', exact: true });
    const before = await grid.boundingBox();
    const group = page.getByRole('group', { name: 'Game mode' });
    const rect = await group.boundingBox();
    expect((rect?.x ?? 0) + (rect?.width ?? 0) / 2).toBeCloseTo(width / 2, 0);
    const widths = await group
      .locator('label')
      .evaluateAll((labels) => labels.map((label) => label.clientWidth));
    expect(widths[0]).toEqual(widths[1]);
    await expect(page.locator('.water')).toHaveAttribute('data-scene', 'play');
    await guess(page, 'light');
    await expect(button(page, 'See review')).toBeInViewport({ ratio: 1 });
    expect(await grid.boundingBox()).toEqual(before);
  });
}
