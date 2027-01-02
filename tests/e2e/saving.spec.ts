import { expect, test } from '@playwright/test';
import { button, EMPTY_ROW, guess, openGame, reloadGame, row, tiles } from './helpers.ts';

test('reset protects the current game and saves a fresh word before the next guess', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await openGame(page, 'light');
  const reset = button(page, 'Reset');
  await expect(reset).toHaveCount(0);
  await guess(page, 'zzzzz');
  await expect(reset).toHaveCount(0);
  for (let i = 0; i < 5; i++) await page.keyboard.press('Backspace');
  await page.getByRole('radio', { name: 'Hard' }).check();
  await guess(page, 'stare');
  await page.keyboard.type('li');
  const back = await button(page, 'Back to home').boundingBox();
  const target = await reset.boundingBox();
  expect(target?.height).toBeGreaterThanOrEqual(44);
  expect((target?.x ?? 0) - (back?.x ?? 0) - (back?.width ?? 0)).toBeGreaterThan(44);
  await reset.click();
  await expect(button(page, 'Cancel')).toBeFocused();
  await page.keyboard.type('abc');
  await page.keyboard.press('Escape');
  expect((await tiles(page, 2)).slice(0, 3)).toEqual(['L', 'I', 'Empty']);
  const firstGuess = await tiles(page, 1);
  await reset.click();
  await page.mouse.click(4, 280);
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(reset).toBeFocused();
  expect(await tiles(page, 1)).toEqual(firstGuess);
  expect((await tiles(page, 2)).slice(0, 3)).toEqual(['L', 'I', 'Empty']);
  await reset.click();
  await button(page, 'New word').click();
  await expect(reset).toHaveCount(0);
  await expect(page.getByRole('radio', { name: 'Hard' })).toBeChecked();
  expect(await tiles(page, 1)).toEqual(EMPTY_ROW);
  await expect(button(page, 't')).toBeVisible();
  await page.getByRole('radio', { name: 'Normal' }).check();
  await reloadGame(page);
  await expect(page.getByRole('radio', { name: 'Normal' })).toBeChecked();
  expect(await tiles(page, 1)).toEqual(EMPTY_ROW);
  await guess(page, 'light');
  await expect(button(page, 'Reset')).toBeVisible();
  await expect(row(page, 1).locator('[data-state=correct]')).not.toHaveCount(5);
});

test('giving up asks first, then shows the word and ends the game', { tag: '@core' }, async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await openGame(page, 'light');
  const giveUp = button(page, 'Give up');
  await expect(giveUp).toHaveCount(0);
  await guess(page, 'stare', 'humid');
  await page.keyboard.type('li');

  await giveUp.click();
  await expect(page.getByRole('heading', { name: 'Give up?' })).toBeVisible();
  // Enter was meant for a guess, so it must not end the game.
  await expect(button(page, 'Cancel')).toBeFocused();
  await expect(page.getByText('LIGHT')).toHaveCount(0);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeHidden();
  expect((await tiles(page, 3)).slice(0, 3)).toEqual(['L', 'I', 'Empty']);

  await giveUp.click();
  await button(page, 'Show the word').click();
  await expect(page.getByRole('heading', { name: 'You gave up' })).toBeVisible();
  await expect(page.getByLabel('Result').getByText('The word was LIGHT')).toBeVisible();
  // No tiles are flipping, so the word doesn't wait for them.
  await expect(page.getByLabel('Result')).toHaveCSS('animation-delay', '0s');
  await expect(giveUp).toHaveCount(0);
  await expect(button(page, 'Reset')).toHaveCount(0);
  expect(await tiles(page, 3)).toEqual(EMPTY_ROW);

  await reloadGame(page);
  await expect(page.getByRole('heading', { name: 'You gave up' })).toBeVisible();
  await button(page, 'See review').click();
  await expect(page.getByText('Accuracy')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'You gave up' })).toBeVisible();
  await button(page, 'Play again').click();
  expect(await tiles(page, 1)).toEqual(EMPTY_ROW);
});

for (const width of [320, 360, 390]) {
  test(`the buttons above the board fit a screen of ${width} pixels`, async ({ page }) => {
    await page.setViewportSize({ width, height: 640 });
    await openGame(page, 'light');
    await guess(page, 'stare');
    const names = ['Back to home', 'Reset', 'Give up', 'Settings'];
    const boxes = await Promise.all(names.map((name) => button(page, name).boundingBox()));
    let end = 0;
    for (const box of boxes) {
      expect(box?.x).toBeGreaterThanOrEqual(end);
      expect(box?.width).toBeGreaterThanOrEqual(44);
      expect(box?.height).toBeGreaterThanOrEqual(44);
      expect(box?.height).toBeLessThan(50);
      end = (box?.x ?? 0) + (box?.width ?? 0);
    }
    expect(end).toBeLessThanOrEqual(width);
  });
}

