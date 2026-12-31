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
const logo = readFileSync(new URL('icon.svg', folder), 'utf8');

const browser = await chromium.launch({ channel: 'chrome' });
for (const [name, size] of Object.entries(SIZES)) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  // Installed icons need a full background and space for the circular crop.
  const tab = size === 48;
  await page.setContent(
    `<style>body{margin:0;background:${tab ? 'transparent' : '#02062a'}}svg{display:block;width:${tab ? 100 : 72}%;margin:${tab ? 0 : 14}% auto}</style>${logo}`,
  );
  await page.screenshot({ omitBackground: tab, path: fileURLToPath(new URL(name, folder)) });
  await page.close();
}
await browser.close();
