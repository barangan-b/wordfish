import { expect, type Page } from '@playwright/test';
import {
  board,
  createRoom,
  hurryRound,
  joinRoom,
  missesFor,
  openDuel,
  PHONE,
  secretWord,
  test,
  WIDE,
} from './duels.ts';
import {
  addPlayers,
  groupRoundIsOpen,
  play,
  playerList,
  runOut,
  startGroup,
  startGroupMatch,
  TEN,
} from './groups.ts';
import { button, guess, tiles } from './helpers.ts';

/** One player's entry, which a screen reader hears as `Maya, 3 of 6 guesses`. */
const entry = (page: Page, text: string) =>
  playerList(page).getByRole('listitem').filter({ hasText: text });
const keyboard = (page: Page) => page.getByRole('region', { name: 'Keyboard' });
/** What stands in place of the strip or the keyboard. */
const message = (page: Page, text: string) => page.locator('.group-message').getByText(text);
const ranking = (page: Page) => page.getByRole('list', { name: 'Ranking' });

/** In seconds, as the test server has it. */
const LAST_CALL = 45;

const SIZES = [
  [320, 568],
  [390, 844],
  [768, 1024],
  [1280, 800],
  [844, 390],
];

for (const [width, height] of SIZES) {
  const tag = width === 320 ? '@core' : [];
  test(`your board never moves and nothing covers it at ${width}x${height}`, { tag }, async ({
    browser,
  }) => {
    test.slow();
    const { host, others } = await startGroupMatch(browser, TEN, { viewport: { width, height } });
    // The tiles turn over in place, which isn't moving.
    await host.emulateMedia({ reducedMotion: 'reduce' });
    const look = () =>
      host.evaluate(() => {
        const box = document.querySelector('section[aria-label="Board"]') as HTMLElement;
        const { x, y, width, height } = box.getBoundingClientRect();
        const { scrollWidth, clientWidth, scrollHeight, clientHeight } = document.documentElement;
        const covered = [...box.querySelectorAll('.tile')].filter((tile) => {
          const { left, top, width, height } = tile.getBoundingClientRect();
          return !box.contains(document.elementFromPoint(left + width / 2, top + height / 2));
        });
        return {
          box: [x, y, width, height].map(Math.round),
          covered: covered.length,
          tiles: box.querySelectorAll('.tile').length,
          scrolls: [scrollWidth - clientWidth, scrollHeight - clientHeight],
        };
      });
    const first = await look();
    expect(first).toMatchObject({ covered: 0, tiles: 30, scrolls: [0, 0] });
    const word = await secretWord(host);
    const misses = missesFor(word);

    await guess(host, 'zzzzz');
    await expect(host.getByText('Not in the word list')).toBeVisible();
    expect(await look()).toEqual(first);
    for (let i = 0; i < 5; i++) await host.keyboard.press('Backspace');

    await others[0].guess(word);
    await play(host, misses[0], word);
    await expect(host.getByText('Solved in 2: +100 points')).toBeVisible();
    expect(await look()).toEqual(first);

    await hurryRound(host);
    await expect(message(host, `The word was ${word.toUpperCase()}`)).toBeVisible();
    expect(await look()).toEqual(first);
    await groupRoundIsOpen(host, 2);
    expect(await look()).toEqual(first);
  });
}

test("the others' guesses arrive without asking the server", async ({ browser }) => {
  const { host, others } = await startGroupMatch(browser, ['Alex', 'Maya', 'Leo']);
  const word = await secretWord(host);
  const asked: string[] = [];
  host.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (path.includes('/call/') && !path.endsWith('duel_heartbeat')) asked.push(path);
  });
  const [first, second] = missesFor(word);
  await others[0].guess(first);
  await expect(entry(host, 'Maya, 1 of 6 guesses')).toBeVisible();
  await others[0].guess(second);
  await others[1].guess(word);
  await expect(entry(host, 'Maya, 2 of 6 guesses')).toBeVisible();
  await expect(entry(host, 'Leo, solved')).toBeVisible();
  expect(asked).toEqual([]);
  // Nobody can look up what the others typed.
  const page = (await host.content()).toLowerCase();
  for (const typed of [first, second]) expect(page).not.toContain(typed);
});

