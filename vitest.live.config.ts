import { defineConfig } from 'vitest/config';

// Tests against the real Supabase project. Run them with `bun run test:live`.
export default defineConfig({
  test: {
    include: ['tests/live/**/*.live.ts'],
    globalSetup: 'tests/live/setup.ts',
    // The files share their guests, who can only be in one match at a time.
    fileParallelism: false,
    testTimeout: 180_000,
    hookTimeout: 30_000,
  },
});
