import { expect, type Page } from '@playwright/test';
import allowed from '../../src/data/allowed_guesses.json' with { type: 'json' };
import {
  board,
  hurryRound,
  missesFor,
  roundIsOpen,
  secretWord,
  setScore,
  startMatch,
  test,
  theirBoard,
  WIDE,
} from './duels.ts';
import { button, guess, tiles } from './helpers.ts';

const holdButton = (page: Page, name: string) =>
  page.getByRole('button', { name: new RegExp(`${name}'s board`) });
const side = (page: Page, name: string) => page.getByRole('group', { name, exact: true });

test('both players see the score, the timer and how far each one is', async ({ browser }) => {
  const { alex, maya } = await startMatch(browser);
  for (const page of [alex, maya])
    await expect(page.getByRole('timer')).toHaveText(/^(3:00|2:5\d)$/);
  await expect(side(alex, 'You')).toContainText('0 of 6 guesses');
  const [first] = missesFor(await secretWord(alex));
  await guess(alex, first);
  await expect(side(alex, 'You')).toContainText('1 of 6 guesses');
  await expect(side(maya, 'Alex')).toContainText('1 of 6 guesses');
  await expect(side(maya, 'You')).toContainText('0 of 6 guesses');
  await expect(side(maya, 'Alex').getByRole('img', { name: '0 points' })).toBeVisible();
});

test('holding the button shows the other colors, and letting go returns to a half-typed word', async ({
  browser,
}) => {
  const { alex, maya } = await startMatch(browser);
  const [first] = missesFor(await secretWord(alex));
  await guess(alex, first);
  await expect(side(maya, 'Alex')).toContainText('1 of 6 guesses');
  await maya.keyboard.type('cra');
  const hold = holdButton(maya, 'Alex');
  await expect(hold).toHaveText("Hold to see Alex's board");
  await expect(theirBoard(maya, 'Alex')).toBeHidden();

  await hold.hover();
  await maya.mouse.down();
  await expect(theirBoard(maya, 'Alex')).toBeVisible();
  await expect(board(maya)).toBeHidden();
  await expect(hold).toHaveText("Showing Alex's board");
  await expect(
    theirBoard(maya, 'Alex').getByRole('img', { name: /^Alex, guess 1: / }),
  ).toBeVisible();
  // Not even hidden somewhere in the page.
  expect((await theirBoard(maya, 'Alex').innerText()).trim()).toBe('');
  expect((await maya.content()).toLowerCase()).not.toContain(first);

  await maya.waitForTimeout(300);
  await maya.mouse.up();
  await expect(board(maya)).toBeVisible();
  await expect(theirBoard(maya, 'Alex')).toBeHidden();
  expect((await tiles(maya, 1)).slice(0, 3)).toEqual(['C', 'R', 'A']);
});

test('sliding off the button brings your board back', async ({ browser }) => {
  const { maya } = await startMatch(browser);
  await holdButton(maya, 'Alex').hover();
  await maya.mouse.down();
  await expect(theirBoard(maya, 'Alex')).toBeVisible();
  await maya.mouse.move(195, 200);
  await expect(board(maya)).toBeVisible();
  await maya.mouse.up();
  await expect(board(maya)).toBeVisible();
});

test('a tap keeps the other board until you tap again or type', async ({ browser }) => {
  const { maya } = await startMatch(browser);
  const hold = holdButton(maya, 'Alex');
  await hold.click();
  await expect(theirBoard(maya, 'Alex')).toBeVisible();
  await hold.click();
  await expect(board(maya)).toBeVisible();
  await hold.click();
  await maya.keyboard.type('c');
  await expect(board(maya)).toBeVisible();
  expect((await tiles(maya, 1))[0]).toBe('C');
});

