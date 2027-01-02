import { expect, type Page, test } from '@playwright/test';
import { button, openSolo } from './helpers.ts';

const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js*';
const FAILED =
  "Couldn't check that you're human. If you use an ad blocker, turn it off and try again.";

type Outcome = 'pass' | 'error' | 'unsupported' | 'puzzle' | 'late-puzzle' | 'silence';

/** Stands in for Cloudflare and Supabase. The outcomes are used in order, and the last one again. */
async function serve(page: Page, ...outcomes: (Outcome | 'blocked')[]) {
  const scripts: string[] = [];
  const tokens: unknown[] = [];
  /** What was asked of the duel server. */
  const calls: string[] = [];
  let isBlocked = outcomes[0] === 'blocked';
  const answers = outcomes.filter((outcome) => outcome !== 'blocked');

  await page.route(SCRIPT, (route) => {
    scripts.push(route.request().url());
    if (isBlocked) {
      isBlocked = false;
      return route.abort();
    }
    return route.fulfill({
      contentType: 'text/javascript',
      body: `(${fakeTurnstile.toString()})(${JSON.stringify(answers)})`,
    });
  });
  await page.route('https://*.supabase.co/**', (route) => {
    const headers = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': '*',
      'access-control-allow-methods': '*',
    };
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 200, headers });
    if (!request.url().includes('/auth/v1/signup')) {
      calls.push(request.url().split('/').at(-1) ?? '');
      return route.fulfill({ headers, json: { match: null, problem: 'bad-name' } });
    }
    tokens.push(request.postDataJSON().gotrue_meta_security?.captcha_token);
    const user = { id: 'u1', aud: 'authenticated', is_anonymous: true };
    const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const access_token = `${part({ alg: 'HS256' })}.${part({ sub: 'u1', exp })}.c2ln`;
    return route.fulfill({
      headers,
      json: { access_token, refresh_token: 'r1', token_type: 'bearer', expires_in: 3600, user },
    });
  });
  return { scripts, tokens, calls };
}

/** Runs in the page, in place of Cloudflare's script. */
function fakeTurnstile(outcomes: string[]) {
  let count = 0;
  const boxes = new Map<string, HTMLElement>();
  Object.assign(window, {
    turnstile: {
      render(box: HTMLElement, options: Record<string, (value?: string) => void>) {
        const id = `w${++count}`;
        const outcome = outcomes[Math.min(count, outcomes.length) - 1];
        const token = `token-${count}`;
        boxes.set(id, box);
        setTimeout(
          () => {
            if (outcome === 'pass') options.callback(token);
            if (outcome === 'error') options['error-callback']('300010');
            if (outcome === 'unsupported') options['unsupported-callback']();
            if (outcome.endsWith('puzzle')) {
              const puzzle = document.createElement('button');
              puzzle.textContent = 'Verify you are human';
              puzzle.style.cssText = 'width: 300px; height: 65px';
              puzzle.onclick = () => options.callback(token);
              box.append(puzzle);
              options['before-interactive-callback']();
            }
          },
          outcome === 'late-puzzle' ? 1_000 : 50,
        );
        return id;
      },
      remove: (id: string) => boxes.get(id)?.replaceChildren(),
    },
  });
}

async function createRoom(page: Page) {
  await page.getByRole('textbox', { name: 'Name' }).fill('Alex');
  await button(page, 'Create a room').click();
}

async function openDuel(page: Page) {
  await page.goto('/');
  await button(page, 'Duel').click();
  await expect(page.getByRole('heading', { name: 'Duel' })).toBeVisible();
}

const puzzle = (page: Page) => page.getByRole('dialog', { name: "Checking that you're human" });
/** The stand-in server answers every request to play with this. */
const signedIn = (page: Page) => page.getByText('Use 2 to 12 letters or numbers');

test('a new guest passes the check without seeing it, and only once', { tag: '@core' }, async ({
  page,
}) => {
  const { scripts, tokens } = await serve(page, 'pass');
  await openDuel(page);
  expect(scripts).toEqual([]);
  await createRoom(page);
  await expect(signedIn(page)).toBeVisible();
  await expect(page.locator('.captcha')).toHaveCount(0);
  await createRoom(page);
  await expect(signedIn(page)).toBeVisible();
  expect(tokens).toEqual(['token-1']);
  expect(scripts).toHaveLength(1);
});

