import { afterEach, expect, test, vi } from 'vitest';

const DEV = 'https://nwpjuhkjqyfvzssiqpxb.supabase.co';
const PROD = 'https://vsdzdtbjdiulqtccvoqt.supabase.co';

/** The project's address in a build where Vercel set `VITE_VERCEL_ENV` to this. */
async function urlIn(vercelEnv: string | undefined) {
  vi.stubEnv('VITE_VERCEL_ENV', vercelEnv);
  vi.resetModules();
  return (await import('./project.ts')).DUEL_PROJECT.url;
}

afterEach(() => vi.unstubAllEnvs());

test('the live site plays on the project for real players', async () => {
  expect(await urlIn('production')).toBe(PROD);
});

test.each([undefined, '', 'preview', 'development'])(
  'a build marked %j stays away from real players',
  async (vercelEnv) => {
    expect(await urlIn(vercelEnv)).toBe(DEV);
  },
);
