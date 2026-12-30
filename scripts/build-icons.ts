import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const SIZES = {
  'icon-48.png': 48,
  'icon-192.png': 192,
  'icon-512.png': 512,
  'apple-touch-icon.png': 180,
};
const folder = new URL('../public/icons/', import.meta.url);
// The left square of the approved pair is the flat mark.
const pair = readFileSync(
  new URL('../docs/underwater-options/swordfish.png', import.meta.url),
).toString('base64');

const browser = await chromium.launch({ channel: 'chrome' });
for (const [name, size] of Object.entries(SIZES)) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  // Inset the mark to protect the bill in a circular crop.
  await page.setContent(
    `<style>body{margin:0;background:#02062a;overflow:hidden}img{display:block;width:174%;clip-path:inset(0 50% 0 0);margin:6.5%}</style><img src="data:image/png;base64,${pair}">`,
  );
  await page.screenshot({ path: fileURLToPath(new URL(name, folder)) });
  await page.close();
}
await browser.close();