test('a lost message is made up for by the next one', async ({ browser }) => {
  const host = await openDuel(browser);
  await host.addInitScript(() => {
    const set = Object.getOwnPropertyDescriptor(EventSource.prototype, 'onmessage')?.set;
    let isLost = false;
    Object.defineProperty(EventSource.prototype, 'onmessage', {
      set(listener: (event: MessageEvent) => void) {
        set?.call(this, (event: MessageEvent) => {
          const isGuess = Boolean(JSON.parse(event.data).guess);
          if (isGuess && !isLost) isLost = true;
          else listener(event);
        });
      },
    });
  });
  // Only live messages may bring news here.
  await host.route('**/duel-api/call/**', async (route) => {
    const response = await route.fetch();
    const reply = await response.json();
    if (reply.group?.status === 'playing') reply.group.timing.heartbeat = 60_000;
    await route.fulfill({ response, json: reply });
  });
  await host.reload();
  await button(host, 'Duel').click();
  const code = await createRoom(host);
  const [maya, leo] = await addPlayers(host, code, ['Maya', 'Leo']);
  await startGroup(host);
  await groupRoundIsOpen(host, 1);
  const [first, second] = missesFor(await secretWord(host));
  await maya.guess(first);
  await host.waitForTimeout(500);
  await expect(entry(host, 'Maya, 0 of 6 guesses')).toBeVisible();
  await leo.guess(second);
  await expect(entry(host, 'Maya, 1 of 6 guesses')).toBeVisible();
  await expect(entry(host, 'Leo, 1 of 6 guesses')).toBeVisible();
  await host.unrouteAll({ behavior: 'ignoreErrors' });
});

test('solving shows your points, and the word stays secret for the rest', { tag: '@core' }, async ({
  browser,
}) => {
  const [alex, leo] = await Promise.all([openDuel(browser), openDuel(browser)]);
  const code = await createRoom(alex);
  await joinRoom(leo, code, 'Leo');
  const [maya] = await addPlayers(alex, code, ['Maya', 'Ana']);
  await startGroup(alex);
  await Promise.all([groupRoundIsOpen(alex, 1), groupRoundIsOpen(leo, 1)]);
  const word = await secretWord(alex);
  const misses = missesFor(word);

  await maya.guess(word);
  await play(alex, misses[0], misses[1], word);
  await expect(alex.getByText('Solved in 3: +80 points')).toBeVisible();
  await expect(alex.getByText('Waiting for 2 players')).toBeVisible();
  await expect(keyboard(alex)).toHaveCount(0);

  await play(leo, ...misses.slice(0, 6));
  await expect(leo.getByText('Out of guesses', { exact: true })).toBeVisible();
  await expect(leo.getByText('Waiting for 1 player', { exact: true })).toBeVisible();
  expect((await leo.content()).toLowerCase()).not.toContain(word);
  await expect(entry(alex, 'Leo, out of guesses')).toBeVisible();
});

/** What the clock shows, in seconds. */
const clock = async (page: Page) => {
  const [minutes, seconds] = (await page.getByRole('timer').innerText()).split(':');
  return Number(minutes) * 60 + Number(seconds);
};

test('the first to solve starts the last call for the others', { tag: '@core' }, async ({
  browser,
}) => {
  const { host, others } = await startGroupMatch(browser, ['Alex', 'Maya', 'Leo']);
  const word = await secretWord(host);
  const place = () => board(host).boundingBox();
  const before = await place();
  expect(await clock(host)).toBeGreaterThan(LAST_CALL);
  await others[0].guess(word);
  await expect(host.getByText('Maya solved it', { exact: true })).toBeVisible();
  await expect.poll(() => clock(host)).toBeLessThanOrEqual(LAST_CALL);
  await expect(host.getByText(/^Maya solved it. \d+ seconds left. 1 of 3 have/)).toBeAttached();
  expect(await place()).toEqual(before);

  await play(host, word);
  await expect(host.getByText('Solved in 1: +120 points')).toBeVisible();
  await expect(host.getByText('Maya solved it', { exact: true })).toHaveCount(0);
});

test('the ranking shows between rounds', async ({ browser }) => {
  const { host, others } = await startGroupMatch(browser, ['Alex', 'Maya', 'Leo', 'Ana']);
  const word = await secretWord(host);
  await others[1].guess(word);
  await play(host, word);
  await others[0].guess(word);
  await runOut(others[2], missesFor(word));
  await expect(message(host, `The word was ${word.toUpperCase()}`)).toBeVisible();
  await expect(host.getByText('Round 2 is next')).toBeVisible();
  const rows = ranking(host).getByRole('listitem');
  await expect(rows).toHaveText([
    /^1\s*Leo.*130.*\+130/,
    /^2\s*You.*120.*\+120/,
    /^3\s*Maya.*120.*\+120/,
    /^4\s*Ana.*\d+.*\+\d+/,
  ]);
  await expect(rows.nth(1)).toHaveAttribute('aria-current', 'true');
  await groupRoundIsOpen(host, 2);
  await expect(ranking(host)).toHaveCount(0);
});