for (const key of ['Space', 'Enter']) {
  test(`${key} works like a finger on the hold button`, async ({ browser }) => {
    const { maya } = await startMatch(browser);
    await holdButton(maya, 'Alex').focus();
    await maya.keyboard.down(key);
    await expect(theirBoard(maya, 'Alex')).toBeVisible();
    await maya.waitForTimeout(300);
    await maya.keyboard.up(key);
    await expect(board(maya)).toBeVisible();
    await maya.keyboard.press(key);
    await expect(theirBoard(maya, 'Alex')).toBeVisible();
    await maya.keyboard.press(key);
    await expect(board(maya)).toBeVisible();
  });
}

test('a new round ends the peek and clears the half-typed word', async ({ browser }) => {
  const { alex, maya } = await startMatch(browser);
  await maya.keyboard.type('cra');
  await holdButton(maya, 'Alex').hover();
  await maya.mouse.down();
  await expect(theirBoard(maya, 'Alex')).toBeVisible();
  await guess(alex, await secretWord(alex));
  await expect(board(maya)).toBeVisible();
  await roundIsOpen(maya, 2);
  await expect(board(maya)).toBeVisible();
  expect(await tiles(maya, 1)).toEqual(Array(5).fill('Empty'));
});

test('a refused word says why in the place of the hold button, and nothing moves', async ({
  browser,
}) => {
  const { alex } = await startMatch(browser);
  const keyboard = alex.getByRole('region', { name: 'Keyboard' });
  const before = [await board(alex).boundingBox(), await keyboard.boundingBox()];
  await guess(alex, 'zzzzz');
  await expect(alex.getByText('Not in the word list')).toBeVisible();
  await expect(holdButton(alex, 'Maya')).toBeHidden();
  expect([await board(alex).boundingBox(), await keyboard.boundingBox()]).toEqual(before);
  // It gives the button back by itself, and keeps the word.
  await expect(holdButton(alex, 'Maya')).toBeVisible();
  await expect(alex.getByText('Not in the word list')).toBeHidden();
  expect((await tiles(alex, 1))[0]).toBe('Z');
});

test('running out of guesses gives the other player the round', { tag: '@core' }, async ({
  browser,
}) => {
  const { alex, maya } = await startMatch(browser, { alexSize: { width: 320, height: 568 } });
  const answer = await secretWord(alex);
  for (const [i, word] of missesFor(answer).slice(0, 6).entries()) {
    await guess(alex, word);
    if (i < 5) await expect(side(alex, 'You')).toContainText(`${i + 1} of 6 guesses`);
  }
  await Promise.all(
    [
      [alex, 'You are out of guesses, so Maya gets the point'] as const,
      [maya, 'Alex is out of guesses, so you get the point'] as const,
    ].map(async ([page, text]) => {
      await expect(page.getByRole('heading', { name: text })).toBeInViewport({ ratio: 1 });
      await expect(
        page.getByText(`The word was ${answer.toUpperCase()}`, { exact: true }),
      ).toBeInViewport({ ratio: 1 });
    }),
  );
  await expect(side(maya, 'You').getByRole('img', { name: '1 point' })).toBeVisible();
  await roundIsOpen(alex, 2);
});

test('the end of a round names the winner, the word and the other letters', async ({ browser }) => {
  const { alex, maya } = await startMatch(browser, { mayaSize: WIDE });
  const answer = await secretWord(alex);
  await guess(alex, answer);
  await Promise.all([
    (async () => {
      await expect(alex.getByRole('heading', { name: 'You got it first' })).toBeVisible();
      await expect(side(alex, 'You').getByRole('img', { name: '1 point' })).toBeVisible();
    })(),
    (async () => {
      await expect(maya.getByRole('heading', { name: 'Alex got it first' })).toBeVisible();
      await expect(
        maya.getByText(`The word was ${answer.toUpperCase()}`, { exact: true }),
      ).toBeVisible();
      // The timer stops where it was, because time didn't run out.
      await expect(maya.getByRole('timer')).toHaveText(/^(3:00|2:[45]\d)$/);
      const row = maya.getByRole('group', { name: 'Alex, guess 1' });
      await expect(row.getByRole('img').first()).toHaveAccessibleName(
        `${answer[0].toUpperCase()}, right spot`,
      );
    })(),
  ]);
  await roundIsOpen(maya, 2);
  await expect(side(maya, 'Alex')).toContainText('0 of 6 guesses');
});