test('an unfinished game comes back after a reload', { tag: '@core' }, async ({ page }) => {
  await openGame(page, 'light');
  await guess(page, 'stare', 'night');
  await expect(row(page, 2).getByRole('img', { name: 'T, right spot' })).toBeVisible();
  const before = [await tiles(page, 1), await tiles(page, 2)];
  await reloadGame(page);
  await expect(row(page, 2).getByRole('img', { name: 'T, right spot' })).toBeVisible();
  expect([await tiles(page, 1), await tiles(page, 2)]).toEqual(before);
  await expect(button(page, 't, right spot')).toBeVisible();
  await guess(page, 'light');
  await expect(page.getByRole('heading', { name: 'Solved in 3' })).toBeVisible();
});

test('a finished game still shows its result after a reload', { tag: '@core' }, async ({
  page,
}) => {
  await openGame(page, 'light');
  await guess(page, 'light');
  await expect(page.getByRole('heading', { name: 'Solved in 1' })).toBeVisible();
  await reloadGame(page);
  await expect(page.getByRole('heading', { name: 'Solved in 1' })).toBeVisible();
});

test('without storage the game plays and says so', { tag: '@core' }, async ({ page }) => {
  await page.addInitScript(() => {
    IDBFactory.prototype.open = () => {
      throw new DOMException('Storage is blocked', 'SecurityError');
    };
  });
  await openGame(page, 'light');
  await expect(page.getByText("This browser can't save your game")).toBeVisible();
  await guess(page, 'light');
  await expect(page.getByRole('heading', { name: 'Solved in 1' })).toBeVisible();
});

test('green and yellow is the default, and going back to it is one click', async ({ page }) => {
  await openGame(page, 'light');
  await guess(page, 'stare');
  const present = page
    .getByRole('region', { name: 'Board' })
    .getByRole('img', { name: /wrong spot/ });
  const yellow = 'rgb(242, 194, 48)';
  await expect(present).toHaveCSS('background-color', yellow);

  await button(page, 'Settings').click();
  const colors = page.getByRole('group', { name: 'Tile colors' });
  await expect(colors.getByRole('radio', { name: 'Green and yellow' })).toBeChecked();
  await colors.getByRole('radio', { name: 'White and blue' }).check();
  await expect(present).not.toHaveCSS('background-color', yellow);
  // Each sample keeps its own colors, whichever theme is on.
  await expect(colors.locator('.tile[data-state="present"]').first()).toHaveCSS(
    'background-color',
    yellow,
  );

  await colors.getByRole('radio', { name: 'Green and yellow' }).check();
  await button(page, 'Close').click();
  await expect(present).toHaveCSS('background-color', yellow);
});

test('the color choice is remembered, and typing in settings leaves the board alone', async ({
  page,
}) => {
  await openGame(page, 'light');
  await button(page, 'Settings').click();
  await page.keyboard.press('a');
  await page.getByRole('radio', { name: 'White and blue' }).check();
  await button(page, 'Close').click();
  expect(await tiles(page, 1)).toEqual(EMPTY_ROW);
  await expect(page.locator('html')).toHaveAttribute('data-contrast', 'high');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-contrast', 'high');
});