test('on a computer the list beside the board has the ranking', async ({ browser }) => {
  const { host, others } = await startGroupMatch(browser, ['Alex', 'Maya', 'Leo'], {
    viewport: WIDE,
  });
  const names = async () =>
    (await playerList(host).getByRole('listitem').allInnerTexts()).map(
      (text) => /You|Maya|Leo/.exec(text)?.[0],
    );
  expect(await names()).toEqual(['You', 'Maya', 'Leo']);
  const word = await secretWord(host);
  await others[1].guess(word);
  await expect(entry(host, 'Leo, solved')).toBeVisible();
  // Moving names would draw the eye away from the board.
  expect(await names()).toEqual(['You', 'Maya', 'Leo']);
  await others[0].guess(word);
  await play(host, word);
  await expect(message(host, 'The word was')).toBeVisible();
  await expect(keyboard(host)).toHaveCount(0);
  // All at once, because the list changes only after the flip, and the next round follows soon.
  await expect(playerList(host).getByRole('listitem')).toHaveText([
    /Leo.*130 points \(\+130\)/,
    /Maya.*120 points \(\+120\)/,
    /You.*120 points \(\+120\)/,
  ]);
});

test('a player who leaves or loses connection is marked, and the round goes on', {
  tag: '@core',
}, async ({ browser }) => {
  const { host, others } = await startGroupMatch(browser, ['Alex', 'Maya', 'Leo', 'Ana']);
  const word = await secretWord(host);
  await others[0].leave();
  others[1].goQuiet();
  await expect(entry(host, 'Maya, left')).toBeVisible();
  await expect(entry(host, 'Leo, away')).toBeVisible();
  await play(host, word);
  // Nobody waits for those two.
  await expect(host.getByText('Waiting for 1 player', { exact: true })).toBeVisible();
  await others[2].guess(word);
  await expect(host.getByText('Round 2 is next')).toBeVisible();
  await expect(ranking(host).getByRole('listitem').last()).toContainText('Left');
});

test('a reload returns to the same round', { tag: '@core' }, async ({ browser }) => {
  const { host, others } = await startGroupMatch(browser, ['Alex', 'Maya', 'Leo']);
  const word = await secretWord(host);
  const [miss] = missesFor(word);
  await others[0].guess(miss);
  await play(host, miss);
  const before = await tiles(host, 1);
  await host.reload();
  await groupRoundIsOpen(host, 1);
  expect(await tiles(host, 1)).toEqual(before);
  await expect(entry(host, 'Maya, 1 of 6 guesses')).toBeVisible();

  await play(host, word);
  await expect(host.getByText('Solved first, in 2: +110 points')).toBeVisible();
  await host.reload();
  await expect(host.getByText('Solved first, in 2: +110 points')).toBeVisible();
  await expect(keyboard(host)).toHaveCount(0);
});

test('without solving the word, the letters you found give points', async ({ browser }) => {
  const { host } = await startGroupMatch(browser, ['Alex', 'Maya', 'Leo']);
  const word = await secretWord(host);
  const isClose = (miss: string) => [...miss].some((letter) => word.includes(letter));
  await play(host, missesFor(word).find(isClose) ?? '');
  const found = (await tiles(host, 1)).join();
  const spots = (kind: string) => found.split(`${kind} spot`).length - 1;
  const points = 5 * spots('right') + 2 * spots('wrong');
  expect(points).toBeGreaterThan(0);
  await hurryRound(host);
  await expect(message(host, 'The word was')).toBeVisible();
  const mine = ranking(host).getByRole('listitem').first();
  await expect(mine).toHaveText(new RegExp(`^1\\s*You, ${points} points\\+${points}$`));
});

test('a round without a guess gives nothing', async ({ browser }) => {
  const { host } = await startGroupMatch(browser, ['Alex', 'Maya', 'Leo']);
  await host.keyboard.type('cra');
  await hurryRound(host);
  await expect(host.getByText('Round 2 is next')).toBeVisible();
  await expect(ranking(host).getByRole('listitem').first()).toContainText('+0');
  await groupRoundIsOpen(host, 2);
  // A half-typed word doesn't come along.
  expect((await tiles(host, 1))[0]).toBe('Empty');
});

