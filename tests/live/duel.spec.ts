import { expect, type Page } from '@playwright/test';
import { STATE_LABELS } from '../../src/components/Tile.tsx';
import type { Clue } from '../../src/engine/clues.ts';
import { createRoom, joinRoom, openDuel, roundIsOpen, test, typeReady } from '../e2e/duels.ts';
import { button, guess, tiles } from '../e2e/helpers.ts';
import { clueFrom, nextGuess } from './solver.ts';

/** A live message takes well under a second. Without one, the app looks only every 10 seconds. */
const LIVE = { timeout: 3_000 };

const side = (page: Page, name: string) => page.getByRole('group', { name, exact: true });
const heading = (page: Page, name: string) => page.getByRole('heading', { name, exact: true });

/** The colors of a guess, read off the board as a screen reader would. */
async function readClue(page: Page, turn: number, word: string): Promise<Clue> {
  const labels = await tiles(page, turn);
  const { absent, present, correct } = STATE_LABELS;
  const colors = labels.map((label) =>
    [absent, present, correct].findIndex((state) => label?.endsWith(`, ${state}`)),
  );
  expect(colors, `${word} has five colored tiles`).not.toContain(-1);
  return clueFrom(word, colors.join(''));
}

// One long test, because Supabase allows only 30 new guests an hour.
test('two people play a whole match and a rematch', async ({ browser }) => {
  const [alex, maya] = [await openDuel(browser), await openDuel(browser)];

  /** Alex makes a guess, and Maya sees at once that it was made. */
  async function guessLive(clues: Clue[]): Promise<Clue[]> {
    const { word } = nextGuess(clues);
    const turn = clues.length + 1;
    await guess(alex, word);
    await expect(side(maya, 'Alex')).toContainText(`${turn} of 6 guesses`, LIVE);
    await expect(side(alex, 'You')).toContainText(`${turn} of 6 guesses`);
    return [...clues, await readClue(alex, turn, word)];
  }

  let clues: Clue[] = [];
  await test.step('a friend joins with the code', async () => {
    await joinRoom(maya, await createRoom(alex));
    await typeReady(alex, maya);
    await Promise.all([roundIsOpen(alex, 1), roundIsOpen(maya, 1)]);
    clues = await guessLive(clues);
  });

  await test.step('a reload returns to the same round and guesses', async () => {
    const before = await tiles(alex, 1);
    await alex.reload();
    await roundIsOpen(alex, 1);
    expect(await tiles(alex, 1)).toEqual(before);
  });

  await test.step('a lost connection comes back, and live messages with it', async () => {
    await maya.context().setOffline(true);
    await expect(side(maya, 'You')).toContainText('Reconnecting');
    await maya.context().setOffline(false);
    await expect(side(maya, 'You')).toContainText('0 of 6 guesses');
    clues = await guessLive(clues);
  });

  await test.step('Alex wins five rounds', async () => {
    for (let round = 1; round <= 5; round++) {
      if (round > 1) {
        await Promise.all([roundIsOpen(alex, round), roundIsOpen(maya, round)]);
        clues = [];
      }
      while (!nextGuess(clues).isCertain) clues = await guessLive(clues);
      await guess(alex, nextGuess(clues).word);
      await expect(heading(maya, 'Alex got it first')).toBeVisible(LIVE);
      await expect(heading(alex, 'You got it first')).toBeVisible();
    }
    await expect(heading(alex, 'You win')).toBeVisible();
    await expect(heading(maya, 'Alex wins')).toBeVisible();
  });

  await test.step('both can review it', async () => {
    for (const page of [alex, maya]) {
      await button(page, 'See review').click();
      await expect(page.getByRole('region', { name: 'Review' })).toBeVisible();
    }
  });

  await test.step('a rematch starts from zero, and leaving it loses', async () => {
    await button(alex, 'Rematch').click();
    await button(maya, 'Rematch').click();
    await typeReady(alex, maya);
    for (const page of [alex, maya]) {
      await roundIsOpen(page, 1);
      await expect(page.getByRole('img', { name: '0 points' })).toHaveCount(2);
    }
    await button(alex, 'Leave').click();
    await alex.getByRole('dialog').getByRole('button', { name: 'Leave' }).click();
    await expect(heading(maya, 'You win')).toBeVisible(LIVE);
    await expect(maya.getByText('Alex left', { exact: true })).toBeVisible();
  });
});