test('Hard duels refuse a word that ignores a clue', { tag: '@core' }, async ({ browser }) => {
  const { alex } = await startMatch(browser, { isHard: true });
  const answer = await secretWord(alex);
  const first = allowed.find((word) => word[0] === answer[0] && word !== answer) ?? '';
  const other = allowed.find((word) => word[0] !== answer[0]) ?? '';
  await guess(alex, first);
  await expect(side(alex, 'You')).toContainText('1 of 6 guesses');
  await guess(alex, other);
  await expect(alex.getByText(`1st letter must be ${answer[0].toUpperCase()}`)).toBeVisible();
  await expect(side(alex, 'You')).toContainText('1 of 6 guesses');
});

/** Counts the animations that the browser plays from now on, by name. */
async function countAnimations(page: Page, names?: string[]) {
  await page.evaluate((include) => {
    const counts: Record<string, number> = {};
    Object.assign(window, { animationCounts: counts });
    document.addEventListener('animationstart', ({ animationName }) => {
      if (include && !include.includes(animationName)) return;
      counts[animationName] = (counts[animationName] ?? 0) + 1;
    });
  }, names);
  return () =>
    page.evaluate(() => ({ ...(window as never as { animationCounts: object }).animationCounts }));
}

test('a refused word shakes its row once, and never a later row', async ({ browser }) => {
  const { alex, maya } = await startMatch(browser);
  const answer = await secretWord(maya);
  const animations = await countAnimations(maya, ['refuse', 'reveal']);
  await guess(maya, 'zzzzz');
  await expect.poll(animations).toEqual({ refuse: 1 });
  for (let i = 0; i < 5; i++) await maya.keyboard.press('Backspace');
  await guess(maya, missesFor(answer)[0]);
  await expect.poll(animations).toEqual({ refuse: 1, reveal: 5 });
  await guess(alex, answer);
  await roundIsOpen(maya, 2);
  expect(await animations()).toEqual({ refuse: 1, reveal: 5 });
});

test('letting go of the hold button plays no animation again', async ({ browser }) => {
  const { maya } = await startMatch(browser);
  await guess(maya, missesFor(await secretWord(maya))[0]);
  await expect(side(maya, 'You')).toContainText('1 of 6 guesses');
  await guess(maya, 'zzzzz');
  await expect(maya.getByText('Not in the word list')).toBeVisible();
  const hold = holdButton(maya, 'Alex');
  await expect(hold).toBeVisible();
  // Long after the last tile has flipped.
  await maya.waitForTimeout(500);
  const animations = await countAnimations(maya);
  await hold.click();
  await expect(theirBoard(maya, 'Alex')).toBeVisible();
  await expect(board(maya)).toBeHidden();
  await hold.click();
  await expect(board(maya)).toBeVisible();
  await expect(theirBoard(maya, 'Alex')).toBeHidden();
  await maya.waitForTimeout(300);
  expect(await animations()).toEqual({});
});

test('a round that runs out of time has no winner', async ({ browser }) => {
  const { alex, maya } = await startMatch(browser);
  const answer = await secretWord(alex);
  await hurryRound(alex);
  for (const page of [alex, maya]) {
    await expect(page.getByRole('heading', { name: 'Nobody got it' })).toBeVisible();
    await expect(
      page.getByText(`The word was ${answer.toUpperCase()}`, { exact: true }),
    ).toBeVisible();
  }
  await roundIsOpen(alex, 2);
  await expect(alex.getByRole('img', { name: '0 points' })).toHaveCount(2);
});

test('Enter while showing the other board plays the word and brings yours back', async ({
  browser,
}) => {
  const { maya } = await startMatch(browser);
  const [first] = missesFor(await secretWord(maya));
  await maya.keyboard.type(first);
  await holdButton(maya, 'Alex').click();
  await expect(theirBoard(maya, 'Alex')).toBeVisible();
  await maya.keyboard.press('Enter');
  await expect(board(maya)).toBeVisible();
  await expect(side(maya, 'You')).toContainText('1 of 6 guesses');
});

