import { defineConfig, devices } from '@playwright/test';

const PORT = 4175;

// Plays through the real Supabase project. Run it with `bun run test:live`.
export default defineConfig({
  testDir: 'tests/live',
  workers: 1,
  reporter: 'list',
  timeout: 240_000,
  // The next round opens 8 seconds after the last one.
  expect: { timeout: 15_000 },
  use: {
    ...devices['Desktop Chrome'],
    channel: 'chrome',
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
  },
  webServer: {
    command: `bun run build && bun run preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
  },
});