test('Settings closes outside and keeps Close visible while scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await openGame(page, 'light');
  const settings = button(page, 'Settings');
  const dialog = page.getByRole('dialog');
  await settings.click();
  await page.mouse.click(4, 280);
  await expect(dialog).toBeHidden();
  await expect(settings).toBeFocused();
  await settings.click();
  await page.getByText('Words and badges').click();
  await page.getByText('What the badges mean').click();
  await page.getByText('See example for Blunder').click();
  await dialog.evaluate((element) => {
    element.scrollTop = element.scrollHeight;
  });
  await expect(button(page, 'Close')).toBeInViewport({ ratio: 1 });
  await button(page, 'Close').click();
  await expect(dialog).toBeHidden();
  await settings.click();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

test('settings distinguishes accepted guesses from secret words', async ({ page }) => {
  await openGame(page, 'light');
  await button(page, 'Settings').click();
  await page.getByText('Words and badges').click();
  const guide = page.getByText('What the badges mean');
  await guide.click();
  await expect(page.getByRole('term')).toHaveCount(8);
  await expect(page.getByText(/If only two words are left, either one counts/)).toBeVisible();
  await page.setViewportSize({ width: 320, height: 568 });
  const blind = page.getByRole('group', { name: 'Guess 2: BLIND' });
  await expect(blind).toBeHidden();
  await page.getByText('See example for Brilliant').click();
  await expect(blind).toBeVisible();
  await expect(blind.getByRole('img', { name: 'I, wrong spot' })).toBeVisible();
  await page.getByText('See example for Good', { exact: true }).click();
  await expect(blind).toBeHidden();
  await expect(page.getByRole('group', { name: 'Guess 2: SHOWN' })).toBeVisible();
  await guide.click();
  await page.getByRole('searchbox').fill('BLOAT');
  await page.getByText('Words you can guess (1)').click();
  await expect(page.getByRole('region', { name: 'Words you can guess' })).toHaveText('BLOAT');
  await page.getByText('Words that can be the answer (0)').click();
  await expect(page.getByRole('region', { name: 'Words that can be the answer' })).toHaveText(
    'No matches',
  );
  await page.getByRole('searchbox').fill('float');
  await expect(page.getByRole('region', { name: 'Words that can be the answer' })).toHaveText(
    'FLOAT',
  );
});

test('the badge examples switch between Normal and Hard, and start on your mode', async ({
  page,
}) => {
  const openGuide = async () => {
    await button(page, 'Settings').click();
    await page.getByText('Words and badges').click();
    await page.getByText('What the badges mean').click();
  };
  const examples = page.getByRole('dialog').getByRole('group', { name: 'Examples for' });
  const mode = (name: string) => examples.getByRole('radio', { name });
  const second = (word: string) => page.getByRole('group', { name: `Guess 2: ${word}` });
  await openGame(page, 'light');
  await openGuide();
  await expect(mode('Normal')).toBeChecked();
  await expect(page.getByText('You can skip the clues you found.')).toBeVisible();
  await page.getByText('See example for Good', { exact: true }).click();
  await expect(second('SHOWN')).toBeVisible();

  // The open example stays open, also by keyboard.
  await mode('Normal').focus();
  await page.keyboard.press('ArrowRight');
  await expect(mode('Hard')).toBeChecked();
  await expect(second('WORTH')).toBeVisible();
  await expect(page.getByText('Your next guess must use the clues you found.')).toBeVisible();
  await expect(second('SHOWN')).toHaveCount(0);

  // It only changes the examples, not the game.
  await button(page, 'Close').click();
  const game = page.getByRole('group', { name: 'Game mode' });
  await expect(game.getByRole('radio', { name: 'Normal' })).toBeChecked();

  await game.getByRole('radio', { name: 'Hard' }).check();
  await openGuide();
  await expect(mode('Hard')).toBeChecked();
});

test('credits are short, with the full license one click away', async ({ page }) => {
  await openGame(page, 'light');
  await button(page, 'Settings').click();
  await page.getByText('Credits', { exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('ENABLE', { exact: true })).toBeVisible();
  await expect(dialog.getByText('SCOWL', { exact: true })).toBeVisible();
  const license = dialog.getByText(/The collective work is Copyright 2000-2016 by Kevin Atkinson/);
  await expect(license).toBeHidden();

  await dialog.getByText('Full SCOWL license').click();
  await expect(license).toBeVisible();
  await expect(license).toContainText('provided that the above copyright notice appears in all');
  await expect(license).toContainText('Copyright 1993, Geoff Kuenning');
});

test('underwater vibration is opt-in and replaces Enter feedback', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'vibrate', {
      value: (pattern: number | number[]) => {
        document.title = JSON.stringify(pattern);
        return false;
      },
    });
  });
  await openGame(page, 'light');
  await button(page, 'Settings').click();
  const toggle = page.getByRole('checkbox', { name: 'Vibration' });
  await expect(toggle).not.toBeChecked();
  await toggle.check();
  await button(page, 'Close').click();
  await reloadGame(page);
  await button(page, 'l').click();
  await expect(page).toHaveTitle('10');
  await button(page, 'Enter').click();
  await expect(page).toHaveTitle('[20,45,20]');
  await guess(page, 'ight');
  await expect(page).toHaveTitle('[40,60,80]');
});

test('unsupported devices omit the vibration preference', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'vibrate', { value: undefined }));
  await openGame(page, 'light');
  await button(page, 'Settings').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('checkbox', { name: 'Vibration' })).toHaveCount(0);
});

test('Enter and Delete can be swapped, and stay that way', async ({ page }) => {
  const lastRow = async () =>
    (await page.getByRole('region', { name: 'Keyboard' }).getByRole('button').allInnerTexts())
      .slice(19)
      .map((key) => key.toLowerCase());
  await openGame(page, 'light');
  expect(await lastRow()).toEqual(['enter', ...'zxcvbnm', 'delete']);
  await button(page, 'Settings').click();
  await page.getByRole('checkbox', { name: 'Swap Enter and Delete' }).check();
  await button(page, 'Close').click();
  expect(await lastRow()).toEqual(['delete', ...'zxcvbnm', 'enter']);

  for (const key of ['s', 't', 'a', 'r', 'r', 'Delete', 'e', 'Enter']) {
    await button(page, key).click();
  }
  await expect(row(page, 1).getByRole('img').first()).toHaveAccessibleName(/^S, /);
  await reloadGame(page);
  expect(await lastRow()).toEqual(['delete', ...'zxcvbnm', 'enter']);
});
