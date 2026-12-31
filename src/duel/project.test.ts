import { afterEach, expect, test, vi } from 'vitest';

const DEV = 'https://nwpjuhkjqyfvzssiqpxb.supabase.co';
const PROD = 'https://vsdzdtbjdiulqtccvoqt.supabase.co';

/** The project in a build where Vercel set `VITE_VERCEL_ENV` to this. */
async function projectIn(vercelEnv: string | undefined) {
  vi.stubEnv('VITE_VERCEL_ENV', vercelEnv);
  vi.resetModules();
  return (await import('./project.ts')).DUEL_PROJECT;
}

afterEach(() => vi.unstubAllEnvs());

test('the live site plays on the project for real players', async () => {
  expect((await projectIn('production')).url).toBe(PROD);
});

/** Cloudflare's keys for testing start with these. */
const TEST_KEY = /^[123]x/;

test('the live site never lets everyone pass as human', async () => {
  expect((await projectIn('production')).captchaKey).not.toMatch(TEST_KEY);
});

// The owner makes it at Cloudflare. Without it, no new guest can sign in on the live site.
test.todo('the live site has its own CAPTCHA key');

test.each([undefined, '', 'preview', 'development'])(
  'a build marked %j stays away from real players',
  async (vercelEnv) => {
    const { url, captchaKey } = await projectIn(vercelEnv);
    expect(url).toBe(DEV);
    expect(captchaKey).toMatch(TEST_KEY);
  },
);
