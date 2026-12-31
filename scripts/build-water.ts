import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

// Draws the water once, with its fades built in. Fading moving layers in CSS makes a phone work
// the fades out again for every frame, which slowed down the whole app.

const master = new URL('../docs/underwater-options/surface.webp', import.meta.url);
const folder = new URL('../src/assets/water/', import.meta.url);

const SURFACE = `url(data:image/webp;base64,${readFileSync(master, 'base64')}) 37% top / cover`;
const BEAMS = `conic-gradient(from 140deg at 32% -12%, transparent, #66eaff38 9deg,
  transparent 15deg, #8fedff1f 18deg, transparent 21deg, transparent 39deg, #63deff3d 47deg,
  transparent 55deg, #57cfff25 61deg, transparent 64deg)`;
const SIDES = 'linear-gradient(90deg, transparent, black 16%, black 84%, transparent)';

type Color = readonly [number, number, number];

interface Part {
  name: string;
  /** The size of its box in src/index.css, as a share of the screen. */
  box: { width: number; height: number };
  background: string;
  mask: string;
  /** Width in pixels, on tall and wide screens. It is soft enough to be stretched. */
  width: { tall: number; wide: number };
  /** One color with only its strength saved, which makes a much smaller file. */
  tint?: Color;
  /** Bright parts are strong and dark parts are see-through, so it adds light to what is below. */
  isGlow?: boolean;
}

const PARTS: Part[] = [
  {
    name: 'surface',
    box: { width: 1.12, height: 0.75 },
    background: SURFACE,
    mask: 'linear-gradient(black 10%, transparent)',
    width: { tall: 480, wide: 768 },
  },
  {
    name: 'ripple',
    box: { width: 1.12, height: 0.195 },
    background: SURFACE,
    mask: 'linear-gradient(black, transparent)',
    width: { tall: 320, wide: 480 },
    tint: [150, 222, 255],
    isGlow: true,
  },
  {
    name: 'beams',
    box: { width: 1.2, height: 0.7 },
    background: BEAMS,
    mask: `${SIDES}, linear-gradient(transparent, black 17%, black 50%, transparent)`,
    width: { tall: 240, wide: 240 },
    tint: [105, 226, 255],
  },
];
const SCREENS = { tall: { width: 390, height: 844 }, wide: { width: 1280, height: 720 } };

mkdirSync(folder, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });
for (const screen of ['tall', 'wide'] as const) {
  const size = SCREENS[screen];
  for (const { name, box, background, mask, width, tint, isGlow } of PARTS) {
    const viewport = {
      width: Math.round(size.width * box.width),
      height: Math.round(size.height * box.height),
    };
    // The surface picture always fills the taller box, and the ripple shows only its top.
    const height = Math.round(size.height * (name === 'ripple' ? 0.75 : box.height));
    const page = await browser.newPage({ viewport });
    await page.setContent(
      `<style>body{margin:0;overflow:hidden}
      main{height:${viewport.height}px;overflow:hidden;mask-image:${mask};mask-composite:intersect}
      div{height:${height}px;background:${background}}</style><main><div></div></main>`,
    );
    const png = await page.screenshot({ omitBackground: true });
    const webp = await page.evaluate(
      async ({ png, width, tint, isGlow }) => {
        const image = new Image();
        image.src = `data:image/png;base64,${png}`;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = Math.round((image.height / image.width) * width);
        const context = canvas.getContext('2d');
        if (!context) throw new Error('No canvas');
        context.imageSmoothingQuality = 'high';
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        const picture = context.getImageData(0, 0, canvas.width, canvas.height);
        const { data } = picture;
        for (let i = 0; tint && i < data.length; i += 4) {
          if (isGlow) data[i + 3] *= Math.max(data[i], data[i + 1], data[i + 2]) / 255;
          for (const [channel, value] of tint.entries()) data[i + channel] = value;
        }
        context.putImageData(picture, 0, 0);
        return canvas.toDataURL('image/webp', 0.8).split(',')[1];
      },
      { png: png.toString('base64'), width: width[screen], tint, isGlow },
    );
    const file = new URL(`${name}-${screen}.webp`, folder);
    writeFileSync(fileURLToPath(file), Buffer.from(webp, 'base64'));
    await page.close();
  }
}
await browser.close();
