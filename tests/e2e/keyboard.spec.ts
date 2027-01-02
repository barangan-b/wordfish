import { type CDPSession, expect, type Page, test } from '@playwright/test';
import { button, openGame, tiles } from './helpers.ts';

// The on-screen keyboard under real thumbs: they overlap, slip, and land between keys.

test.use({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });

interface Point {
  x: number;
  y: number;
}

let touch: CDPSession;
test.beforeEach(async ({ page, context }) => {
  await openGame(page, 'light');
  touch = await context.newCDPSession(page);
});

/** Puts down these fingers, and lifts all others. */
const fingers = (type: 'touchStart' | 'touchMove' | 'touchEnd', ...points: Point[]) =>
  touch.send('Input.dispatchTouchEvent', {
    type,
    touchPoints: points.map((point, id) => ({ ...point, id })),
  });
const tapAt = async (point: Point) => {
  await fingers('touchStart', point);
  await fingers('touchEnd');
};

async function keyBox(page: Page, name: string) {
  const box = await button(page, name).boundingBox();
  if (!box) throw new Error(`There is no ${name} key`);
  return { ...box, middle: { x: box.x + box.width / 2, y: box.y + box.height / 2 } };
}

const typed = async (page: Page) =>
  (await tiles(page, 1)).filter((tile) => tile !== 'Empty').join('');

test('two thumbs that overlap type both letters, in order', { tag: '@core' }, async ({ page }) => {
  const [l, i] = [await keyBox(page, 'l'), await keyBox(page, 'i')];
  await fingers('touchStart', l.middle);
  await fingers('touchStart', l.middle, i.middle);
  await fingers('touchEnd', i.middle);
  await fingers('touchEnd');
  await expect.poll(() => typed(page)).toBe('LI');
});

test('a thumb that slips off its key still types that letter, once', async ({ page }) => {
  const { middle } = await keyBox(page, 'g');
  await fingers('touchStart', middle);
  await fingers('touchMove', { x: middle.x + 45, y: middle.y + 8 });
  await fingers('touchEnd');
  await tapAt((await keyBox(page, 'h')).middle);
  await expect.poll(() => typed(page)).toBe('GH');
});

test('a tap beside a key counts for the closest one', { tag: '@core' }, async ({ page }) => {
  const [q, a, l, t, g] = await Promise.all(['q', 'a', 'l', 't', 'g'].map((k) => keyBox(page, k)));
  await tapAt({ x: 1, y: q.middle.y });
  await tapAt({ x: 4, y: a.middle.y });
  await tapAt({ x: 386, y: l.middle.y });
  // Between two rows, just below T.
  await tapAt({ x: t.middle.x, y: t.y + t.height + 1 });
  // Between G and H, a little closer to G.
  await tapAt({ x: g.x + g.width + 1, y: g.middle.y });
  await expect.poll(() => typed(page)).toBe('QALTG');
});

test('Enter and Delete work by touch, and the winning tap opens nothing else', {
  tag: '@core',
}, async ({ page }) => {
  const press = async (name: string) => tapAt((await keyBox(page, name)).middle);
  for (const key of ['l', 'i', 'x', 'Delete', 'g', 'h', 't']) await press(key);
  await expect.poll(() => typed(page)).toBe('LIGHT');
  await press('Enter');
  await expect(page.getByRole('heading', { name: 'Solved in 1' })).toBeVisible();
  await expect(button(page, 'See review')).toBeVisible();
});

test('a screen reader can press the keys without touching them', async ({ page }) => {
  await button(page, 'l').evaluate((key: HTMLButtonElement) => key.click());
  await expect.poll(() => typed(page)).toBe('L');
});

for (const [width, height, wide, tall] of [
  [390, 664, 34, 56],
  [360, 640, 31, 54],
  [375, 553, 32, 47],
  [320, 568, 27, 48],
]) {
  test(`keys are large on a screen of ${width} by ${height}, and all fits`, {
    tag: '@core',
  }, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const q = await keyBox(page, 'q');
    expect(q.width).toBeGreaterThanOrEqual(wide);
    expect(q.height).toBeGreaterThanOrEqual(tall);
    const { overflow, isWide } = await page.evaluate(() => {
      const { scrollHeight, scrollWidth } = document.documentElement;
      return { overflow: scrollHeight - innerHeight, isWide: scrollWidth > innerWidth };
    });
    expect(overflow).toBeLessThanOrEqual(0);
    expect(isWide).toBe(false);
  });
}