test('nothing gives the result away before the tiles have flipped', { tag: '@core' }, async ({
  browser,
}) => {
  const { host } = await startGroupMatch(browser, ['Alex', 'Maya', 'Leo']);
  const word = await secretWord(host);
  await play(host, missesFor(word)[0]);
  await expect(keyboard(host).locator('.key[data-state]').first()).toHaveCSS(
    'transition-delay',
    /1.1s/,
  );
  await guess(host, word);
  const solved = message(host, 'Solved first, in 2');
  await expect(solved).toBeAttached();
  const waits = () =>
    solved.evaluate((element) => {
      const shown = element.closest('.after-flip');
      return shown ? Number(getComputedStyle(shown).opacity) : 1;
    });
  expect(await waits()).toBe(0);
  await expect.poll(waits).toBe(1);
});

test('the list beside the board waits for the tiles too', async ({ browser }) => {
  const { host, others } = await startGroupMatch(browser, ['Alex', 'Maya', 'Leo'], {
    viewport: WIDE,
  });
  const word = await secretWord(host);
  await others[0].guess(word);
  await others[1].guess(word);
  await expect(entry(host, 'Leo, solved')).toBeVisible();
  const seen = await host.evaluateHandle(() => {
    const list = document.querySelector('.group-list') as HTMLElement;
    const states: { hasPoints: boolean; hasFlipped: boolean }[] = [];
    new MutationObserver(() => {
      const row = document.querySelector('[aria-label="Guess 1"]');
      const isFlipping = row
        ?.getAnimations({ subtree: true })
        .some((each) => each.playState === 'running');
      states.push({ hasPoints: list.textContent.includes('(+'), hasFlipped: !isFlipping });
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
    return states;
  });
  await guess(host, word);
  await expect(entry(host, 'Maya')).toContainText('130 points (+130)');
  const states = await seen.jsonValue();
  expect(states.some(({ hasFlipped }) => !hasFlipped)).toBe(true);
  expect(states.filter(({ hasPoints, hasFlipped }) => hasPoints && !hasFlipped)).toEqual([]);
});

test('the clock waits for the tiles before it tells that you solved it', async ({ browser }) => {
  const { host } = await startGroupMatch(browser, ['Alex', 'Maya', 'Leo']);
  const word = await secretWord(host);
  const seen = await host.evaluateHandle(() => {
    const states: { clock: string; hasFlipped: boolean }[] = [];
    new MutationObserver(() => {
      const isFlipping = document
        .querySelector('[aria-label="Guess 1"]')
        ?.getAnimations({ subtree: true })
        .some((each) => each.playState === 'running');
      const clock = document.querySelector('[role="timer"]')?.textContent ?? '';
      states.push({ clock, hasFlipped: !isFlipping });
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
    return states;
  });
  await guess(host, word);
  await expect.poll(() => clock(host)).toBeLessThanOrEqual(LAST_CALL);
  const early = (await seen.jsonValue()).filter(({ hasFlipped }) => !hasFlipped);
  expect(early.length).toBeGreaterThan(0);
  expect(early.filter(({ clock }) => clock.startsWith('0:'))).toEqual([]);
});

test('with reduced motion nothing moves', async ({ browser }) => {
  const { host, others } = await startGroupMatch(browser, ['Alex', 'Maya', 'Leo'], {
    reducedMotion: 'reduce',
  });
  const word = await secretWord(host);
  await others[0].guess(word);
  await play(host, word);
  await expect(host.getByText('Solved in 1: +120 points')).toBeVisible();
  expect(await host.evaluate(() => document.getAnimations().length)).toBe(0);
});

test('a group match can be played with only a keyboard, and tells who finishes', async ({
  browser,
}) => {
  const { host, others } = await startGroupMatch(browser, ['Alex', 'Maya', 'Leo'], {
    viewport: PHONE,
  });
  /** Everything a screen reader is told by itself. */
  await host.evaluate(() => {
    const heard: string[] = [];
    Object.assign(window, { heard });
    new MutationObserver((changes) => {
      for (const { target } of changes) {
        const element = target instanceof Element ? target : target.parentElement;
        const status = element?.closest('[role="status"]');
        if (status?.textContent) heard.push(status.textContent);
      }
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  const heard = () =>
    host.evaluate(() => (window as unknown as { heard: string[] }).heard.join('|'));
  const word = await secretWord(host);
  await others[1].guess(missesFor(word)[0]);
  await expect(entry(host, 'Leo, 1 of 6 guesses')).toBeVisible();
  expect(await heard()).not.toContain('Leo');
  await others[0].guess(word);
  await expect.poll(heard).toMatch(/Maya solved it\. \d+ seconds left\. 1 of 3 have finished\./);

  await play(host, word);
  await others[1].guess(word);
  await expect
    .poll(heard)
    .toContain(
      `The word was ${word.toUpperCase()}. You won 120 points. You're 2nd with 120 points.`,
    );
  await groupRoundIsOpen(host, 2);

  await host.keyboard.press('Tab');
  await expect(button(host, 'Leave')).toBeFocused();
  await host.keyboard.press('Enter');
  const question = host.getByRole('dialog', { name: 'Leave the match?' });
  await expect(question).toContainText('The match goes on without you.');
  await host.keyboard.press('Escape');
  await play(host, await secretWord(host));
  await expect(host.getByText('Solved first, in 1: +130 points')).toBeVisible();
});

test('Leave asks first, and is final', async ({ browser }) => {
  const [alex, maya] = await Promise.all([openDuel(browser), openDuel(browser)]);
  const code = await createRoom(alex);
  await joinRoom(maya, code);
  await addPlayers(alex, code, ['Leo']);
  await startGroup(alex);
  await groupRoundIsOpen(maya, 1);
  await button(maya, 'Leave').click();
  const question = maya.getByRole('dialog', { name: 'Leave the match?' });
  await question.getByRole('button', { name: 'Keep playing' }).click();
  await expect(board(maya)).toBeVisible();
  await button(maya, 'Leave').click();
  await question.getByRole('button', { name: 'Leave' }).click();
  await expect(maya.getByRole('heading', { name: 'Duel', exact: true })).toBeVisible();
  await expect(entry(alex, 'Maya, left')).toBeVisible();
  await maya.reload();
  await expect(button(maya, 'Play solo')).toBeVisible();
});

test('the White and blue theme colors the small boards too', async ({ browser }) => {
  const host = await openDuel(browser, { viewport: WIDE });
  await host.goto('/');
  await button(host, 'Settings').click();
  await host.getByRole('radio', { name: 'White and blue' }).check();
  await button(host, 'Close').click();
  await button(host, 'Duel').click();
  const [maya] = await addPlayers(host, await createRoom(host), ['Maya', 'Leo']);
  await startGroup(host);
  await groupRoundIsOpen(host, 1);
  await maya.guess(await secretWord(host));
  const right = entry(host, 'Maya, solved').locator('[data-state="correct"]');
  await expect(right).toHaveCSS('fill', 'rgb(247, 247, 242)');
});

test('with double text size, nothing reaches into your board or out of the screen', async ({
  browser,
}) => {
  const { host, others } = await startGroupMatch(browser, TEN, { reducedMotion: 'reduce' });
  await host.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  const problems = () =>
    host.evaluate(() => {
      const box = document.querySelector('section[aria-label="Board"]') as HTMLElement;
      const mine = box.getBoundingClientRect();
      const found: string[] = [];
      const parts = '.group-top > *, .group-message > p, .group-strip > li, .group-low > *, .key';
      for (const part of document.querySelectorAll(parts)) {
        const { left, right, top, bottom, width } = part.getBoundingClientRect();
        if (width === 0) continue;
        const name = part.className || part.textContent;
        if (left < -1 || right > innerWidth + 1 || bottom > innerHeight + 1)
          found.push(`${name} out`);
        if (
          right > mine.left &&
          left < mine.right &&
          bottom > mine.top + 1 &&
          top < mine.bottom - 1
        )
          found.push(`${name} covers`);
      }
      return found;
    });
  expect(await problems()).toEqual([]);
  const word = await secretWord(host);
  await others[0].guess(word);
  await play(host, missesFor(word)[0], word);
  await expect(message(host, 'Solved in 2: +100 points')).toBeVisible();
  expect(await problems()).toEqual([]);
  await hurryRound(host);
  await expect(message(host, 'The word was')).toBeVisible();
  expect(await problems()).toEqual([]);
});

test('the small boards are whole on every screen', async ({ browser }) => {
  for (const [width, height] of [SIZES[0], SIZES[2], SIZES[4]]) {
    const { host } = await startGroupMatch(browser, TEN, { viewport: { width, height } });
    await play(host, await secretWord(host));
    const boards = playerList(host);
    await expect(boards.getByRole('listitem')).toHaveCount(9);
    const hidden = await boards.evaluate((list) => list.scrollHeight - list.clientHeight);
    expect(hidden, `${width}x${height}`).toBeLessThanOrEqual(0);
  }
});
