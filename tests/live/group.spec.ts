import { expect, type Page } from '@playwright/test';
import { STATE_LABELS } from '../../src/components/Tile.tsx';
import type { Clue } from '../../src/engine/clues.ts';
import { createRoom, joinRoom, openDuel, PHONE, test, typeReady } from '../e2e/duels.ts';
import { groupRoundIsOpen, playerList } from '../e2e/groups.ts';
import { button, guess, tiles } from '../e2e/helpers.ts';
import { clueFrom, nextGuess } from './solver.ts';

/** The colors of a guess, read off the board as a screen reader would. */
async function readClue(page: Page, turn: number, word: string): Promise<Clue> {
  const { absent, present, correct } = STATE_LABELS;
  const colorsOf = (labels: (string | null)[]) =>
    labels.map((label) =>
      [absent, present, correct].findIndex((state) => label?.endsWith(`, ${state}`)),
    );
  await expect.poll(async () => colorsOf(await tiles(page, turn))).not.toContain(-1);
  return clueFrom(word, colorsOf(await tiles(page, turn)).join(''));
}

/** Finds the word from the colors and plays it. */
async function solve(page: Page): Promise<string> {
  const clues: Clue[] = [];
  for (;;) {
    const { word, isCertain } = nextGuess(clues);
    await guess(page, word);
    if (isCertain) return word;
    clues.push(await readClue(page, clues.length + 1, word));
  }
}

// One long test, because Supabase allows only 30 new guests an hour.
test('three people play a whole match, and the host stays host in the next one', async ({
  browser,
}) => {
  const [alex, maya, leo] = await Promise.all([
    openDuel(browser),
    openDuel(browser, { viewport: PHONE }),
    openDuel(browser, { viewport: PHONE }),
  ]);
  const everyone = [alex, maya, leo];

  await test.step('friends join, type READY, and the host starts', async () => {
    const code = await createRoom(alex);
    await joinRoom(maya, code, 'Maya');
    await joinRoom(leo, code, 'Leo');
    await expect(playerList(alex).getByRole('listitem')).toHaveCount(3);
    await typeReady(...everyone);
    for (const page of everyone) {
      await expect(playerList(page).getByText('Ready', { exact: true })).toHaveCount(3);
    }
    await button(alex, 'Start').click();
  });

  for (let round = 1; round <= 5; round++) {
    await test.step(`round ${round}`, async () => {
      for (const page of everyone) await groupRoundIsOpen(page, round);
      const word = await solve(alex);
      if (round !== 2) {
        await guess(maya, word);
        await guess(leo, word);
      } else {
        // Nobody else solves it, so the last call of 15 seconds ends the round, and not its 3 minutes.
        await expect(alex.getByText('Round 3 of 5')).toBeVisible({ timeout: 35_000 });
      }
    });
  }

  await test.step('all three see the same result', async () => {
    const ranking = (page: Page) => page.getByRole('list', { name: 'Ranking' });
    for (const page of everyone) await expect(button(page, 'Play again')).toBeVisible();
    // One guess in each of four rounds, never as the first.
    const rows = (page: Page) => ranking(page).getByRole('listitem');
    await expect(rows(alex).filter({ hasText: 'Maya, 480 points' })).toHaveCount(1);
    await expect(rows(maya).filter({ hasText: 'You, 480 points' })).toHaveCount(1);
    const points = (page: Page) =>
      ranking(page)
        .getByRole('listitem')
        .evaluateAll((all) => all.map((item) => item.textContent?.match(/\d+(?= points)/)?.[0]));
    const mine = await points(alex);
    expect(mine).toHaveLength(3);
    expect(mine.map(Number)).toEqual(mine.map(Number).toSorted((a, b) => b - a));
    for (const page of [maya, leo]) expect(await points(page)).toEqual(mine);
  });

  await test.step('a faster friend keeps the room only until the host is back', async () => {
    await button(maya, 'Play again').click();
    await expect(button(maya, 'New code')).toBeVisible();
    await button(leo, 'Play again').click();
    await button(alex, 'Play again').click();
    await expect(button(alex, 'New code')).toBeVisible();
    await expect(button(maya, 'New code')).toHaveCount(0);
    await expect(playerList(maya)).toContainText(/Alex\s*Host/);
  });

  await test.step('only the host can start the next match', async () => {
    await typeReady(...everyone);
    await expect(playerList(alex).getByText('Ready', { exact: true })).toHaveCount(3);
    await expect(button(maya, 'Start')).toHaveCount(0);
    await button(alex, 'Start').click();
    for (const page of everyone) await groupRoundIsOpen(page, 1);
    for (const page of everyone) {
      await button(page, 'Leave').click();
      await page.getByRole('dialog').getByRole('button', { name: 'Leave' }).click();
      await expect(page.getByRole('heading', { name: 'Duel' })).toBeVisible();
    }
  });
});