for (const outcome of ['error', 'unsupported', 'blocked'] as const) {
  test(`a check that ends with "${outcome}" says so, and can be tried again`, async ({ page }) => {
    const { scripts, tokens } = await serve(page, outcome, 'pass');
    await openDuel(page);
    await createRoom(page);
    await expect(page.getByText(FAILED)).toBeVisible();
    await expect(page.locator('.captcha')).toHaveCount(0);
    expect(tokens).toEqual([]);
    await createRoom(page);
    await expect(signedIn(page)).toBeVisible();
    expect(tokens).toHaveLength(1);
    expect(scripts).toHaveLength(outcome === 'blocked' ? 2 : 1);
  });
}

test('a puzzle opens over the page, and works with only a keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const { tokens } = await serve(page, 'puzzle');
  await openDuel(page);
  await createRoom(page);
  await expect(puzzle(page)).toBeVisible();
  const box = await puzzle(page).boundingBox();
  expect(box?.x).toBeGreaterThanOrEqual(0);
  expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(320);
  await expect(button(page, 'Verify you are human')).toBeInViewport({ ratio: 1 });
  await expect(button(page, 'Verify you are human')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(signedIn(page)).toBeVisible();
  await expect(puzzle(page)).toHaveCount(0);
  expect(tokens).toEqual(['token-1']);
});

test('Escape gives up on the puzzle', async ({ page }) => {
  await serve(page, 'puzzle');
  await openDuel(page);
  await createRoom(page);
  await expect(puzzle(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByText(FAILED)).toBeVisible();
  await expect(page.locator('.captcha')).toHaveCount(0);
});

test('Play solo ends a check that was still running', async ({ page }) => {
  const { tokens, calls } = await serve(page, 'late-puzzle');
  await openDuel(page);
  await button(page, 'Find a match, 1 against 1').click();
  await expect(page.locator('.captcha')).toHaveCount(1);
  await button(page, 'Play solo').click();
  await expect(page.locator('.captcha')).toHaveCount(0);
  await page.waitForTimeout(1_500);
  await expect(puzzle(page)).toHaveCount(0);
  expect(tokens).toEqual([]);
  expect(calls).toEqual([]);
});

test('going home ends the check for a private room', async ({ page }) => {
  const { tokens, calls } = await serve(page, 'late-puzzle');
  await openDuel(page);
  await createRoom(page);
  await expect(page.locator('.captcha')).toHaveCount(1);
  await page.getByRole('banner').getByRole('button').click();
  await expect(button(page, 'Duel')).toBeVisible();
  await expect(page.locator('.captcha')).toHaveCount(0);
  await page.waitForTimeout(1_500);
  await expect(puzzle(page)).toHaveCount(0);
  expect(tokens).toEqual([]);
  expect(calls).toEqual([]);
});

test('a room made after a search was cancelled is all that is asked for', async ({ page }) => {
  const { calls } = await serve(page, 'late-puzzle', 'pass');
  await openDuel(page);
  await button(page, 'Find a match, 1 against 1').click();
  await expect(page.locator('.captcha')).toHaveCount(1);
  await button(page, 'Cancel').click();
  await createRoom(page);
  await expect(signedIn(page)).toBeVisible();
  await page.waitForTimeout(1_500);
  expect(calls).toEqual(['duel_create_group']);
});

test('a search that can make no guest gives up instead of checking again', async ({ page }) => {
  const { scripts } = await serve(page, 'pass');
  let signUps = 0;
  await page.route('https://*.supabase.co/auth/v1/signup*', (route) => {
    if (route.request().method() === 'OPTIONS') return route.fallback();
    signUps++;
    return route.fulfill({
      status: 429,
      headers: { 'access-control-allow-origin': '*' },
      json: { code: 429, error_code: 'over_request_rate_limit', msg: 'Too many' },
    });
  });
  await openDuel(page);
  await button(page, 'Find a match, 1 against 1').click();
  await expect(page.getByText("Duels aren't working right now. Try again later.")).toBeVisible();
  await expect(button(page, 'Find a match, 1 against 1')).toBeVisible();
  await page.waitForTimeout(1_500);
  expect(signUps).toBe(1);
  expect(scripts).toHaveLength(1);
});

test('a check without an answer ends after two minutes', async ({ page }) => {
  await page.clock.install();
  await serve(page, 'silence');
  await openDuel(page);
  await createRoom(page);
  await expect(page.locator('.captcha')).toHaveCount(1);
  await expect(puzzle(page)).toHaveCount(0);
  await page.clock.runFor(110_000);
  await expect(page.getByText(FAILED)).toHaveCount(0);
  await page.clock.runFor(10_000);
  await expect(page.getByText(FAILED)).toBeVisible();
});

test('solo play never loads the check', async ({ page }) => {
  const { scripts } = await serve(page, 'pass');
  await page.goto('/');
  await openSolo(page);
  await page.waitForLoadState('networkidle');
  expect(scripts).toEqual([]);
});