test('a decided match can no longer be left', async ({ browser }) => {
  const { alex } = await startMatch(browser);
  await setScore(alex, 4, 0);
  const answer = await secretWord(alex);
  await guess(alex, answer);
  await expect(alex.getByRole('heading', { name: 'You got it first' })).toBeVisible();
  await expect(button(alex, 'Leave')).toBeHidden({ timeout: 500 });
  await expect(alex.getByRole('heading', { name: 'You win' })).toBeVisible();
});

test('leaving asks first', async ({ browser }) => {
  const { alex, maya } = await startMatch(browser);
  await button(alex, 'Leave').click();
  const dialog = alex.getByRole('dialog', { name: 'Leave the duel?' });
  await expect(dialog).toContainText('Maya will win');
  await alex.keyboard.type('crane');
  await dialog.getByRole('button', { name: 'Keep playing' }).click();
  expect(await tiles(alex, 1)).toEqual(Array(5).fill('Empty'));
  await expect(button(alex, 'Leave')).toBeFocused();

  // A click beside the popup keeps playing, and doesn't press the key that is there.
  await button(alex, 'Leave').click();
  const popup = await dialog.boundingBox();
  const key = await alex.locator('.key', { hasText: /^q$/ }).boundingBox();
  if (!popup || !key) throw new Error('The popup and the keyboard are both on screen');
  await alex.mouse.click(popup.x + 6, popup.y + 6);
  await expect(dialog).toBeVisible();
  await alex.mouse.click(key.x + 5, key.y + 5);
  await expect(dialog).toBeHidden();
  expect(await tiles(alex, 1)).toEqual(Array(5).fill('Empty'));
  await expect(button(alex, 'Leave')).toBeFocused();

  await button(alex, 'Leave').click();
  await dialog.getByRole('button', { name: 'Leave' }).click();
  await expect(button(alex, 'Create a room')).toBeVisible();
  await expect(maya.getByRole('timer')).toHaveCount(0);
});

for (const [width, height] of [
  [320, 568],
  [390, 844],
  [844, 390],
  [1280, 800],
]) {
  test(`a match fits ${width}x${height}`, async ({ browser }) => {
    const { alex } = await startMatch(browser, { alexSize: { width, height } });
    const fits = () =>
      alex.evaluate(() => {
        const { scrollHeight, clientHeight, scrollWidth, clientWidth } = document.documentElement;
        return scrollHeight <= clientHeight && scrollWidth <= clientWidth;
      });
    expect(await fits()).toBe(true);
    await expect(board(alex)).toBeInViewport({ ratio: 1 });
    for (const name of ['q', 'Enter', 'Delete', 'Leave']) {
      await expect(button(alex, name)).toBeInViewport({ ratio: 1 });
    }
    if (width === 1280) {
      await expect(holdButton(alex, 'Maya')).toBeHidden();
      const [mine, theirs] = [
        await board(alex).boundingBox(),
        await theirBoard(alex, 'Maya').boundingBox(),
      ];
      expect([theirs?.width, theirs?.height, theirs?.y]).toEqual([
        mine?.width,
        mine?.height,
        mine?.y,
      ]);
    } else {
      await expect(holdButton(alex, 'Maya')).toBeInViewport({ ratio: 1 });
    }
    await guess(alex, await secretWord(alex));
    await expect(alex.getByRole('heading', { name: 'You got it first' })).toBeInViewport({
      ratio: 1,
    });
    expect(await fits()).toBe(true);
  });
}

test('underwater score ring marks only the new point', async ({ browser }) => {
  const { alex, maya } = await startMatch(browser);
  await guess(alex, await secretWord(alex));
  for (const page of [alex, maya]) {
    await expect(page.locator('.dot[data-new=true]')).toHaveCount(1);
    await expect(page.locator('.victory')).toHaveCount(0);
  }
});
